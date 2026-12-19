import React from 'react';

function formatMs(ms) {
  if (ms === null || ms === undefined) return '—';
  if (ms < 1000) return `${Math.round(ms)} ms`;
  return `${(ms / 1000).toFixed(2)} s`;
}

function formatWait(job) {
  if (!job.startedAt) {
    const waitingNow = Math.max(0, Date.now() - new Date(job.createdAt).getTime());
    return formatMs(waitingNow);
  }
  const wait = Math.max(
    0,
    new Date(job.startedAt).getTime() - new Date(job.createdAt).getTime()
  );
  return formatMs(wait);
}

export default function QueueTable({ jobs, onCancel }) {
  if (!jobs || jobs.length === 0) {
    return (
      <div className="empty-state">
        No jobs in the queue yet. Open <strong>Submit Jobs</strong> to enqueue emails.
      </div>
    );
  }

  return (
    <div className="table-wrapper">
      <table>
        <thead>
          <tr>
            <th>Job ID</th>
            <th>Tenant</th>
            <th>Type</th>
            <th>Status</th>
            <th>Attempts</th>
            <th>Est.</th>
            <th>Actual</th>
            <th>Wait</th>
            <th>Worker</th>
            <th>Action</th>
          </tr>
        </thead>
        <tbody>
          {jobs.map((job) => {
            const tenantName =
              job.tenantId && typeof job.tenantId === 'object'
                ? job.tenantId.name
                : String(job.tenantId || '').slice(-6);
            const canCancel = job.status === 'PENDING' || job.status === 'RETRYING';

            return (
              <tr key={job._id}>
                <td>
                  <code>{String(job._id).slice(-6)}</code>
                </td>
                <td>{tenantName}</td>
                <td>{job.type}</td>
                <td>
                  <span className={`badge badge-${job.status}`}>{job.status}</span>
                </td>
                <td>
                  {job.attempts}/{job.maxAttempts}
                </td>
                <td>{formatMs(job.estTime)}</td>
                <td>{formatMs(job.actualTime)}</td>
                <td>{formatWait(job)}</td>
                <td>{job.lockedBy || '—'}</td>
                <td>
                  {canCancel ? (
                    <button
                      type="button"
                      className="btn-danger-sm"
                      onClick={() => onCancel(job._id)}
                    >
                      Cancel
                    </button>
                  ) : (
                    <span className="muted">—</span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
