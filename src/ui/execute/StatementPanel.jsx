import { useMemo, useState } from 'react';
import t from '../shared/tokens.js';
import { useTheme } from '../shared/ThemeContext.jsx';
import { buildStatement, differenceStatement } from '../../engine/statementTable.js';
import { buildStatementCsv } from '../../reports/csvExport.js';
import { downloadText } from '../shared/downloadText.js';
import { IconDownload } from '../shared/Icon.jsx';
import OutputLayoutEditor from './OutputLayoutEditor.jsx';

// The financial table: the modeller's output sections as rows, reporting
// periods as columns. The arithmetic lives in engine/statementTable.js, which
// carries the rule per row (sum over the period / value at period end / period
// average) and marks a period that the run only partly covers.
//
// The scope ticks choose which sections the table shows. They are deliberately
// local to this view: hiding Customers from the table must not remove them
// from the charts, the metric cards or the CSV.

const PERIOD_LABELS = { year: 'Year', quarter: 'Quarter', month: 'Month', slices: 'Equal slices' };
const RULE_TAGS = { integral: 'sum', end: 'end', mean: 'mean' };
const RULE_TITLES = {
  integral: 'Summed over the period: a rate × the time it applies for.',
  end: 'The last recorded value in the period.',
  mean: 'Averaged over the recorded steps: a per-unit figure cannot be added or taken as a final value.',
};

function formatCell(value, units) {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  const u = String(units || '');
  const abs = Math.abs(value);
  if (u.includes('%')) return `${Number(value.toFixed(1))}%`;
  if (/[£$€]/.test(u)) {
    const symbol = (u.match(/[£$€]/) || [''])[0];
    const body = abs >= 1e9 ? `${Number((value / 1e9).toFixed(2))}bn`
      : abs >= 1e6 ? `${Number((value / 1e6).toFixed(2))}m`
        : abs >= 100 ? Number(Math.round(value)).toLocaleString('en-GB')
          : Number(value.toFixed(2)).toString();
    return `${symbol}${body}`;
  }
  if (abs >= 1000) return Number(Math.round(value)).toLocaleString('en-GB');
  if (abs >= 1) return Number(value.toFixed(1)).toString();
  return Number(value.toPrecision(2)).toString();
}

