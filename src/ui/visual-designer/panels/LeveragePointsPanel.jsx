import { useState } from 'react';
import { classifyModelLevers } from '../../../engine/leveragePoints.js';
import t from '../../shared/tokens.js';
import { useTheme } from '../../shared/ThemeContext.jsx';

const TIER_ROWS = [
  { key: 'numbers', label: 'Numbers & parameters', weight: 'Weakest', count: r => r.tiers.numbers.count, detail: r => r.tiers.numbers.count === 0 ? null : r.tiers.numbers.examples.join(', ') },
  { key: 'delays', label: 'Delays', weight: '', count: r => r.tiers.delays.count, detail: r => r.tiers.delays.total === 0 ? null : `${r.tiers.delays.count} of ${r.tiers.delays.total} causal links` },
  { key: 'loopStrength', label: 'Feedback loop strength', weight: '', count: r => r.tiers.loopStrength.reinforcingCount + r.tiers.loopStrength.balancingCount, detail: r => `${r.tiers.loopStrength.reinforcingCount} reinforcing, ${r.tiers.loopStrength.balancingCount} balancing${r.tiers.loopStrength.unbackedHighCentralityCount > 0 ? ` — ${r.tiers.loopStrength.unbackedHighCentralityCount} high-centrality link(s) unbacked` : ''}` },
  { key: 'informationFlows', label: 'Information flows', weight: '', count: r => r.tiers.informationFlows.total, detail: r => r.tiers.informationFlows.total === 0 ? null : `${r.tiers.informationFlows.evidencedCount} evidenced, ${r.tiers.informationFlows.assumedCount} assumed, ${r.tiers.informationFlows.unbackedCount} unbacked` },
  { key: 'goals', label: 'Goals', weight: 'Strongest', count: r => r.tiers.goals.count, detail: r => r.tiers.goals.count === 0 ? null : r.tiers.goals.examples.join(', ') },
];

// Leverage-point audit — hidden in read-only mode. Loosely after Donella
// Meadows' "Places to Intervene in a System": weak (numbers) to strong
// (goals) tiers this model actually shows evidence of, plus a couple of
// concrete nudges when the model leans entirely on the weakest tier.
// Advisory only, same posture as EvidenceCoveragePanel — nothing here
// blocks anything. See ADR-018.
export function hasLeverageData(model) {
  const result = classifyModelLevers(model);
  return TIER_ROWS.some(row => row.count(result) > 0);
}

