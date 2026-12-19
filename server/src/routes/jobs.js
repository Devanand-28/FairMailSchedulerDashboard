const express = require('express');
const mongoose = require('mongoose');
const Job = require('../models/Job');
const Tenant = require('../models/Tenant');
const { getEstimatedRuntime } = require('../scheduler/estimator');

const router = express.Router();

// POST /api/jobs - Submit a new email job
router.post('/', async (req, res) => {
  try {
    const {
      tenantId,
      type,
      payload = {},
      idempotencyKey,
      maxAttempts,
      estTime,
      runAt,
    } = req.body;

    if (!tenantId || !type || !idempotencyKey) {
      return res.status(400).json({
        error: 'tenantId, type, and idempotencyKey are required',
      });
    }

    if (!mongoose.isValidObjectId(tenantId)) {
      return res.status(400).json({ error: 'Invalid tenantId' });
    }

    const tenant = await Tenant.findById(tenantId);
    if (!tenant) {
      return res.status(404).json({ error: 'Tenant not found' });
    }

    const normalizedType = String(type).trim();

    const jobData = {
      tenantId,
      type: normalizedType,
      payload,
      idempotencyKey: String(idempotencyKey).trim(),
      status: 'PENDING',
      runAt: runAt ? new Date(runAt) : new Date(),
      estTime:
        estTime !== undefined
          ? estTime
          : await getEstimatedRuntime(normalizedType),
    };

    if (maxAttempts !== undefined) {
      jobData.maxAttempts = maxAttempts;
    }

    const job = await Job.create(jobData);
    return res.status(201).json(job);
  } catch (err) {
    // MongoDB duplicate key error (enforced by unique index on idempotencyKey)
    if (err.code === 11000) {
      return res.status(409).json({
        error: 'Duplicate idempotencyKey: a job with this key already exists',
      });
    }

    if (err.name === 'ValidationError') {
      return res.status(400).json({ error: err.message });
    }

    console.error('POST /api/jobs error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /api/jobs - List jobs (optional filters: status, tenantId, limit)
router.get('/', async (req, res) => {
  try {
    const { status, tenantId, limit = 50 } = req.query;
    const filter = {};

    if (status) {
      filter.status = String(status).toUpperCase();
    }

    if (tenantId) {
      if (!mongoose.isValidObjectId(tenantId)) {
        return res.status(400).json({ error: 'Invalid tenantId' });
      }
      filter.tenantId = tenantId;
    }

    const safeLimit = Math.min(Math.max(parseInt(limit, 10) || 50, 1), 200);

    const jobs = await Job.find(filter)
      .sort({ createdAt: -1 })
      .limit(safeLimit)
      .populate('tenantId', 'name weight maxConcurrent running');

    return res.json(jobs);
  } catch (err) {
    console.error('GET /api/jobs error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /api/jobs/:id - Get a single job's status and details
router.get('/:id', async (req, res) => {
  try {
    const { id } = req.params;

    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({ error: 'Invalid job ID' });
    }

    const job = await Job.findById(id).populate(
      'tenantId',
      'name weight maxConcurrent running'
    );

    if (!job) {
      return res.status(404).json({ error: 'Job not found' });
    }

    return res.json(job);
  } catch (err) {
    console.error('GET /api/jobs/:id error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// DELETE /api/jobs/:id - Cancel a PENDING or RETRYING job
router.delete('/:id', async (req, res) => {
  try {
    const { id } = req.params;

    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({ error: 'Invalid job ID' });
    }

    // Atomic delete ensures we do not cancel a job right after a worker claims it
    const deleted = await Job.findOneAndDelete({
      _id: id,
      status: { $in: ['PENDING', 'RETRYING'] },
    });

    if (deleted) {
      return res.json({
        message: 'Job cancelled',
        jobId: deleted._id,
        status: deleted.status,
      });
    }

    // Not deleted: either missing or no longer cancellable
    const existing = await Job.findById(id);
    if (!existing) {
      return res.status(404).json({ error: 'Job not found' });
    }

    return res.status(409).json({
      error: `Cannot cancel job in ${existing.status} state`,
    });
  } catch (err) {
    console.error('DELETE /api/jobs/:id error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

module.exports = router;
