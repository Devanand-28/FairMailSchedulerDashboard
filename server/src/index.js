require('dotenv').config();
const express = require('express');
const cors = require('cors');
const connectDB = require('./config/db');

// Register Mongoose models on startup so indexes are created
require('./models/Tenant');
require('./models/Job');
require('./models/JobTypeStat');

const jobsRouter = require('./routes/jobs');
const tenantsRouter = require('./routes/tenants');
const metricsRouter = require('./routes/metrics');
const { startReaper } = require('./scheduler/reaper');

const app = express();

// Middleware
app.use(cors());
app.use(express.json());

// Basic health check route
app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    service: 'fair-mail-scheduler',
    timestamp: new Date().toISOString(),
  });
});

// REST API routes
app.use('/api/jobs', jobsRouter);
app.use('/api/tenants', tenantsRouter);
app.use('/api/metrics', metricsRouter);

const PORT = process.env.PORT || 5000;

async function startServer() {
  await connectDB();
  const stopReaper = startReaper();

  const server = app.listen(PORT, () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });

  const shutdown = () => {
    stopReaper();
    server.close(() => process.exit(0));
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

startServer();
