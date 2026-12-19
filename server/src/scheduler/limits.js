const Tenant = require('../models/Tenant');
const Job = require('../models/Job');

const DEFAULT_LOCK_DURATION_MS = 15000;

/**
 * Step 1 of fixed lock order: atomically reserve a concurrency slot for a tenant.
 * Returns the updated Tenant if running < maxConcurrent, or null if full.
 */
async function acquireTenantSlot(tenantId) {
  return Tenant.findOneAndUpdate(
    {
      _id: tenantId,
      $expr: { $lt: ['$running', '$maxConcurrent'] },
    },
    { $inc: { running: 1 } },
    { returnDocument: 'after' }
  );
}

/**
 * Safely releases one concurrency slot for a tenant (never lets running drop below 0).
 */
async function releaseTenantSlot(tenantId) {
  return Tenant.findOneAndUpdate(
    {
      _id: tenantId,
      running: { $gt: 0 },
    },
    { $inc: { running: -1 } },
    { returnDocument: 'after' }
  );
}

/**
 * Atomic claim-and-skip with deadlock avoidance (no SKIP LOCKED needed in MongoDB):
 *  - Fixed lock order everywhere: TENANT SLOT FIRST, then JOB.
 *  - If the tenant is full or another worker already took the job, immediately
 *    rollback (if a slot was taken) and skip to the next candidate. Never wait.
 */
async function claimCandidateWithLimits(
  candidates,
  workerId,
  lockDurationMs = DEFAULT_LOCK_DURATION_MS
) {
  for (const candidate of candidates) {
    // 1. Reserve tenant slot FIRST
    const slot = await acquireTenantSlot(candidate.tenantId);
    if (!slot) {
      // Tenant reached maxConcurrent — skip immediately
      continue;
    }

    // 2. Now atomically claim the job
    const now = new Date();
    const lockedUntil = new Date(now.getTime() + lockDurationMs);

    const job = await Job.findOneAndUpdate(
      {
        _id: candidate._id,
        status: { $in: ['PENDING', 'RETRYING'] },
        runAt: { $lte: now },
      },
      {
        $set: {
          status: 'RUNNING',
          lockedBy: workerId,
          lockedUntil,
          startedAt: now,
        },
      },
      { returnDocument: 'after' }
    );

    if (job) {
      return job;
    }

    // 3. Job claim failed (another worker took it or it was cancelled):
    //    release the tenant slot immediately and try the next candidate
    await releaseTenantSlot(candidate.tenantId);
  }

  return null;
}

/**
 * When the email API rate limit is hit, put the job back with a future runAt
 * instead of holding the worker idle. Does NOT count as a failed attempt.
 */
async function rescheduleOnRateLimit(job, retryAfterMs = 500) {
  const delayMs = Math.max(100, Math.round(retryAfterMs || 500));
  const runAt = new Date(Date.now() + delayMs);
  const restoreStatus = job.attempts > 0 ? 'RETRYING' : 'PENDING';

  return Job.findByIdAndUpdate(
    job._id,
    {
      $set: {
        status: restoreStatus,
        runAt,
        lockedBy: null,
        lockedUntil: null,
      },
    },
    { returnDocument: 'after' }
  );
}

module.exports = {
  DEFAULT_LOCK_DURATION_MS,
  acquireTenantSlot,
  releaseTenantSlot,
  claimCandidateWithLimits,
  rescheduleOnRateLimit,
};
