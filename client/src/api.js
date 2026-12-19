import axios from 'axios';

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || '/api',
  timeout: 10000,
});

export async function fetchJobs(params = {}) {
  const { data } = await api.get('/jobs', { params });
  return data;
}

export async function submitJob(payload) {
  const { data } = await api.post('/jobs', payload);
  return data;
}

export async function cancelJob(jobId) {
  const { data } = await api.delete(`/jobs/${jobId}`);
  return data;
}

export async function fetchTenants() {
  const { data } = await api.get('/tenants');
  return data;
}

export async function createTenant(payload) {
  const { data } = await api.post('/tenants', payload);
  return data;
}

export async function fetchMetrics() {
  const { data } = await api.get('/metrics');
  return data;
}

export async function fetchCompareResults() {
  const response = await fetch('/compare-results.json', { cache: 'no-store' });
  if (!response.ok) {
    return null;
  }
  return response.json();
}

export default api;
