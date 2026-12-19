import React, { useState } from 'react';
import Dashboard from './pages/Dashboard.jsx';
import SubmitJob from './pages/SubmitJob.jsx';
import Compare from './pages/Compare.jsx';

export default function App() {
  const [page, setPage] = useState('dashboard');

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <h1>Fair Multi-Tenant Mail Scheduler</h1>
          <p>HRRN scheduling · Per-tenant fairness · Zero deadlock</p>
        </div>
        <nav className="nav-tabs" aria-label="Primary navigation">
          <button
            type="button"
            className={`nav-tab ${page === 'dashboard' ? 'active' : ''}`}
            onClick={() => setPage('dashboard')}
          >
            Dashboard
          </button>
          <button
            type="button"
            className={`nav-tab ${page === 'submit' ? 'active' : ''}`}
            onClick={() => setPage('submit')}
          >
            Submit Jobs
          </button>
          <button
            type="button"
            className={`nav-tab ${page === 'compare' ? 'active' : ''}`}
            onClick={() => setPage('compare')}
          >
            Compare
          </button>
        </nav>
      </header>

      <main className="main-content">
        {page === 'dashboard' && <Dashboard />}
        {page === 'submit' && <SubmitJob />}
        {page === 'compare' && <Compare />}
      </main>
    </div>
  );
}
