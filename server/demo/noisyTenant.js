// Floods the live REST API with one noisy tenant sending many slow bulk emails
// while two small tenants send a few quick emails.
// Usage: node server/demo/noisyTenant.js

const API_URL = process.env.API_URL || 'http://localhost:5000/api';

async function request(path, options = {}) {
  const res = await fetch(`${API_URL}${path}`, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  });
  const body = await res.json();
  if (!res.ok) {
    throw new Error(`${options.method || 'GET'} ${path} failed (${res.status}): ${body.error || 'unknown error'}`);
  }
  return body;
}

async function ensureTenant(name, weight, maxConcurrent) {
  const existing = await request('/tenants');
  const found = existing.find((t) => t.name === name);
  if (found) return found;

  return request('/tenants', {
    method: 'POST',
    body: JSON.stringify({ name, weight, maxConcurrent }),
  });
}

async function submitBatch(tenant, type, count, batchTag) {
  for (let i = 1; i <= count; i += 1) {
    await request('/jobs', {
      method: 'POST',
      body: JSON.stringify({
        tenantId: tenant._id,
        type,
        payload: {
          to: `${tenant.name.toLowerCase()}-${i}@example.com`,
          subject: `${type.toUpperCase()} email #${i}`,
        },
        idempotencyKey: `${batchTag}-${tenant.name}-${type}-${i}`,
      }),
    });
  }
  console.log(`Submitted ${count} "${type}" jobs for ${tenant.name} (w=${tenant.weight}, max=${tenant.maxConcurrent})`);
}

async function main() {
  console.log(`Using API: ${API_URL}`);

  const noisy = await ensureTenant('NoisyBulk', 5, 2);
  const alpha = await ensureTenant('SmallAlpha', 1, 2);
  const beta = await ensureTenant('SmallBeta', 1, 2);

  const batchTag = `demo-${Date.now()}`;

  // Noisy tenant floods first with 20 slow bulk emails
  await submitBatch(noisy, 'bulk', 20, batchTag);
  // Small tenants arrive right behind with quick emails
  await submitBatch(alpha, 'small', 5, batchTag);
  await submitBatch(beta, 'small', 5, batchTag);

  console.log('Done! Open the Dashboard to watch workers process the queue.');
}

main().catch((err) => {
  console.error('Demo failed:', err.message);
  process.exit(1);
});
