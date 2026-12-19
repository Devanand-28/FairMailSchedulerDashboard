const Job = require('../models/Job');
const { releaseTenantSlot } = require('./limits');

const DEFAULT_REAPER_INTERVAL_MS = 5000;

/**
 * Finds all RUNNING jobs whose lockedUntil heartbeat has expired (worker crashed),
 * atomically re-queues them (or marks DEAD if attempts reached maxAttempts),
 * and releases each job's tenant concurrency slot.
 */
async function reapExpiredJobs(now = new Date()) {
  let reapedCount = 0;
  let deadCount = 0;

  while (true) {
    // Atomic claim guarantees two reaper instances never double-release the same slot
    const expiredJob = await Job.findOneAndUpdate(
      {
        status: 'RUNNING',
        lockedUntil: { $ne: null, $lte: now },
      },
      {
        $set: {
          status: 'RETRYING',
          runAt: now,
          lockedBy: null,
          lockedUntil: null,
        },
        $inc: { attempts: 1 },
      },
      { returnDocument: 'after' }
    );

    if (!expiredJob) {
      break;
    }

    // Release the tenant slot held by the crashed worker
    await releaseTenantSlot(expiredJob.tenantId);

    // If this crash exhausted maxAttempts, move it to DEAD
    if (expiredJob.attempts >= (expiredJob.maxAttempts || 4)) {
      await Job.findByIdAndUpdate(expiredJob._id, {
        $set: {
          status: 'DEAD',
          finishedAt: now,
        },
      });
      deadCount += 1;
      console.warn(
        `[reaper] Expired job ${expiredJob._id} reached maxAttempts -> DEAD (slot released)`
      );
    } else {
      reapedCount += 1;
      console.warn(
        `[reaper] Re-queued expired job ${expiredJob._id} (attempt ${expiredJob.attempts}/${expiredJob.maxAttempts}, slot released)`
      );
    }
  }

  return { reapedCount, deadCount };
}

/**
 * Starts a periodic reaper timer. Returns a function to stop the timer cleanly.
 */
function startReaper(intervalMs = DEFAULT_REAPER_INTERVAL_MS) {
  let isRunning = false;

  const timer = setInterval(async () => {
    if (isRunning) return;
    isRunning = true;
    try {
      await reapExpiredJobs();
    } catch (err) {
      console.error('[reaper] Error while reaping expired jobs:', err.message);
    } finally {
      isRunning = false;
    }
  }, intervalMs);

  // Do not keep Node alive solely for this timer during shutdown
  if (typeof timer.unref === 'function') {
    timer.unref();
  }

  console.log(`[reaper] Started (interval=${intervalMs}ms)`);

  return function stopReaper() {
    clearInterval(timer);
    console.log('[reaper] Stopped');
  };
}

module.exports = {
  DEFAULT_REAPER_INTERVAL_MS,
  reapExpiredJobs,
  startReaper,
};
