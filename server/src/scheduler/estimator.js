const JobTypeStat = require('../models/JobTypeStat');

// Sensible initial guesses before any real samples exist for a job type
const DEFAULT_ESTIMATES_MS = {
  small: 350,
  bulk: 1600,
  default: 1000,
};

/**
 * Pure helper to calculate the updated running average:
 *   newAvg = (oldAvg * oldCount + sample) / (oldCount + 1)
 */
function computeRunningAverage(oldAvg, oldCount, sample) {
  const safeCount = Math.max(0, oldCount || 0);
  const safeAvg = safeCount === 0 ? 0 : oldAvg || 0;
  const newCount = safeCount + 1;
  const newAvg = (safeAvg * safeCount + sample) / newCount;
  return {
    avgRuntime: Math.max(1, Math.round(newAvg)),
    count: newCount,
  };
}

/**
 * Looks up the estimated runtime (in ms) for a job type from JobTypeStat.
 * Falls back to DEFAULT_ESTIMATES_MS if no history exists yet.
 */
async function getEstimatedRuntime(type) {
  const normalizedType = String(type || 'default').trim();
  const stat = await JobTypeStat.findOne({ type: normalizedType }).lean();

  if (stat && stat.count > 0) {
    return Math.max(1, Math.round(stat.avgRuntime));
  }

  return DEFAULT_ESTIMATES_MS[normalizedType] || DEFAULT_ESTIMATES_MS.default;
}

/**
 * Atomically updates the running average runtime for a job type in JobTypeStat.
 * Uses an aggregation pipeline update so multiple parallel workers never overwrite
 * each other's running average.
 */
async function recordActualRuntime(type, actualTime) {
  const normalizedType = String(type || 'default').trim();
  const sample = Math.max(1, Math.round(Number(actualTime) || 1));

  const updated = await JobTypeStat.findOneAndUpdate(
    { type: normalizedType },
    [
      {
        $set: {
          type: normalizedType,
          avgRuntime: {
            $max: [
              1,
              {
                $round: [
                  {
                    $divide: [
                      {
                        $add: [
                          {
                            $multiply: [
                              { $ifNull: ['$avgRuntime', 0] },
                              { $ifNull: ['$count', 0] },
                            ],
                          },
                          sample,
                        ],
                      },
                      { $add: [{ $ifNull: ['$count', 0] }, 1] },
                    ],
                  },
                  0,
                ],
              },
            ],
          },
          count: { $add: [{ $ifNull: ['$count', 0] }, 1] },
        },
      },
    ],
    {
      upsert: true,
      returnDocument: 'after',
    }
  );

  return updated;
}

module.exports = {
  DEFAULT_ESTIMATES_MS,
  computeRunningAverage,
  getEstimatedRuntime,
  recordActualRuntime,
};
