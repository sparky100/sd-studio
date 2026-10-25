import { useMemo, useState } from 'react';
import t from '../shared/tokens.js';
import { useTheme } from '../shared/ThemeContext.jsx';
import { buildStatement } from '../../engine/statementTable.js';
import { buildStatementCsv } from '../../reports/csvExport.js';
import { downloadText } from '../shared/downloadText.js';
import { IconDownload } from '../shared/Icon.jsx';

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

export default function StatementPanel({ model, result, showScope = true, exposedIds = null, allowDownload = true }) {
  const { C: d } = useTheme();
  const [period, setPeriod] = useState(null);
  const [hidden, setHidden] = useState(() => new Set());

  const statement = useMemo(
    () => buildStatement(model, result, { ...(period ? { period } : {}), ...(exposedIds ? { onlyVariableIds: exposedIds } : {}) }),
    [model, result, period, exposedIds],
  );

  const sectionIds = useMemo(
    () => statement.sections.map(s => s.id).filter(id => !hidden.has(id)),
    [statement.sections, hidden],
  );
  const scoped = useMemo(
    () => buildStatement(model, result, { period: statement.period, sectionIds, ...(exposedIds ? { onlyVariableIds: exposedIds } : {}) }),
    [model, result, statement.period, sectionIds, exposedIds],
  );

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
        {allowDownload && (
          <button
            type="button"
            onClick={handleDownload}
            style={{ marginLeft: 'auto', padding: '4px 10px', display: 'flex', alignItems: 'center', gap: '5px', border: `1px solid ${d.border}`, borderRadius: t.radius.md, background: 'none', cursor: 'pointer', fontSize: t.fontSize.xs, color: d.text }}
          ><IconDownload size={13} />Download CSV</button>
        )}
      </div>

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

      {scoped.columns.length === 0 || scoped.rows.length === 0 ? (
        <div style={{ padding: t.space.lg, border: `1px dashed ${d.border}`, borderRadius: t.radius.md, color: d.textMuted, fontSize: t.fontSize.sm }}>
          Nothing to show in this table. Put the lines you want in an output section (⚙ Settings → Output sections), or tick a section above.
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
