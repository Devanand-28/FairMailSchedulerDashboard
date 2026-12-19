import React, { useEffect, useState } from 'react';
import { fetchCompareResults } from '../api.js';
import Charts from '../components/Charts.jsx';

export default function Compare() {
  const [results, setResults] = useState(null);
  const [rawJson, setRawJson] = useState('');
  const [error, setError] = useState('');
  const [sourceLabel, setSourceLabel] = useState('');

  async function loadLatest() {
    setError('');
    try {
      const data = await fetchCompareResults();
      if (data && Array.isArray(data.results)) {
        setResults(data.results);
        setSourceLabel(
          data.generatedAt
            ? `Loaded benchmark from ${new Date(data.generatedAt).toLocaleString()}`
            : 'Loaded latest compare-results.json'
        );
      } else {
        setResults(null);
        setSourceLabel('');
      }
    } catch {
      setResults(null);
      setSourceLabel('');
    }
  }

  useEffect(() => {
    loadLatest();
  }, []);

  function handlePasteLoad(e) {
    e.preventDefault();
    setError('');
    try {
      const parsed = JSON.parse(rawJson);
      const list = Array.isArray(parsed) ? parsed : parsed.results;
      if (!Array.isArray(list) || list.length === 0) {
        setError('JSON must be an array or an object with a non-empty "results" array.');
        return;
      }
      setResults(list);
      setSourceLabel('Loaded from pasted JSON');
    } catch {
      setError('Invalid JSON format.');
    }
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h2>FIFO vs Priority vs HRRN</h2>
          <div className="muted">
            {sourceLabel ||
              'Run server/demo/compareSchedulers.js to generate real comparison results.'}
          </div>
        </div>
        <button type="button" className="btn btn-secondary" onClick={loadLatest}>
          Reload Latest Results
        </button>
      </div>

      {error && <div className="alert alert-error">{error}</div>}

      {results ? (
        <>
          <Charts results={results} />
          <div className="panel" style={{ marginTop: 20 }}>
            <h3 className="section-title" style={{ marginTop: 0 }}>
              Summary Table
            </h3>
            <div className="table-wrapper">
              <table>
                <thead>
                  <tr>
                    <th>Scheduler</th>
                    <th>Avg Wait (ms)</th>
                    <th>Max Wait (ms)</th>
                    <th>Fairness Index</th>
                    <th>Deadlocks</th>
                    <th>Completed</th>
                  </tr>
                </thead>
                <tbody>
                  {results.map((row) => (
                    <tr key={row.scheduler}>
                      <td>
                        <strong>{row.scheduler}</strong>
                      </td>
                      <td>{row.avgWaitMs}</td>
                      <td>{row.maxWaitMs}</td>
                      <td>{row.fairnessIndex ?? '—'}</td>
                      <td>{row.deadlocks}</td>
                      <td>{row.completed ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      ) : (
        <div className="panel empty-state">
          <p style={{ marginTop: 0 }}>
            No benchmark file found yet at <code>client/public/compare-results.json</code>.
          </p>
          <p className="muted">
            Run <code>node server/demo/compareSchedulers.js</code> (added in Step 11) and click{' '}
            <strong>Reload Latest Results</strong>.
          </p>
        </div>
      )}

      <div className="panel">
        <h3 className="section-title" style={{ marginTop: 0 }}>
          Or Paste Benchmark JSON
        </h3>
        <form onSubmit={handlePasteLoad}>
          <div className="field" style={{ marginBottom: 12 }}>
            <textarea
              rows={4}
              placeholder='{"results":[{"scheduler":"FIFO","avgWaitMs":0,"maxWaitMs":0,"fairnessIndex":0,"deadlocks":0}]}'
              value={rawJson}
              onChange={(e) => setRawJson(e.target.value)}
            />
          </div>
          <button type="submit" className="btn btn-secondary">
            Load JSON
          </button>
        </form>
      </div>
    </div>
  );
}
