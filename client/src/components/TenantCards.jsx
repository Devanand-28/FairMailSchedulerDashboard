import React from 'react';

function formatMs(ms) {
  if (!ms) return '0 ms';
  if (ms < 1000) return `${Math.round(ms)} ms`;
  return `${(ms / 1000).toFixed(2)} s`;
}

export default function TenantCards({ tenants }) {
  if (!tenants || tenants.length === 0) {
    return (
      <div className="panel empty-state">
        No tenants yet. Create one in <strong>Submit Jobs</strong> or via <code>POST /api/tenants</code>.
      </div>
    );
  }

  return (
    <div className="tenant-grid">
      {tenants.map((tenant) => (
        <div key={tenant.tenantId} className="tenant-card">
          <div className="tenant-card-header">
            <h3>{tenant.name}</h3>
            <span className="pill">
              w={tenant.weight} | max={tenant.maxConcurrent}
            </span>
          </div>
          <div className="tenant-metrics">
            <div>
              <div className="tenant-metric-val">{tenant.running}</div>
              <div className="tenant-metric-label">Running</div>
            </div>
            <div>
              <div className="tenant-metric-val">{tenant.pending}</div>
              <div className="tenant-metric-label">Pending</div>
            </div>
            <div>
              <div className="tenant-metric-val">{formatMs(tenant.avgWaitMs)}</div>
              <div className="tenant-metric-label">Avg Wait</div>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
