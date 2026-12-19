require('dotenv').config();
const mongoose = require('mongoose');
const connectDB = require('../config/db');
const Job = require('../models/Job');
const { getFifoCandidates } = require('../scheduler/fifoPicker');
const { getHrrnCandidates } = require('../scheduler/hrrnPicker');
const { getPriorityCandidates } = require('../scheduler/priorityPicker');
const {
  claimCandidateWithLimits,
  releaseTenantSlot,
  rescheduleOnRateLimit,
} = require('../scheduler/limits');
const { handleJobFailure } = require('../scheduler/retry');
const { recordActualRuntime } = require('../scheduler/estimator');
const { handleJob } = require('./handlers');

const WORKER_ID = process.env.WORKER_ID || `worker-${process.pid}`;
const POLL_INTERVAL_MS = Number(process.env.POLL_INTERVAL_MS) || 250;
const SCHEDULER_MODE = (process.env.SCHEDULER_MODE || 'hrrn').toLowerCase();
const LOCK_DURATION_MS = Number(process.env.LOCK_DURATION_MS) || 15000;
const HEARTBEAT_INTERVAL_MS = Number(process.env.HEARTBEAT_INTERVAL_MS) || 5000;

let isShuttingDown = false;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Starts a heartbeat timer that extends lockedUntil while this worker is still
 * actively processing the job. If the worker crashes, the timer stops and the
 * reaper re-queues the job once lockedUntil expires.
 */
function startHeartbeat(jobId, workerId, lockDurationMs = LOCK_DURATION_MS) {
  const timer = setInterval(async () => {
    try {
      const nextLock = new Date(Date.now() + lockDurationMs);
      await Job.findOneAndUpdate(
        { _id: jobId, status: 'RUNNING', lockedBy: workerId },
        { $set: { lockedUntil: nextLock } }
      );
    } catch (err) {
      console.error(`[${workerId}] Heartbeat failed for job ${jobId}:`, err.message);
    }
  }, HEARTBEAT_INTERVAL_MS);

  if (typeof timer.unref === 'function') {
    timer.unref();
  }

  return () => clearInterval(timer);
}

async function getCandidatesForMode(mode = SCHEDULER_MODE) {
  const now = new Date();
  if (mode === 'fifo') return getFifoCandidates(now);
  if (mode === 'priority') return getPriorityCandidates(now);
  return getHrrnCandidates(now);
}

async function processJob(job) {
  const start = Date.now();
  const stopHeartbeat = startHeartbeat(job._id, WORKER_ID, LOCK_DURATION_MS);

  try {
    const result = await handleJob(job);
    const actualTime = Date.now() - start;

    await Job.findOneAndUpdate(
      { _id: job._id, status: 'RUNNING', lockedBy: WORKER_ID },
      {
        $set: {
          status: 'COMPLETED',
          actualTime,
          finishedAt: new Date(),
          lockedBy: null,
          lockedUntil: null,
        },
      }
    );

    // Update running average runtime per job type (skip instant duplicate hits)
    if (!result.duplicate) {
      await recordActualRuntime(job.type, actualTime);
    }

    console.log(
      `[${WORKER_ID}] COMPLETED job ${job._id} (type=${job.type}, ${actualTime}ms, msgId=${result.messageId}, dup=${result.duplicate})`
    );
  } catch (err) {
    const actualTime = Date.now() - start;

    // Rate limit hit: put the job back with a future runAt instead of holding the worker idle
    if (err.code === 'RATE_LIMITED') {
      await rescheduleOnRateLimit(job, err.retryAfterMs);
      console.warn(
        `[${WORKER_ID}] RATE_LIMITED job ${job._id}, rescheduled in ${err.retryAfterMs || 500}ms`
      );
      return;
    }

    const outcome = await handleJobFailure(job, actualTime);

    if (outcome.action === 'DEAD') {
      console.error(
        `[${WORKER_ID}] DEAD job ${job._id} after ${outcome.attempts} attempts (${err.code || 'ERROR'}): ${err.message}`
      );
    } else {
      console.warn(
        `[${WORKER_ID}] RETRYING job ${job._id} (attempt ${outcome.attempts}/${job.maxAttempts}) in ${outcome.backoffMs}ms (${err.code || 'ERROR'}): ${err.message}`
      );
    }
  } finally {
    // Stop refreshing lockedUntil and always release the tenant slot
    stopHeartbeat();
    await releaseTenantSlot(job.tenantId);
  }
}

async function runWorker() {
  await connectDB();
  console.log(`[${WORKER_ID}] Worker started (mode=${SCHEDULER_MODE})`);

  while (!isShuttingDown) {
    try {
      const candidates = await getCandidatesForMode(SCHEDULER_MODE);
      const job = await claimCandidateWithLimits(candidates, WORKER_ID);

      if (!job) {
        await sleep(POLL_INTERVAL_MS);
        continue;
      }

      await processJob(job);
    } catch (err) {
      console.error(`[${WORKER_ID}] Worker loop error:`, err.message);
      await sleep(POLL_INTERVAL_MS);
    }
  }

  await mongoose.connection.close();
  console.log(`[${WORKER_ID}] Worker stopped cleanly`);
}

function handleShutdown() {
  if (!isShuttingDown) {
    console.log(`[${WORKER_ID}] Shutdown requested, finishing current job...`);
    isShuttingDown = true;
  }
}

process.on('SIGINT', handleShutdown);
process.on('SIGTERM', handleShutdown);

if (require.main === module) {
  runWorker();
}

module.exports = {
  runWorker,
  processJob,
};