// onChangeModel (optional) lets the modeller arrange the lines: the report
// layout editor opens above the table. The published page has no editor.
export default function StatementPanel({ model, result, showScope = true, exposedIds = null, allowDownload = true, comparisons = [], onChangeModel = null, element = undefined, aggregate = false, filterNote = null }) {
  const { C: d } = useTheme();
  const [arranging, setArranging] = useState(false);
  const [period, setPeriod] = useState(null);
  const [hidden, setHidden] = useState(() => new Set());
  const [runId, setRunId] = useState('this');
  const [mode, setMode] = useState('values');

  // The segment scope, if a caller set one. `element` keeps one segment's
  // rows (whole-variable lines still show); `aggregate` replaces every
  // subscripted variable's element rows with one combined row.
  const segmentOptions = {
    ...(element != null ? { element } : {}),
    ...(aggregate ? { aggregate: true } : {}),
  };

  const statement = useMemo(
    () => buildStatement(model, result, { ...(period ? { period } : {}), ...(exposedIds ? { onlyVariableIds: exposedIds } : {}), ...segmentOptions }),
    [model, result, period, exposedIds, element, aggregate],
  );

  const sectionIds = useMemo(
    () => statement.sections.map(s => s.id).filter(id => !hidden.has(id)),
    [statement.sections, hidden],
  );

  // The runs this table can show: this one, plus any comparison the surface
  // already holds (saved runs on the Run tab, the cases on a published page).
  // No extra runs are computed here — a picker that silently re-ran the engine
  // would be slow on a large model and surprising on a published page.
  const runs = useMemo(() => ([
    { id: 'this', label: 'This run', model, result },
    ...comparisons
      .filter(c => c && c.result)
      .map(c => ({ id: c.id, label: c.label, model: c.model || model, result: c.result })),
  ]), [comparisons, model, result]);
  const selected = runs.find(r => r.id === runId) || runs[0];

  const scoped = useMemo(() => {
    const options = {
      period: statement.period,
      sectionIds,
      ...(exposedIds ? { onlyVariableIds: exposedIds } : {}),
      ...segmentOptions,
    };
    const base = buildStatement(model, result, options);
    const chosen = selected.id === 'this' ? base : buildStatement(selected.model, selected.result, options);
    // A difference is the chosen run minus this run, per cell. It is a
    // difference, not a change over time: for a stock it is the gap between
    // two period-end values.
    return (mode === 'difference' && selected.id !== 'this')
      ? differenceStatement(base, chosen)
      : chosen;
  }, [model, result, selected, statement.period, sectionIds, exposedIds, mode, element, aggregate]);

  const toggle = (id) => setHidden(prev => {
    const next = new Set(prev);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });

  // The CSV is the table on screen — same periods, same ticked sections, same
  // numbers — built by the same object, so the file cannot disagree with the
  // page. A UTF-8 BOM is prepended for Excel: without it a double-click shows
  // "Â£" where the units say £.
  function handleDownload() {
    const csv = buildStatementCsv(scoped);
    if (!csv) return;
    const safe = String(model?.name || 'model').replace(/[^a-z0-9]+/gi, '_').toLowerCase();
    downloadText(`\uFEFF${csv}`, `${safe}_financial-table.csv`, 'text/csv');
  }

  const cellStyle = { textAlign: 'right', padding: '5px 10px', borderBottom: `1px solid ${d.border}`, color: d.text, whiteSpace: 'nowrap' };
  const headStyle = { textAlign: 'right', padding: '6px 10px', borderBottom: `1px solid ${d.border}`, background: d.surfaceAlt, color: d.textMuted, fontWeight: t.fontWeight.semibold, position: 'sticky', top: 0 };

  return (
    <div>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: t.space.sm, marginBottom: t.space.sm }}>
        <span style={{ fontSize: t.fontSize.xs, color: d.textMuted }}>Periods</span>
        {scoped.choices.map(choice => (
          <button
            key={choice}
            type="button"
            aria-pressed={scoped.period === choice}
            onClick={() => setPeriod(choice)}
            style={{
              padding: '3px 10px', borderRadius: t.radius.sm, cursor: 'pointer', fontSize: t.fontSize.xs,
              border: `1px solid ${scoped.period === choice ? d.accent : d.border}`,
              background: scoped.period === choice ? d.accent + '18' : 'none',
              color: scoped.period === choice ? d.text : d.textMuted,
            }}
          >{PERIOD_LABELS[choice]}</button>
        ))}
        {scoped.period === 'slices' && (
          <span style={{ fontSize: '10px', color: d.textMuted }}>10 equal slices of the run</span>
        )}
        {onChangeModel && (
          <button
            type="button"
            aria-pressed={arranging}
            onClick={() => setArranging(a => !a)}
            style={{ marginLeft: 'auto', padding: '4px 10px', border: `1px solid ${arranging ? d.accent : d.border}`, borderRadius: t.radius.md, background: arranging ? d.accent + '18' : 'none', cursor: 'pointer', fontSize: t.fontSize.xs, color: d.text }}
          >Arrange lines</button>
        )}
        {allowDownload && (
          <button
            type="button"
            onClick={handleDownload}
            style={{ marginLeft: 'auto', padding: '4px 10px', display: 'flex', alignItems: 'center', gap: '5px', border: `1px solid ${d.border}`, borderRadius: t.radius.md, background: 'none', cursor: 'pointer', fontSize: t.fontSize.xs, color: d.text }}
          ><IconDownload size={13} />Download CSV</button>
        )}
      </div>
      {arranging && onChangeModel && (
        <div style={{ marginBottom: t.space.sm }}>
          <OutputLayoutEditor model={model} onChange={onChangeModel} />
        </div>
      )}

      {runs.length > 1 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: t.space.md, marginBottom: t.space.sm }}>
          <label style={{ fontSize: t.fontSize.xs, color: d.textMuted }}>
            Show
            <select
              aria-label="Run to show"
              value={selected.id}
              onChange={e => setRunId(e.target.value)}
              style={{ marginLeft: '6px', padding: '3px 6px', border: `1px solid ${d.border}`, borderRadius: t.radius.sm, background: d.inputBg, color: d.text, fontSize: t.fontSize.xs }}
            >
              {runs.map(run => <option key={run.id} value={run.id}>{run.label}</option>)}
            </select>
          </label>
          <label style={{ display: 'flex', alignItems: 'center', gap: '4px', fontSize: t.fontSize.xs, color: d.text, opacity: selected.id === 'this' ? 0.5 : 1 }}>
            <input
              type="checkbox"
              aria-label="Difference vs this run"
              disabled={selected.id === 'this'}
              checked={mode === 'difference' && selected.id !== 'this'}
              onChange={e => setMode(e.target.checked ? 'difference' : 'values')}
            />
            Difference vs this run
          </label>
        </div>
      )}

      {showScope && scoped.sections.length > 1 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: t.space.sm, marginBottom: t.space.sm }}>
          <span style={{ fontSize: t.fontSize.xs, color: d.textMuted }}>Sections in this table</span>
          {scoped.sections.map(section => (
            <label key={section.id} style={{ display: 'flex', alignItems: 'center', gap: '4px', fontSize: t.fontSize.xs, color: d.text, cursor: 'pointer' }}>
              <input type="checkbox" checked={!hidden.has(section.id)} onChange={() => toggle(section.id)} />
              {section.name}
              <span style={{ color: d.textMuted, fontSize: '10px' }}>{section.count}</span>
            </label>
          ))}
        </div>
      )}

      {filterNote && (
        <p style={{ margin: '0 0 8px', fontSize: t.fontSize.xs, color: d.textMuted }}>{filterNote}</p>
      )}

      {scoped.columns.length === 0 || scoped.rows.length === 0 ? (
        <div style={{ padding: t.space.lg, border: `1px dashed ${d.border}`, borderRadius: t.radius.md, color: d.textMuted, fontSize: t.fontSize.sm }}>
          Nothing to show in this table. Tick the outputs you want (⚙ Settings → Outputs), or tick a section above.
        </div>
      ) : (
        <div style={{ overflowX: 'auto', border: `1px solid ${d.border}`, borderRadius: t.radius.md }}>
          <table style={{ borderCollapse: 'collapse', width: '100%', fontSize: t.fontSize.xs }}>
            <thead>
              <tr>
                <th style={{ ...headStyle, textAlign: 'left', position: 'sticky', left: 0, zIndex: 2, background: d.surfaceAlt }}>Line</th>
                {scoped.columns.map(column => (
                  <th key={column.key} style={{ ...headStyle, whiteSpace: 'nowrap' }} title={column.short ? 'This period is only partly covered by the run.' : undefined}>
                    {column.label}{column.short ? ' *' : ''}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {scoped.rows.map(row => (row.kind === 'section' ? (
                <tr key={`section-${row.id}`}>
                  <td
                    colSpan={scoped.columns.length + 1}
                    style={{ padding: '6px 10px', background: d.surfaceAlt, color: d.text, fontWeight: t.fontWeight.semibold, borderBottom: `1px solid ${d.border}` }}
                  >
                    {row.name}
                  </td>
                </tr>
              ) : (
                <tr key={`${row.variableId}-${row.element ?? ''}`}>
                  <td style={{ padding: '5px 10px', borderBottom: `1px solid ${d.border}`, color: d.text, whiteSpace: 'nowrap', position: 'sticky', left: 0, background: d.surface }}>
                    {row.label}
                    {row.units ? <span style={{ color: d.textMuted }}> ({row.units})</span> : null}
                    <span
                      title={RULE_TITLES[row.rule]}
                      style={{ marginLeft: '6px', padding: '0 4px', borderRadius: t.radius.sm, border: `1px solid ${d.border}`, color: d.textMuted, fontSize: '9px', textTransform: 'uppercase', letterSpacing: '0.03em' }}
                    >{RULE_TAGS[row.rule]}</span>
                  </td>
                  {row.cells.map((value, i) => (
                    <td key={i} style={cellStyle}>{formatCell(value, row.units)}</td>
                  ))}
                </tr>
              )))}
            </tbody>
          </table>
        </div>
      )}

      {scoped.warnings.length > 0 && (
        <ul style={{ margin: `${t.space.sm} 0 0`, paddingLeft: '18px', fontSize: '10px', color: d.warning }}>
          {scoped.warnings.map((warning, i) => <li key={i}>{warning}</li>)}
        </ul>
      )}
      <p style={{ marginTop: t.space.sm, fontSize: '10px', color: d.textMuted }}>
        * a period the run only partly covers. Each line says how it is aggregated: a rate is summed over the period, a level is read at period end, a per-unit figure is averaged.
      </p>
    </div>
  );
}
