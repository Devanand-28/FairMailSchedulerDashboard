const express = require('express');
const Job = require('../models/Job');
const Tenant = require('../models/Tenant');

const router = express.Router();

// Jain's fairness index: (sum(x))^2 / (n * sum(x^2)), ranges from 1/n to 1 (1 = perfectly fair)
function calculateJainsFairness(values) {
  const positive = values.filter((v) => v > 0);
  if (positive.length === 0) return null;

  const sum = positive.reduce((acc, v) => acc + v, 0);
  const sumSq = positive.reduce((acc, v) => acc + v * v, 0);
  return Number(((sum * sum) / (positive.length * sumSq)).toFixed(4));
}

// GET /api/metrics - Queue counts, wait times, runtime stats, and per-tenant fairness
router.get('/', async (req, res) => {
  try {
    // 1. Count jobs by status
    const statusAgg = await Job.aggregate([
      { $group: { _id: '$status', count: { $sum: 1 } } },
    ]);

    const counts = {
      PENDING: 0,
      RUNNING: 0,
      COMPLETED: 0,
      RETRYING: 0,
      DEAD: 0,
      total: 0,
    };

    for (const row of statusAgg) {
      counts[row._id] = row.count;
      counts.total += row.count;
    }

    // 2. Overall wait time (startedAt - createdAt) and actual runtime
    const overallAgg = await Job.aggregate([
      { $match: { startedAt: { $ne: null } } },
      {
        $project: {
          waitMs: { $subtract: ['$startedAt', '$createdAt'] },
          actualTime: 1,
        },
      },
      {
        $group: {
          _id: null,
          avgWaitMs: { $avg: '$waitMs' },
          maxWaitMs: { $max: '$waitMs' },
          avgRuntimeMs: { $avg: '$actualTime' },
          startedCount: { $sum: 1 },
        },
      },
    ]);

    const overall = overallAgg[0] || {
      avgWaitMs: 0,
      maxWaitMs: 0,
      avgRuntimeMs: 0,
      startedCount: 0,
    };

    // 3. Per-tenant breakdown
    const tenants = await Tenant.find().sort({ name: 1 }).lean();
    const tenantJobAgg = await Job.aggregate([
      {
        $group: {
          _id: { tenantId: '$tenantId', status: '$status' },
          count: { $sum: 1 },
        },
      },
    ]);

    const tenantWaitAgg = await Job.aggregate([
      { $match: { startedAt: { $ne: null } } },
      {
        $group: {
          _id: '$tenantId',
          avgWaitMs: { $avg: { $subtract: ['$startedAt', '$createdAt'] } },
          maxWaitMs: { $max: { $subtract: ['$startedAt', '$createdAt'] } },
        },
      },
    ]);

    const waitByTenant = new Map();
    for (const row of tenantWaitAgg) {
      waitByTenant.set(String(row._id), {
        avgWaitMs: Math.round(row.avgWaitMs || 0),
        maxWaitMs: Math.round(row.maxWaitMs || 0),
      });
    }

    const statusByTenant = new Map();
    for (const row of tenantJobAgg) {
      const key = String(row._id.tenantId);
      if (!statusByTenant.has(key)) {
        statusByTenant.set(key, {
          PENDING: 0,
          RUNNING: 0,
          COMPLETED: 0,
          RETRYING: 0,
          DEAD: 0,
        });
      }
      statusByTenant.get(key)[row._id.status] = row.count;
    }

    const perTenant = tenants.map((tenant) => {
      const key = String(tenant._id);
      const tCounts = statusByTenant.get(key) || {
        PENDING: 0,
        RUNNING: 0,
        COMPLETED: 0,
        RETRYING: 0,
        DEAD: 0,
      };
      const tWait = waitByTenant.get(key) || { avgWaitMs: 0, maxWaitMs: 0 };

      return {
        tenantId: tenant._id,
        name: tenant.name,
        weight: tenant.weight,
        maxConcurrent: tenant.maxConcurrent,
        running: tenant.running,
        pending: tCounts.PENDING + tCounts.RETRYING,
        completed: tCounts.COMPLETED,
        dead: tCounts.DEAD,
        avgWaitMs: tWait.avgWaitMs,
        maxWaitMs: tWait.maxWaitMs,
      };
    });

    const waitFairness = calculateJainsFairness(
      perTenant.map((t) => t.avgWaitMs)
    );

    return res.json({
      counts,
      avgWaitMs: Math.round(overall.avgWaitMs || 0),
      maxWaitMs: Math.round(overall.maxWaitMs || 0),
      avgRuntimeMs: Math.round(overall.avgRuntimeMs || 0),
      fairnessIndex: waitFairness,
      tenants: perTenant,
    });
  } catch (err) {
    console.error('GET /api/metrics error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

module.exports = router;
