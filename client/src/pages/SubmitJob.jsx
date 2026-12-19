import React, { useEffect, useState } from 'react';
import { fetchTenants, createTenant, submitJob } from '../api.js';

export default function SubmitJob() {
  const [tenants, setTenants] = useState([]);
  const [tenantId, setTenantId] = useState('');
  const [type, setType] = useState('small');
  const [count, setCount] = useState(5);
  const [subject, setSubject] = useState('Scheduler test email');
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  // Quick tenant creation fields
  const [newTenantName, setNewTenantName] = useState('');
  const [newTenantWeight, setNewTenantWeight] = useState(1);
  const [newTenantMax, setNewTenantMax] = useState(2);

  async function loadTenants() {
    try {
      const data = await fetchTenants();
      setTenants(data);
      if (data.length > 0 && !tenantId) {
        setTenantId(data[0]._id);
      }
    } catch (err) {
      setError('Cannot load tenants. Make sure the API server and MongoDB are running.');
    }
  }

  useEffect(() => {
    loadTenants();
  }, []);

  async function handleCreateTenant(e) {
    e.preventDefault();
    setError('');
    setMessage('');
    if (!newTenantName.trim()) {
      setError('Please enter a tenant name.');
      return;
    }

    try {
      const created = await createTenant({
        name: newTenantName.trim(),
        weight: Number(newTenantWeight) || 1,
        maxConcurrent: Number(newTenantMax) || 2,
      });
      setNewTenantName('');
      setMessage(`Created tenant "${created.name}".`);
      await loadTenants();
      setTenantId(created._id);
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to create tenant.');
    }
  }

  async function handleSubmitJobs(e) {
    e.preventDefault();
    setError('');
    setMessage('');

    if (!tenantId) {
      setError('Please select or create a tenant first.');
      return;
    }

    const total = Math.min(Math.max(parseInt(count, 10) || 1, 1), 100);
    setSubmitting(true);

    try {
      const batchId = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      let sent = 0;

      for (let i = 1; i <= total; i += 1) {
        await submitJob({
          tenantId,
          type,
          payload: {
            to: `user${i}@example.com`,
            subject: `${subject} (#${i})`,
          },
          idempotencyKey: `${batchId}-${i}`,
        });
        sent += 1;
      }

      setMessage(`Successfully submitted ${sent} "${type}" email job(s).`);
    } catch (err) {
      setError(err.response?.data?.error || 'Failed while submitting jobs.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h2>Submit Email Jobs</h2>
          <div className="muted">Choose a tenant, email type (small or bulk), and batch size.</div>
        </div>
      </div>

      {error && <div className="alert alert-error">{error}</div>}
      {message && <div className="alert alert-success">{message}</div>}

      <div className="panel">
        <h3 className="section-title" style={{ marginTop: 0 }}>
          Enqueue Emails
        </h3>
        <form onSubmit={handleSubmitJobs}>
          <div className="form-grid">
            <div className="field">
              <label htmlFor="tenant-select">Tenant</label>
              <select
                id="tenant-select"
                value={tenantId}
                onChange={(e) => setTenantId(e.target.value)}
              >
                {tenants.length === 0 && <option value="">No tenants available</option>}
                {tenants.map((t) => (
                  <option key={t._id} value={t._id}>
                    {t.name} (w={t.weight}, max={t.maxConcurrent})
                  </option>
                ))}
              </select>
            </div>

            <div className="field">
              <label htmlFor="type-select">Email Type</label>
              <select
                id="type-select"
                value={type}
                onChange={(e) => setType(e.target.value)}
              >
                <option value="small">small (fast: ~0.2–0.5s)</option>
                <option value="bulk">bulk (slow: ~1.2–2.0s)</option>
              </select>
            </div>

            <div className="field">
              <label htmlFor="count-input">Number of Emails (1–100)</label>
              <input
                id="count-input"
                type="number"
                min="1"
                max="100"
                value={count}
                onChange={(e) => setCount(e.target.value)}
              />
            </div>

            <div className="field">
              <label htmlFor="subject-input">Subject Prefix</label>
              <input
                id="subject-input"
                type="text"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
              />
            </div>
          </div>

          <button type="submit" className="btn" disabled={submitting || !tenantId}>
            {submitting ? 'Submitting...' : `Submit ${count} Job(s)`}
          </button>
        </form>
      </div>

      <div className="panel">
        <h3 className="section-title" style={{ marginTop: 0 }}>
          Quick Add Tenant
        </h3>
        <form onSubmit={handleCreateTenant}>
          <div className="form-grid">
            <div className="field">
              <label htmlFor="new-tenant-name">Tenant Name</label>
              <input
                id="new-tenant-name"
                type="text"
                placeholder="e.g. Acme Corp or NoisyBulk"
                value={newTenantName}
                onChange={(e) => setNewTenantName(e.target.value)}
              />
            </div>

            <div className="field">
              <label htmlFor="new-tenant-weight">Weight (for Priority baseline)</label>
              <input
                id="new-tenant-weight"
                type="number"
                min="1"
                value={newTenantWeight}
                onChange={(e) => setNewTenantWeight(e.target.value)}
              />
            </div>

            <div className="field">
              <label htmlFor="new-tenant-max">Max Concurrent Jobs</label>
              <input
                id="new-tenant-max"
                type="number"
                min="1"
                value={newTenantMax}
                onChange={(e) => setNewTenantMax(e.target.value)}
              />
            </div>
          </div>

          <button type="submit" className="btn btn-secondary">
            Create Tenant
          </button>
        </form>
      </div>
    </div>
  );
}
