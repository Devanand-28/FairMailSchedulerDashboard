import React from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Cell,
} from 'recharts';

const COLORS = {
  FIFO: '#64748b',
  Priority: '#d97706',
  HRRN: '#2563eb',
};

function SingleMetricChart({ title, subtitle, data, dataKey, unit = '' }) {
  return (
    <div className="chart-card">
      <h3>{title}</h3>
      <p>{subtitle}</p>
      <div style={{ width: '100%', height: 240 }}>
        <ResponsiveContainer>
          <BarChart data={data} margin={{ top: 8, right: 16, left: 0, bottom: 4 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
            <XAxis dataKey="scheduler" tick={{ fontSize: 12 }} />
            <YAxis tick={{ fontSize: 12 }} />
            <Tooltip formatter={(value) => `${value}${unit}`} />
            <Bar dataKey={dataKey} radius={[6, 6, 0, 0]}>
              {data.map((entry) => (
                <Cell
                  key={entry.scheduler}
                  fill={COLORS[entry.scheduler] || '#2563eb'}
                />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

export default function Charts({ results }) {
  return (
    <div className="charts-grid">
      <SingleMetricChart
        title="Average Wait Time (ms)"
        subtitle="Lower is better — short jobs finish quickly under HRRN."
        data={results}
        dataKey="avgWaitMs"
        unit=" ms"
      />
      <SingleMetricChart
        title="Maximum Wait Time (ms)"
        subtitle="Lower is better — bounded wait proves no starvation."
        data={results}
        dataKey="maxWaitMs"
        unit=" ms"
      />
      <SingleMetricChart
        title="Fairness Index (Jain's)"
        subtitle="Closer to 1.0 means tenants waited more evenly."
        data={results}
        dataKey="fairnessIndex"
      />
      <SingleMetricChart
        title="Deadlock Count"
        subtitle="Expected 0 across all policies thanks to fixed lock order."
        data={results}
        dataKey="deadlocks"
      />
    </div>
  );
}
