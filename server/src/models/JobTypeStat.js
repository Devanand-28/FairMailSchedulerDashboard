const mongoose = require('mongoose');

const jobTypeStatSchema = new mongoose.Schema(
  {
    type: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    avgRuntime: {
      type: Number,
      default: 1000,
      min: 1,
    },
    count: {
      type: Number,
      default: 0,
      min: 0,
    },
  },
  {
    timestamps: true,
  }
);

module.exports = mongoose.model('JobTypeStat', jobTypeStatSchema);
