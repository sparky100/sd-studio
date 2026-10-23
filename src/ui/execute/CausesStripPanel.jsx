import { useState, useMemo } from 'react';
import { findDrivers, findUses } from '../../engine/causalTracing.js';
import { expandSeries, buildChartData, mergeComparisonData, lineStyle, comparisonLineStyle, comparisonRunBadge } from './resultsSeries.js';
import { getSubscripts, elementsOfSubscripts } from '../../engine/subscriptUtils.js';
import { isCalendarModeEnabled } from '../../engine/calendarTime.js';
import { xAxisLabel } from '../shared/charts/dateAxis.js';
import ResultsChart from '../shared/charts/ResultsChart.jsx';
import { stableSeriesColor, runColor } from '../shared/charts/seriesColor.js';
import t from '../shared/tokens.js';
import { useTheme } from '../shared/ThemeContext.jsx';
import { IconCircleX } from '../shared/Icon.jsx';

const SYNC_ID = 'causes-strip';

function findVar(model, id) {
  return (
    [...(model.stocks || []), ...(model.flows || []), ...(model.auxiliaries || []), ...(model.constants || [])].find(v => v.id === id)
    || (model.tableFunctions || []).find(v => v.id === id)
    || null
  );
}

// 4C (FN-14): the "causes strip" — a target variable's chart on top, one
// aligned small-multiple tile per immediate driver (or use, toggleable)
// below, hover-synced via a shared syncId, each tile clickable to re-root
// the whole strip on that driver (Vensim's causes-tree walk). All ingredients
// engine-free: findDrivers/findUses (causalTracing.js) resolve one hop,
// expandSeries/buildChartData (resultsSeries.js) turn a result into
// chart-ready rows exactly like every other results surface.
//
// `comparisonRuns` (optional, [{id,label,series,chartData}]) rides straight
// through to every tile via 4A's mergeComparisonData/comparisonLineStyle —
// tracing WHY two runs diverge is the actual analyst use case, not just
// what drives a single run's value.
//
// Keyed by the caller on `rootId` (a NEW trace session should remount, not
// carry over a stale drill path) — this component owns its own breadcrumb
// state from that point on.
export default function CausesStripPanel({ model, result, rootId, onClose, comparisonRuns = [], dateMode }) {
  const { C: d, resolvedThemeId } = useTheme();
  const chartPalette = resolvedThemeId === 'light' ? t.chartColorsLight : t.chartColors;
  const [direction, setDirection] = useState('drivers'); // 'drivers' | 'uses'
  const [path, setPath] = useState(() => [rootId]);
  const [element, setElement] = useState(null); // selected composite element for a subscripted current variable, or null = show all elements

  const currentId = path[path.length - 1];
  const currentVar = findVar(model, currentId);
  const relations = direction === 'drivers' ? findDrivers(model, currentId) : findUses(model, currentId);

  const resolvedDateMode = dateMode !== undefined ? dateMode : isCalendarModeEnabled(model.experimentDefaults);
  const xLabel = xAxisLabel(model.experimentDefaults, resolvedDateMode);

  const seriesList = useMemo(() => expandSeries(result, model), [result, model]);
  const chartData = useMemo(() => buildChartData(result, seriesList, model.experimentDefaults), [result, seriesList, model.experimentDefaults]);
  const mergedData = useMemo(() => mergeComparisonData(chartData, comparisonRuns), [chartData, comparisonRuns]);

  const currentSubs = currentVar ? getSubscripts(currentVar) : [];
  const currentElements = currentSubs.length > 0
    ? elementsOfSubscripts(currentSubs, Object.fromEntries((model.subscriptRanges || []).map(r => [r.id, r])))
    : [null];
  const shownElements = currentSubs.length === 0 ? [null] : (element && currentElements.includes(element) ? [element] : currentElements);

  function seriesKeyFor(id, el) {
    return el !== null ? `${id}::${el}` : id;
  }

  // Per-tile PNG export (same "everywhere a chart is shown" pass as
  // ResultsPerVariableGrid.jsx/ModelFitPanel.jsx) — same sanitize-to-
  // filename convention ResultsTable.jsx's CSV download already uses.
  const modelSafeName = (model.name || 'model').replace(/[^a-z0-9]+/gi, '_').toLowerCase();

  // `onTileClick`, when given, makes each returned tile (one per shown
  // element) independently clickable — a subscripted driver's per-element
  // tiles must each re-root the strip on their own, not share one click
  // target wrapping the whole set (which would also break the CSS grid,
  // since a driver with N elements needs N grid cells, not one).
  function renderTile(id, name, keyPrefix, onTileClick) {
    return shownElements.map(el => {
      const key = seriesKeyFor(id, el);
      const point = row => {
        const p = { time: row.time, date: row.date, [key]: row[key] };
        for (const run of comparisonRuns) p[`cmp_${run.id}_${key}`] = row[`cmp_${run.id}_${key}`];
        return p;
      };
      const compLines = comparisonRuns.map((run, i) => {
        const style = comparisonLineStyle(i);
        return {
          key: `cmp_${run.id}_${key}`, label: `${name}${el ? `[${el}]` : ''} (${run.label})`, unit: undefined,
          color: runColor(i, chartPalette),
          strokeWidth: 1.75, strokeDasharray: style.strokeDasharray,
          endLabel: comparisonRunBadge(i),
        };
      });
      const tileLabel = `${name}${el ? `[${el}]` : ''}`;
      return (
        <div
          key={`${keyPrefix}-${key}`}
          role={onTileClick ? 'button' : undefined}
          tabIndex={onTileClick ? 0 : undefined}
          onClick={onTileClick}
          onKeyDown={onTileClick ? (e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onTileClick(); } }) : undefined}
          title={onTileClick ? `Trace ${tileLabel}` : undefined}
          style={{ background: d.surfaceAlt, border: `1px solid ${d.border}`, borderRadius: t.radius.md, padding: t.space.sm, cursor: onTileClick ? 'pointer' : 'default' }}
        >
          <div style={{ fontSize: t.fontSize.xs, fontWeight: t.fontWeight.semibold, color: d.text, marginBottom: t.space.xs }}>{tileLabel}</div>
          <ResultsChart
            mode="small-multiple"
            data={mergedData.map(point)}
            series={[{ key, label: name, color: comparisonRuns.length > 0 ? runColor(-1, chartPalette) : stableSeriesColor(key, seriesList, chartPalette), ...lineStyle(id, model) }, ...compLines]}
            syncId={SYNC_ID}
            showLegend={false}
            xLabel={xLabel}
            dateMode={resolvedDateMode}
            timeUnit={model?.experimentDefaults?.timeUnit}
            height={110}
            exportFilename={`${modelSafeName}_${tileLabel.replace(/[^a-z0-9]+/gi, '_').toLowerCase()}.png`}
          />
        </div>
      );
    });
  }

  function reroot(id) {
    setPath(p => [...p, id]);
    // Subscript-shape carry-over: if the new node shares the current
    // variable's exact subscript dimensions and the currently-selected
    // element is still valid there, keep drilling on the same element;
    // otherwise fall back to showing every element (never silently pick a
    // WRONG element just because one happens to exist).
    const nextVar = findVar(model, id);
    const nextSubs = nextVar ? getSubscripts(nextVar) : [];
    const sameShape = nextSubs.length === currentSubs.length && nextSubs.every((s, i) => s === currentSubs[i]);
    if (!sameShape || !element) setElement(null);
  }

  if (!currentVar) {
    return (
      <div style={{ padding: t.space.md, color: d.textMuted, fontSize: t.fontSize.sm }}>
        {`'${currentId}' no longer exists in this model.`}
        {onClose && <button onClick={onClose} style={{ marginLeft: t.space.sm }}>Close</button>}
      </div>
    );
  }

  return (
    <div style={{ background: d.surface, border: `1px solid ${d.border}`, borderRadius: t.radius.md, boxShadow: t.shadow.lg, padding: t.space.md, maxWidth: '100%', overflow: 'hidden' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: t.space.sm, gap: t.space.sm, flexWrap: 'wrap' }}>
        {/* Breadcrumb of the drill path — each crumb re-roots back to that point. */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '4px', flexWrap: 'wrap', fontSize: t.fontSize.xs }}>
          {path.map((id, i) => {
            const v = findVar(model, id);
            return (
              <span key={`${id}-${i}`} style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                {i > 0 && <span style={{ color: d.textMuted }}>→</span>}
                <button
                  onClick={() => { setPath(p => p.slice(0, i + 1)); }}
                  disabled={i === path.length - 1}
                  style={{
                    padding: '2px 6px', border: 'none', background: i === path.length - 1 ? d.accent + '18' : 'none',
                    color: i === path.length - 1 ? d.accent : d.textMuted, fontWeight: i === path.length - 1 ? t.fontWeight.semibold : t.fontWeight.normal,
                    borderRadius: t.radius.sm, cursor: i === path.length - 1 ? 'default' : 'pointer',
                  }}
                >{v?.name || id}</button>
              </span>
            );
          })}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: t.space.xs }}>
          <div style={{ display: 'flex', gap: '2px' }}>
            {['drivers', 'uses'].map(dir => (
              <button
                key={dir}
                onClick={() => setDirection(dir)}
                aria-pressed={direction === dir}
                style={{
                  padding: '4px 10px', border: `1px solid ${d.border}`, borderRadius: t.radius.sm,
                  background: direction === dir ? d.accent : 'none', color: direction === dir ? d.accentText : d.textMuted,
                  cursor: 'pointer', fontSize: t.fontSize.xs, textTransform: 'capitalize',
                }}
              >{dir === 'drivers' ? 'Causes' : 'Uses'}</button>
            ))}
          </div>
          {currentSubs.length > 0 && (
            <select value={element ?? ''} onChange={e => setElement(e.target.value || null)} style={{ padding: '4px 6px', fontSize: t.fontSize.xs, background: d.inputBg, border: `1px solid ${d.inputBorder}`, borderRadius: t.radius.sm, color: d.text }}>
              <option value="">All elements</option>
              {currentElements.map(el => <option key={el} value={el}>{el}</option>)}
            </select>
          )}
          {onClose && (
            <button onClick={onClose} aria-label="Close causes strip" style={{ background: 'none', border: 'none', color: d.textMuted, cursor: 'pointer', display: 'flex' }}>
              <IconCircleX size={16} />
            </button>
          )}
        </div>
      </div>

      {/* Every tile below is a small-multiple chart with its own legend
          off (showLegend={false} — repeating "This run" + every comparison
          label on each of a dozen tiles is noise, same reasoning as
          ResultsPerVariableGrid's identical key). Without this, a
          comparison line's dashing/fade/end-of-line "R1"/"R2" tag means
          nothing to anyone who hasn't read the code. */}
      {comparisonRuns.length > 0 && (
        <div style={{ display: 'flex', alignItems: 'center', gap: t.space.md, flexWrap: 'wrap', fontSize: t.fontSize.xs, color: d.textMuted, marginBottom: t.space.sm }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
            <svg width="20" height="2" aria-hidden="true"><line x1="0" y1="1" x2="20" y2="1" stroke={runColor(-1, chartPalette)} strokeWidth="2" /></svg>
            This run
          </span>
          {comparisonRuns.map((run, runIdx) => {
            const style = comparisonLineStyle(runIdx);
            const badge = comparisonRunBadge(runIdx);
            return (
              <span key={run.id} style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                <svg width="20" height="2" aria-hidden="true">
                  <line x1="0" y1="1" x2="20" y2="1" stroke={runColor(runIdx, chartPalette)} strokeWidth="2" strokeDasharray={style.strokeDasharray} />
                </svg>
                <span style={{ fontWeight: t.fontWeight.bold, color: d.text }}>{badge}</span>
                <span>{run.label}</span>
              </span>
            );
          })}
        </div>
      )}

      {/* Target variable's own chart(s) on top. */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: t.space.sm, marginBottom: t.space.md }}>
        {renderTile(currentVar.id, currentVar.name, 'root', null)}
      </div>

      {/* Immediate drivers/uses — click a tile to re-root. */}
      <div style={{ fontSize: t.fontSize.xs, fontWeight: t.fontWeight.semibold, color: d.textMuted, marginBottom: t.space.xs, textTransform: 'uppercase', letterSpacing: '0.06em' }}>
        {direction === 'drivers' ? 'Immediate causes' : 'Immediate uses'}
      </div>
      {relations.length === 0 ? (
        <p style={{ fontSize: t.fontSize.xs, color: d.textMuted }}>
          {direction === 'drivers' ? 'Nothing in the model determines this value.' : 'Nothing in the model reads this value.'}
        </p>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: t.space.sm }}>
          {relations.map(rel => (
            rel.kind === 'time' ? (
              <div key="TIME" style={{ background: d.surfaceAlt, border: `1px dashed ${d.border}`, borderRadius: t.radius.md, padding: t.space.md, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: t.fontSize.xs, color: d.textMuted }}>
                Simulation time (TIME) — not drillable
              </div>
            ) : (
              renderTile(rel.id, rel.name, 'related', () => reroot(rel.id))
            )
          ))}
        </div>
      )}
    </div>
  );
}
