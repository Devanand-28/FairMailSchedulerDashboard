const express = require('express');
const mongoose = require('mongoose');
const Tenant = require('../models/Tenant');
const Job = require('../models/Job');

const router = express.Router();

// POST /api/tenants - Create a new tenant
router.post('/', async (req, res) => {
  try {
    const { name, weight = 1, maxConcurrent = 2 } = req.body;

    if (!name || !String(name).trim()) {
      return res.status(400).json({ error: 'name is required' });
    }

    const tenant = await Tenant.create({
      name: String(name).trim(),
      weight,
      maxConcurrent,
      running: 0,
    });

    return res.status(201).json(tenant);
  } catch (err) {
    if (err.code === 11000) {
      return res.status(409).json({ error: 'Tenant name already exists' });
    }

    if (err.name === 'ValidationError') {
      return res.status(400).json({ error: err.message });
    }

    console.error('POST /api/tenants error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /api/tenants - List all tenants
router.get('/', async (req, res) => {
  try {
    const tenants = await Tenant.find().sort({ name: 1 });
    return res.json(tenants);
  } catch (err) {
    console.error('GET /api/tenants error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /api/tenants/:id/jobs - List all jobs belonging to a specific tenant
router.get('/:id/jobs', async (req, res) => {
  try {
    const { id } = req.params;
    const { status, limit = 50 } = req.query;

    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({ error: 'Invalid tenant ID' });
    }

    const tenant = await Tenant.findById(id);
    if (!tenant) {
      return res.status(404).json({ error: 'Tenant not found' });
    }

    const filter = { tenantId: id };
    if (status) {
      filter.status = String(status).toUpperCase();
    }

    const safeLimit = Math.min(Math.max(parseInt(limit, 10) || 50, 1), 200);

    const jobs = await Job.find(filter)
      .sort({ createdAt: -1 })
      .limit(safeLimit);

    return res.json({
      tenant,
      count: jobs.length,
      jobs,
    });
  } catch (err) {
    console.error('GET /api/tenants/:id/jobs error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

module.exports = router;
