const Job = require('../models/Job');
const Tenant = require('../models/Tenant');

const DEFAULT_CANDIDATE_LIMIT = 20;
const DEFAULT_LOCK_DURATION_MS = 15000;

/**
 * Pure helper for the HRRN (Highest Response Ratio Next) formula:
 *   score = (waitMs + estTime) / estTime
 *
 * Notice how waitMs = 0 gives score = 1.0 for every job, and as waitMs grows,
 * short jobs climb faster initially while long jobs steadily climb too (no starvation).
 */
function computeHrrnScore(waitMs, estTime) {
  const safeWait = Math.max(0, waitMs || 0);
  const safeEst = Math.max(1, estTime || 1000);
  return (safeWait + safeEst) / safeEst;
}

/**
 * Returns IDs of tenants that are currently below their maxConcurrent limit.
 */
async function findEligibleTenantIds() {
  const tenants = await Tenant.find(
    { $expr: { $lt: ['$running', '$maxConcurrent'] } },
    { _id: 1 }
  ).lean();

  return tenants.map((t) => t._id);
}

/**
 * Builds the MongoDB aggregation pipeline that selects the top ready jobs
 * ordered by HRRN score descending (limit 20).
 */
function buildHrrnPipeline(now, eligibleTenantIds, limit = DEFAULT_CANDIDATE_LIMIT) {
  return [
    {
      $match: {
        status: { $in: ['PENDING', 'RETRYING'] },
        runAt: { $lte: now },
        tenantId: { $in: eligibleTenantIds },
      },
    },
    {
      $addFields: {
        waitMs: { $max: [0, { $subtract: [now, '$createdAt'] }] },
        safeEstTime: { $max: [1, { $ifNull: ['$estTime', 1000] }] },
      },
    },
    {
      $addFields: {
        score: {
          $divide: [{ $add: ['$waitMs', '$safeEstTime'] }, '$safeEstTime'],
        },
      },
    },
    {
      $sort: { score: -1, createdAt: 1 },
    },
    {
      $limit: limit,
    },
  ];
}

/**
 * Returns up to `limit` (default 20) ready candidate jobs scored by HRRN,
 * skipping any tenant whose running count has already reached maxConcurrent.
 */
async function getHrrnCandidates(now = new Date(), limit = DEFAULT_CANDIDATE_LIMIT) {
  const eligibleTenantIds = await findEligibleTenantIds();
  if (eligibleTenantIds.length === 0) {
    return [];
  }

  return Job.aggregate(buildHrrnPipeline(now, eligibleTenantIds, limit));
}

/**
 * Simple atomic claim over HRRN candidates (tries best score first, skips if taken).
 * Full tenant-slot reservation + rollback + deadlock avoidance is added in Step 8 (limits.js).
 */
async function claimNextHrrnJob(workerId, lockDurationMs = DEFAULT_LOCK_DURATION_MS) {
  const now = new Date();
  const candidates = await getHrrnCandidates(now, DEFAULT_CANDIDATE_LIMIT);

  for (const candidate of candidates) {
    const lockedUntil = new Date(Date.now() + lockDurationMs);
    const claimed = await Job.findOneAndUpdate(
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
          startedAt: new Date(),
        },
      },
      { returnDocument: 'after' }
    );

    if (claimed) {
      return claimed;
    }
  }

  return null;
}

module.exports = {
  DEFAULT_CANDIDATE_LIMIT,
  computeHrrnScore,
  findEligibleTenantIds,
  buildHrrnPipeline,
  getHrrnCandidates,
  claimNextHrrnJob,
};
