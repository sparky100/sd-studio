import { useLayoutEffect, useRef, useState } from 'react';
import { formatTooltipValue } from './formatValue.js';

// The results charts' hover tooltip, kept small so it obscures as little of
// the plot as possible (user report: on a scenario-comparison tile titled
// "Waiting time (year)", every row read "Waiting time (<long scenario
// name>) : 0.39 year", and the box covered most of the lines):
//
// - the unit is said once, in the header beside the date, when every row
//   shares it, instead of after every value;
// - a series can give a shorter `tooltipLabel` than its legend label (the
//   per-variable tiles pass just the run name, since the tile's title
//   already names the variable), and long names are cut with an ellipsis,
//   the full name kept in a hover title;
// - rows are sorted highest first, so they read in the same order as the
//   lines they describe;
// - the box sits in whichever half of the plot the lines at the cursor are
//   not in (see ResultsChart's Tooltip `position`), rather than on the
//   cursor itself.

export const TOOLTIP_NAME_MAX = 28;

export function truncateLabel(text, max = TOOLTIP_NAME_MAX) {
  const s = String(text ?? '');
  return s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s;
}

// Pure: Recharts' tooltip payload -> { unit, rows }. `unit` is the shared
// unit to show in the header (null when rows differ, or none has one);
// each row is { key, name, fullName, color, value, text }.
export function buildTooltipRows(payload, { unitByKey = {}, tooltipLabelByKey = {}, keyOf = k => k } = {}) {
  const items = (payload || []).filter(p => p && p.value != null && !(typeof p.value === 'number' && !Number.isFinite(p.value)));
  const units = items.map(p => unitByKey[keyOf(p.dataKey)] || '');
  const shared = units.length > 0 && units.every(u => u === units[0]) && units[0] ? units[0] : null;

  const rows = items.map((p, i) => {
    const key = typeof p.dataKey === 'string' ? p.dataKey : `${p.name}-${i}`;
    const fullName = tooltipLabelByKey[p.dataKey] ?? p.name ?? '';
    let text = String(formatTooltipValue(p.value, units[i]));
    // The header already carries a shared plain unit ("year", "GW"): drop
    // it from each value. Currency and percent formats ("£1.2B", "45.0%")
    // keep their symbol — it is part of reading the number.
    if (shared && text.endsWith(` ${shared}`)) text = text.slice(0, -(shared.length + 1));
    return {
      key, fullName, name: truncateLabel(fullName), color: p.color ?? p.stroke,
      value: Array.isArray(p.value) ? p.value[1] : p.value, text,
    };
  });
  rows.sort((a, b) => (typeof b.value === 'number' ? b.value : -Infinity) - (typeof a.value === 'number' ? a.value : -Infinity));
  return { unit: shared, rows };
}

// Where the lines at the cursor sit, as a 0 (bottom) – 1 (top) fraction of
// the y domain — the mean of the plotted values. Null when unknown.
export function dataHeightFraction(rows, domain) {
  if (!domain || !Number.isFinite(domain[0]) || !Number.isFinite(domain[1]) || domain[1] === domain[0]) return null;
  const vals = rows.map(r => r.value).filter(v => typeof v === 'number' && Number.isFinite(v));
  if (vals.length === 0) return null;
  const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
  return (mean - domain[0]) / (domain[1] - domain[0]);
}

export default function ChartTooltip({
  active, payload, label, viewBox,
  labelFormatter, unitByKey, tooltipLabelByKey, keyOf, yDomain, colors,
}) {
  const boxRef = useRef(null);
  const [boxHeight, setBoxHeight] = useState(0);
  const { unit, rows } = buildTooltipRows(active ? payload : [], { unitByKey, tooltipLabelByKey, keyOf });

  useLayoutEffect(() => {
    const h = boxRef.current?.offsetHeight ?? 0;
    if (h !== boxHeight) setBoxHeight(h);
  });

  if (!active || rows.length === 0) return null;

  // Recharts pins the box's top to the plot's top edge (ResultsChart's
  // `position`). When the lines at the cursor are in the top half, push the
  // box down to the bottom of the plot instead, so it sits clear of them.
  const frac = dataHeightFraction(rows, yDomain);
  const plotHeight = viewBox?.height ?? 0;
  const pushDown = frac != null && frac > 0.5 && boxHeight > 0 && plotHeight > boxHeight
    ? plotHeight - boxHeight
    : 0;

  const header = [labelFormatter ? labelFormatter(label) : label, unit].filter(v => v !== undefined && v !== null && v !== '').join(' · ');

  return (
    <div
      ref={boxRef}
      data-testid="chart-tooltip"
      style={{
        marginTop: pushDown, fontSize: '11px', lineHeight: 1.35, padding: '4px 7px',
        background: colors.background, border: `1px solid ${colors.border}`, color: colors.text,
        borderRadius: 4, maxWidth: 240, pointerEvents: 'none', opacity: 0.96,
      }}
    >
      {header && <div style={{ color: colors.muted, marginBottom: 2 }}>{header}</div>}
      {rows.map(r => (
        <div key={r.key} title={r.fullName !== r.name ? r.fullName : undefined} style={{ display: 'flex', alignItems: 'center', gap: 5, whiteSpace: 'nowrap' }}>
          <span style={{ width: 7, height: 7, borderRadius: '50%', background: r.color, flexShrink: 0 }} />
          <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis' }}>{r.name}</span>
          <span style={{ fontVariantNumeric: 'tabular-nums', fontWeight: 600, marginLeft: 6 }}>{r.text}</span>
        </div>
      ))}
    </div>
  );
}
