const Job = require('../models/Job');
const Tenant = require('../models/Tenant');

const DEFAULT_LOCK_DURATION_MS = 15000;
const DEFAULT_CANDIDATE_LIMIT = 20;

/**
 * Returns up to `limit` oldest ready jobs from tenants below maxConcurrent.
 * Used with limits.claimCandidateWithLimits() for deadlock-free FIFO claiming.
 */
async function getFifoCandidates(now = new Date(), limit = DEFAULT_CANDIDATE_LIMIT) {
  const eligibleTenants = await Tenant.find(
    { $expr: { $lt: ['$running', '$maxConcurrent'] } },
    { _id: 1 }
  ).lean();

  if (eligibleTenants.length === 0) {
    return [];
  }

  return Job.find({
    status: { $in: ['PENDING', 'RETRYING'] },
    runAt: { $lte: now },
    tenantId: { $in: eligibleTenants.map((t) => t._id) },
  })
    .sort({ createdAt: 1 })
    .limit(limit)
    .lean();
}

/**
 * Baseline FIFO picker.
 * Atomically claims the oldest ready PENDING (or RETRYING) job so two workers
 * can never grab the exact same job at the same time.
 */
async function claimNextFifoJob(workerId, lockDurationMs = DEFAULT_LOCK_DURATION_MS) {
  const now = new Date();
  const lockedUntil = new Date(now.getTime() + lockDurationMs);

  const job = await Job.findOneAndUpdate(
    {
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
    {
      sort: { createdAt: 1 }, // Oldest job first (FIFO)
      returnDocument: 'after',
    }
  );

  return job;
}

module.exports = {
  getFifoCandidates,
  claimNextFifoJob,
};
