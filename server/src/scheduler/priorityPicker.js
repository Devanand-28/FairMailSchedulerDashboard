const Job = require('../models/Job');
const Tenant = require('../models/Tenant');

const DEFAULT_CANDIDATE_LIMIT = 20;

/**
 * Baseline Priority picker: always picks ready jobs from the highest-weight tenant first,
 * breaking ties by oldest createdAt. Low-weight tenants can starve under heavy load!
 */
async function getPriorityCandidates(now = new Date(), limit = DEFAULT_CANDIDATE_LIMIT) {
  const eligibleTenants = await Tenant.find(
    { $expr: { $lt: ['$running', '$maxConcurrent'] } },
    { _id: 1, weight: 1 }
  ).lean();

  if (eligibleTenants.length === 0) {
    return [];
  }

  const eligibleIds = eligibleTenants.map((t) => t._id);

  return Job.aggregate([
    {
      $match: {
        status: { $in: ['PENDING', 'RETRYING'] },
        runAt: { $lte: now },
        tenantId: { $in: eligibleIds },
      },
    },
    {
      $lookup: {
        from: 'tenants',
        localField: 'tenantId',
        foreignField: '_id',
        as: 'tenant',
      },
    },
    { $unwind: '$tenant' },
    {
      $addFields: {
        priorityWeight: { $ifNull: ['$tenant.weight', 1] },
      },
    },
    { $sort: { priorityWeight: -1, createdAt: 1 } },
    { $limit: limit },
    { $project: { tenant: 0 } },
  ]);
}

module.exports = {
  getPriorityCandidates,
};
