const mongoose = require('mongoose');

const JOB_STATUSES = ['PENDING', 'RUNNING', 'COMPLETED', 'RETRYING', 'DEAD'];

const jobSchema = new mongoose.Schema(
  {
    tenantId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Tenant',
      required: true,
    },
    type: {
      type: String,
      required: true,
      trim: true,
    },
    payload: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
    status: {
      type: String,
      enum: JOB_STATUSES,
      default: 'PENDING',
    },
    attempts: {
      type: Number,
      default: 0,
      min: 0,
    },
    maxAttempts: {
      type: Number,
      default: 4,
      min: 1,
    },
    runAt: {
      type: Date,
      default: Date.now,
    },
    estTime: {
      type: Number,
      default: 1000,
      min: 1,
    },
    actualTime: {
      type: Number,
      default: null,
    },
    lockedBy: {
      type: String,
      default: null,
    },
    lockedUntil: {
      type: Date,
      default: null,
    },
    idempotencyKey: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    createdAt: {
      type: Date,
      default: Date.now,
    },
    startedAt: {
      type: Date,
      default: null,
    },
    finishedAt: {
      type: Date,
      default: null,
    },
  },
  {
    versionKey: false,
  }
);

// Fast lookup for ready jobs: status in (PENDING, RETRYING) and runAt <= now
jobSchema.index({ status: 1, runAt: 1 });

// Fast lookup for jobs belonging to a specific tenant and status
jobSchema.index({ tenantId: 1, status: 1 });

module.exports = mongoose.model('Job', jobSchema);
module.exports.JOB_STATUSES = JOB_STATUSES;
