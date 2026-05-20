import React, { useState, useEffect } from 'react';
import { getRun } from '../../db/models.js';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from 'recharts';
import t from './tokens.js';

export default function SharedRunView({ runId }) {
  const [run, setRun] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    getRun(runId).then(({ data, error: err }) => {
      if (err || !data) { setError('Run not found or not publicly shared.'); }
      else if (!data.model_snapshot?.is_public) { setError('This model is not publicly shared.'); }
      else setRun(data);
      setLoading(false);
    });
  }, [runId]);

  if (loading) return React.createElement('div', { style: { padding: '40px', textAlign: 'center', color: '#777', fontFamily: t.fontFamily } }, 'Loading…');
  if (error) return React.createElement('div', { style: { padding: '40px', textAlign: 'center', color: t.danger, fontFamily: t.fontFamily } }, error);
  if (!run) return null;

  const allVars = [
    ...(run.model_snapshot?.stocks || []),
    ...(run.model_snapshot?.flows || []),
    ...(run.model_snapshot?.auxiliaries || []),
  ];
  const getName = id => allVars.find(v => v.id === id)?.name || id;
  const outputIds = run.results ? Object.keys(run.results.timeSeries || {}) : [];
  const chartData = (run.results?.timeAxis || []).map((time, i) => {
    const row = { time };
    for (const id of outputIds) row[id] = run.results.timeSeries[id]?.[i] ?? null;
    return row;
  });

  return React.createElement('div', { style: { fontFamily: t.fontFamily, background: t.surface.background, minHeight: '100vh' } },
    React.createElement('header', { style: { background: t.navy, color: t.white, padding: `${t.space.lg} ${t.space.xl}`, display: 'flex', justifyContent: 'space-between', alignItems: 'center' } },
      React.createElement('div', null,
        React.createElement('div', { style: { fontWeight: t.fontWeight.bold, fontSize: t.fontSize.xl } }, 'SD Studio'),
        React.createElement('div', { style: { fontSize: t.fontSize.sm, opacity: 0.8, marginTop: '2px' } }, run.run_label),
      ),
      React.createElement('span', { style: { fontSize: t.fontSize.xs, background: 'rgba(255,255,255,0.15)', padding: '4px 10px', borderRadius: t.radius.full } }, `v${run.engine_version}`),
    ),
    React.createElement('div', { style: { background: '#FEF9E7', borderBottom: '1px solid #F39C12', padding: `${t.space.sm} ${t.space.xl}`, fontSize: t.fontSize.xs, color: '#7D6608' } },
      `Run ID: ${run.id} · Seed: ${run.base_seed} · PRNG: ${run.prng_algorithm} · Engine: ${run.engine_version}`),
    React.createElement('main', { style: { maxWidth: '900px', margin: '0 auto', padding: t.space.xl } },
      run.model_description_text && React.createElement('div', { style: { marginBottom: t.space.xl } },
        React.createElement('h2', { style: { color: t.navy, marginBottom: t.space.sm } }, 'About this model'),
        React.createElement('p', { style: { color: '#444', lineHeight: 1.6 } }, run.model_description_text),
      ),
      run.narrative_text && React.createElement('div', { style: { marginBottom: t.space.xl } },
        React.createElement('h2', { style: { color: t.navy, marginBottom: t.space.sm } }, 'What this analysis shows'),
        React.createElement('p', { style: { color: '#444', lineHeight: 1.6 } }, run.narrative_text),
      ),
      chartData.length > 0 && React.createElement('div', { style: { marginBottom: t.space.xl } },
        React.createElement('h2', { style: { color: t.navy, marginBottom: t.space.sm } }, 'Results'),
        React.createElement(ResponsiveContainer, { width: '100%', height: 300 },
          React.createElement(LineChart, { data: chartData, margin: { top: 5, right: 20, bottom: 5, left: 0 } },
            React.createElement(CartesianGrid, { strokeDasharray: '3 3', stroke: '#eee' }),
            React.createElement(XAxis, { dataKey: 'time', tick: { fontSize: 11 } }),
            React.createElement(YAxis, { tick: { fontSize: 11 } }),
            React.createElement(Tooltip, { contentStyle: { fontSize: '12px' } }),
            React.createElement(Legend, { wrapperStyle: { fontSize: '12px' } }),
            ...outputIds.map((id, i) => React.createElement(Line, {
              key: id, type: 'monotone', dataKey: id, name: getName(id),
              stroke: t.chartColors[i % t.chartColors.length], strokeWidth: 2, dot: false,
            })),
          ),
        ),
      ),
      React.createElement('p', { style: { fontSize: t.fontSize.xs, color: '#999', borderTop: `1px solid ${t.surface.border}`, paddingTop: t.space.md, marginTop: t.space.xl } },
        `Results generated with SD Studio · Reproducible from run record ${run.id}`),
    ),
  );
}