// `badge` (optional, added for the Model tab's Leverage points section)
// renders a small pill next to this panel's OWN "Leverage points" title —
// this component draws its own header (title + explanation + collapse
// toggle), unlike ModelHealthPanel/EvidenceCoveragePanel (which get their
// section title from whatever wraps them), so a badge lives here rather
// than in a second, duplicate outer title. `onNavigateToRun` (optional)
// adds a real "add a goal" action next to the Goals tier row when there
// are no goals yet — the engine's own advisory nudge text already
// suggests this ("Add one from the Run tab"), but had nothing to actually
// click.
//
// Used to also support a standalone floating-pill mode (`embedded=false`,
// AnalysisPanel's own usage, with its own trigger button and open state) —
// removed once AnalysisPanel was retired (Step 1, design-panel-
// consolidation sprint) left it with no callers, same cleanup
// EvidenceCoveragePanel.jsx's own standalone pill mode already got. This
// is always the Model tab's bare-content rendering now: no box/shadow/
// height-cap of its own, since the containing panel already provides
// padding and its own outer scroll container.
export default function LeveragePointsPanel({ model, badge, onNavigateToRun }) {
  const { C: d } = useTheme();
  const [bodyCollapsed, setBodyCollapsed] = useState(false);

  const result = classifyModelLevers(model);
  const hasAnyData = TIER_ROWS.some(row => row.count(result) > 0);
  if (!hasAnyData) return null;

  // Every rendering shows the header, so a user who taps "Leverage" is never
  // dropped straight into unexplained tier rows ("what is this?!"). The
  // collapse toggle shrinks the audit body while keeping the header as a
  // label — on phones the expanded stack otherwise buries the canvas.
  const header = (
    <div style={{ display: 'flex', alignItems: 'flex-start', gap: t.space.xs, marginBottom: t.space.xs }}>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: t.space.xs }}>
          <div style={{ fontSize: t.fontSize.xs, fontWeight: t.fontWeight.bold, color: d.text, letterSpacing: '0.08em', textTransform: 'uppercase' }}>
            Leverage points
          </div>
          {badge && (
            <span style={{ flexShrink: 0, padding: '1px 7px', borderRadius: t.radius.full, fontSize: t.fontSize.xs, fontWeight: t.fontWeight.bold, background: d[badge.tone === 'danger' ? 'danger' : badge.tone === 'warning' ? 'warning' : 'textMuted'] + '22', color: d[badge.tone === 'danger' ? 'danger' : badge.tone === 'warning' ? 'warning' : 'textMuted'] }}>{badge.text}</span>
          )}
        </div>
        <div style={{ fontSize: '10px', color: d.textMuted, lineHeight: 1.4, marginTop: '2px' }}>
          Where your model intervenes, from weakest (numbers) to strongest (goals) — see which levers you're pulling and which you're missing.
        </div>
      </div>
      <button
        onClick={() => setBodyCollapsed(c => !c)}
        title={bodyCollapsed ? 'Expand audit' : 'Collapse audit'}
        aria-label={bodyCollapsed ? 'Expand audit' : 'Collapse audit'}
        aria-expanded={!bodyCollapsed}
        style={{ background: 'none', border: 'none', cursor: 'pointer', color: d.textMuted, fontSize: '12px', minWidth: '28px', minHeight: '28px', padding: 0, lineHeight: 1, flexShrink: 0 }}
      >{bodyCollapsed ? '▸' : '▾'}</button>
    </div>
  );

  const body = (
    <>
      {result.nudges.map((nudge, i) => (
        <div key={i} style={{ fontSize: t.fontSize.xs, color: d.warning, lineHeight: 1.4, padding: '4px 6px', marginBottom: t.space.xs, background: d.warning + '14', borderRadius: t.radius.sm }}>
          {nudge}
        </div>
      ))}

      {TIER_ROWS.map(row => {
        const count = row.count(result);
        const detail = row.detail(result);
        return (
          <div key={row.key} style={{ padding: '4px 6px', marginBottom: '2px' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: t.space.xs }}>
              <span style={{ fontSize: t.fontSize.xs, color: d.text, fontWeight: t.fontWeight.medium }}>
                {row.label}
                {row.weight && <span style={{ marginLeft: '6px', fontSize: '9px', color: d.textMuted, letterSpacing: '0.04em', textTransform: 'uppercase' }}>{row.weight}</span>}
              </span>
              <span style={{ fontSize: t.fontSize.xs, color: d.textMuted, fontWeight: t.fontWeight.bold, flexShrink: 0 }}>{count}</span>
            </div>
            {detail && <div style={{ fontSize: '10px', color: d.textMuted, marginTop: '1px' }}>{detail}</div>}
          </div>
        );
      })}

      {onNavigateToRun && result.tiers.goals.count === 0 && (
        <button
          onClick={onNavigateToRun}
          style={{ marginTop: t.space.xs, width: '100%', padding: '6px 10px', background: 'none', border: `1px dashed ${d.border}`, borderRadius: t.radius.sm, color: d.accent, fontSize: t.fontSize.xs, fontWeight: t.fontWeight.medium, cursor: 'pointer' }}
        >+ Add a goal in the Run tab</button>
      )}
    </>
  );

  return (
    <div>
      {header}
      {!bodyCollapsed && body}
    </div>
  );
}
