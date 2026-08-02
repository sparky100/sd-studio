import React from 'react';
import t from '../shared/tokens.js';
import { useTheme } from '../shared/ThemeContext.jsx';
import { NODE_LABELS } from '../../shared/nodeLabels.js';

function Field({ label, note, d }, children) {
  return React.createElement('div', { style: { marginBottom: t.space.lg } },
    React.createElement('label', { style: { display: 'block' } },
      React.createElement('span', { style: { display: 'block', fontSize: t.fontSize.sm, fontWeight: t.fontWeight.medium, marginBottom: t.space.xs, color: d.text } }, label),
      children,
    ),
    note && React.createElement('p', { style: { margin: '4px 0 0', fontSize: t.fontSize.xs, color: d.textMuted } }, note),
  );
}

function NumInput({ value, onChange, d, ...props }) {
  return React.createElement('input', {
    type: 'number', value: value ?? '', step: 'any',
    onChange: e => onChange(e.target.value === '' ? null : Number(e.target.value)),
    style: { width: '100%', boxSizing: 'border-box', padding: '7px 10px', border: `1px solid ${d.border}`, borderRadius: t.radius.md, fontSize: t.fontSize.base, background: d.inputBg, color: d.text },
    ...props,
  });
}

export default function ExperimentTab({ model, onChange, validationErrors = [] }) {
  const { C: d } = useTheme();
  const ed = model.experimentDefaults || {};
  const allVars = [
    ...(model.stocks || []).map(v => ({ ...v, kind: NODE_LABELS.stock.singular })),
    ...(model.flows || []).map(v => ({ ...v, kind: NODE_LABELS.flow.singular })),
    ...(model.auxiliaries || []).map(v => ({ ...v, kind: NODE_LABELS.auxiliary.singular })),
  ];
  const outputVars = ed.outputVariables || [];

  function update(patch) {
    onChange({ ...model, experimentDefaults: { ...ed, ...patch } });
  }

  const w2Active = validationErrors.some && validationErrors.some(w => w.startsWith('DT='));

  return React.createElement('div', { style: { maxWidth: '600px', padding: t.space.lg } },
    Field({ label: 'Stop time', note: 'Total simulation time.', d },
      React.createElement(NumInput, { value: ed.stopTime, min: 1, onChange: v => update({ stopTime: v ?? 100 }), d }),
    ),
    Field({
      label: 'DT',
      note: 'Smaller DT = more accurate, slower. Recommended: DT ≤ 0.25 for most models.',
      d,
    },
      React.createElement('input', {
        type: 'number', step: '0.001', min: '0.001', value: ed.dt ?? '',
        onChange: e => update({ dt: e.target.value === '' ? null : Number(e.target.value) }),
        style: {
          width: '100%', boxSizing: 'border-box', padding: '7px 10px', fontSize: t.fontSize.base,
          border: `1px solid ${w2Active ? d.warning : d.border}`, borderRadius: t.radius.md, background: d.inputBg, color: d.text,
        },
      }),
    ),
    Field({ label: 'Time unit', note: 'Used for chart axis labels, CSV export, and (if a start date is set below) converting simulation time to calendar dates.', d },
      React.createElement('select', {
        value: ed.timeUnit || 'unitless',
        onChange: e => update({ timeUnit: e.target.value }),
        style: { width: '100%', padding: '7px 10px', border: `1px solid ${d.border}`, borderRadius: t.radius.md, fontSize: t.fontSize.base, background: d.inputBg, color: d.text },
      },
        React.createElement('option', { value: 'unitless' }, 'Unitless'),
        React.createElement('option', { value: 'seconds' }, 'Seconds'),
        React.createElement('option', { value: 'days' }, 'Days'),
        React.createElement('option', { value: 'weeks' }, 'Weeks'),
        React.createElement('option', { value: 'months' }, 'Months'),
        React.createElement('option', { value: 'quarters' }, 'Quarters'),
        React.createElement('option', { value: 'years' }, 'Years'),
      ),
    ),
    Field({ label: 'Start date (optional)', note: 'When set, charts and CSV export show real calendar dates instead of raw time offsets, and equations can reference DATE.', d },
      React.createElement('input', {
        type: 'date', value: ed.startDate || '',
        onChange: e => update({ startDate: e.target.value || null }),
        style: { width: '100%', boxSizing: 'border-box', padding: '7px 10px', border: `1px solid ${d.border}`, borderRadius: t.radius.md, fontSize: t.fontSize.base, background: d.inputBg, color: d.text },
      }),
    ),
    Field({ label: 'Integration method', d },
      React.createElement('select', {
        value: ed.integrationMethod || 'rk4',
        onChange: e => update({ integrationMethod: e.target.value }),
        style: { width: '100%', padding: '7px 10px', border: `1px solid ${d.border}`, borderRadius: t.radius.md, fontSize: t.fontSize.base, background: d.inputBg, color: d.text },
      },
        React.createElement('option', { value: 'rk4' }, 'RK4 (recommended)'),
        React.createElement('option', { value: 'euler' }, 'Euler (faster, less accurate)'),
      ),
      ed.integrationMethod === 'euler' && React.createElement('p', { style: { marginTop: '4px', fontSize: t.fontSize.xs, color: d.warning } },
        'Euler is faster but less accurate. Use RK4 for professional or consultancy models.'),
    ),
    Field({ label: 'Warmup period', note: 'Statistics exclude results before this time. Set to 0 if the model starts in steady state.', d },
      React.createElement(NumInput, { value: ed.warmupPeriod, min: 0, onChange: v => update({ warmupPeriod: v ?? 0 }), d }),
    ),
    Field({ label: 'Seed (optional)', note: 'Same seed → identical results. Record the seed used in each run for reproducibility.', d },
      React.createElement('input', {
        type: 'number', step: '1',
        value: ed.seed ?? '',
        placeholder: 'Leave blank for random seed',
        onChange: e => update({ seed: e.target.value === '' ? null : Math.floor(Number(e.target.value)) }),
        style: { width: '100%', boxSizing: 'border-box', padding: '7px 10px', border: `1px solid ${d.border}`, borderRadius: t.radius.md, fontSize: t.fontSize.base, background: d.inputBg, color: d.text },
      }),
    ),
    Field({ label: '', d },
      React.createElement('label', { style: { display: 'flex', alignItems: 'center', gap: t.space.sm, cursor: 'pointer' } },
        React.createElement('input', { type: 'checkbox', checked: !!ed.stochasticTerms, onChange: e => update({ stochasticTerms: e.target.checked }) }),
        React.createElement('span', { style: { fontSize: t.fontSize.sm, color: d.text } }, 'Enable stochastic terms (NORMAL, UNIFORM functions)'),
      ),
      !ed.stochasticTerms && React.createElement('p', { style: { marginTop: '4px', fontSize: t.fontSize.xs, color: d.textMuted } },
        'NORMAL() and UNIFORM() in equations return their mean values when stochastic terms are disabled.'),
    ),

    React.createElement('div', { style: { marginTop: t.space.lg } },
      React.createElement('div', { style: { fontWeight: t.fontWeight.semibold, fontSize: t.fontSize.sm, marginBottom: t.space.sm, color: d.text } }, 'Output Variables'),
      React.createElement('p', { style: { fontSize: t.fontSize.xs, color: d.textMuted, marginBottom: t.space.sm } },
        'Only declared outputs are recorded in the time-series. More outputs = more memory during large runs.'),
      allVars.length === 0
        ? React.createElement('p', { style: { color: d.textMuted, fontSize: t.fontSize.sm } }, 'No variables defined yet.')
        : React.createElement('div', { style: { border: `1px solid ${d.border}`, borderRadius: t.radius.md, overflow: 'hidden' } },
          ...allVars.map(v => React.createElement('label', {
            key: v.id,
            style: { display: 'flex', alignItems: 'center', gap: t.space.sm, padding: '6px 12px', borderBottom: `1px solid ${d.border}`, cursor: 'pointer', fontSize: t.fontSize.sm, color: d.text },
          },
            React.createElement('input', {
              type: 'checkbox',
              checked: outputVars.includes(v.id),
              onChange: e => {
                const next = e.target.checked ? [...outputVars, v.id] : outputVars.filter(id => id !== v.id);
                update({ outputVariables: next });
              },
            }),
            React.createElement('span', { style: { color: d.textMuted, fontSize: t.fontSize.xs, width: '60px', flexShrink: 0 } }, v.kind),
            v.name,
          )),
        ),
      outputVars.length === 0 && allVars.length > 0 && React.createElement('p', { style: { color: d.danger, fontSize: t.fontSize.xs, marginTop: t.space.xs } }, 'At least one output must be selected.'),
    ),
  );
}
