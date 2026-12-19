const Job = require('../models/Job');

// Exponential backoff delays: 1s, 2s, 4s, 8s
const BACKOFF_STEPS_MS = [1000, 2000, 4000, 8000];

/**
 * Returns the backoff delay in ms for the given attempt number (1-indexed).
 * 1 -> 1000ms, 2 -> 2000ms, 3 -> 4000ms, 4+ -> 8000ms
 */
function getBackoffMs(attemptNumber) {
  const index = Math.min(Math.max(attemptNumber - 1, 0), BACKOFF_STEPS_MS.length - 1);
  return BACKOFF_STEPS_MS[index];
}

/**
 * Handles a failed job attempt:
 * - Increments attempts by 1.
 * - If attempts < maxAttempts: sets status to RETRYING and runAt = now + backoff.
 * - If attempts >= maxAttempts: moves job to DEAD (dead-letter state).
 */
async function handleJobFailure(job, actualTime = null) {
  const nextAttempts = (job.attempts || 0) + 1;
  const maxAttempts = job.maxAttempts || 4;
  const now = new Date();

  if (nextAttempts >= maxAttempts) {
    const updated = await Job.findByIdAndUpdate(
      job._id,
      {
        $set: {
          status: 'DEAD',
          attempts: nextAttempts,
          actualTime,
          finishedAt: now,
          lockedBy: null,
          lockedUntil: null,
        },
      },
      { returnDocument: 'after' }
    );

    return { action: 'DEAD', attempts: nextAttempts, backoffMs: 0, job: updated };
  }

  const backoffMs = getBackoffMs(nextAttempts);
  const runAt = new Date(now.getTime() + backoffMs);

  const updated = await Job.findByIdAndUpdate(
    job._id,
    {
      $set: {
        status: 'RETRYING',
        attempts: nextAttempts,
        runAt,
        actualTime,
        lockedBy: null,
        lockedUntil: null,
      },
    },
    { returnDocument: 'after' }
  );

  return { action: 'RETRYING', attempts: nextAttempts, backoffMs, runAt, job: updated };
}

module.exports = {
  BACKOFF_STEPS_MS,
  getBackoffMs,
  handleJobFailure,
};
