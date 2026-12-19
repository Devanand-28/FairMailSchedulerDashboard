import React, { useEffect, useState, useCallback } from 'react';
import { fetchJobs, fetchMetrics, cancelJob } from '../api.js';
import TenantCards from '../components/TenantCards.jsx';
import QueueTable from '../components/QueueTable.jsx';

function formatMs(ms) {
  if (!ms) return '0 ms';
  if (ms < 1000) return `${Math.round(ms)} ms`;
  return `${(ms / 1000).toFixed(2)} s`;
}

export default function Dashboard() {
  const [jobs, setJobs] = useState([]);
  const [metrics, setMetrics] = useState(null);
  const [error, setError] = useState('');
  const [lastUpdated, setLastUpdated] = useState(null);

  const loadData = useCallback(async () => {
    try {
      const [jobsData, metricsData] = await Promise.all([
        fetchJobs({ limit: 50 }),
        fetchMetrics(),
      ]);
      setJobs(jobsData);
      setMetrics(metricsData);
      setError('');
      setLastUpdated(new Date());
    } catch (err) {
      setError(
        err.response?.data?.error ||
          'Cannot reach API server. Make sure server/ and MongoDB are running.'
      );
    }
  }, []);

  useEffect(() => {
    loadData();
    // Auto-refresh every 2 seconds as specified in the PDF
    const timer = setInterval(loadData, 2000);
    return () => clearInterval(timer);
  }, [loadData]);

  async function handleCancel(jobId) {
    try {
      await cancelJob(jobId);
      await loadData();
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to cancel job');
    }
  }

  const counts = metrics?.counts || {
    PENDING: 0,
    RUNNING: 0,
    COMPLETED: 0,
    RETRYING: 0,
    DEAD: 0,
    total: 0,
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h2>Live Queue Dashboard</h2>
          <div className="muted">
            Auto-refreshes every 2 seconds
            {lastUpdated ? ` · Last updated ${lastUpdated.toLocaleTimeString()}` : ''}
          </div>
        </div>
        <button type="button" className="btn btn-secondary" onClick={loadData}>
          Refresh Now
        </button>
      </div>

      {error && <div className="alert alert-error">{error}</div>}

      <div className="stats-row">
        <div className="stat-card">
          <div className="stat-label">Pending</div>
          <div className="stat-value">{counts.PENDING}</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Running</div>
          <div className="stat-value">{counts.RUNNING}</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Retrying</div>
          <div className="stat-value">{counts.RETRYING}</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Completed</div>
          <div className="stat-value">{counts.COMPLETED}</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Dead</div>
          <div className="stat-value">{counts.DEAD}</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Avg Wait</div>
          <div className="stat-value">{formatMs(metrics?.avgWaitMs)}</div>
        </div>
      </div>

      <h3 className="section-title">Per-Tenant Status</h3>
      <TenantCards tenants={metrics?.tenants || []} />

      <div className="panel">
        <h3 className="section-title" style={{ marginTop: 0 }}>
          Recent Jobs ({jobs.length})
        </h3>
        <QueueTable jobs={jobs} onCancel={handleCancel} />
      </div>
    </div>
  );
}
