const mongoose = require('mongoose');

const tenantSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    weight: {
      type: Number,
      default: 1,
      min: 1,
    },
    maxConcurrent: {
      type: Number,
      default: 2,
      min: 1,
    },
    running: {
      type: Number,
      default: 0,
      min: 0,
    },
  },
  {
    timestamps: true,
  }
);

module.exports = mongoose.model('Tenant', tenantSchema);
