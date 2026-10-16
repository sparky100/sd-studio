import { useMemo, useState } from 'react';
import { computeLoopDominance } from '../../engine/loopDominance.js';
import ResultsChart from '../shared/charts/ResultsChart.jsx';
import t from '../shared/tokens.js';
import { useTheme } from '../shared/ThemeContext.jsx';

// 4G (FN-11, LTM): which feedback loop is actually driving behaviour, and
// when. Pure post-run analysis (loopDominance.js) — this component is just
// the chart/strip/list rendering on top of it. See ADR-036 for the method.

function loopColor(loop, d) { return loop.type === 'R' ? d.polarityPositive : d.polarityNegative; }

// Contiguous runs of the same dominant loop, as [{ loopId, startIdx, endIdx }]
// (endIdx exclusive) — the dominance strip's segments. A run of `null`
// (every loop unscored, or zero loops) is its own segment too, rendered as
// a neutral gap rather than silently merged into a neighbour.
export function buildDominanceSegments(intervals) {
  if (!intervals || intervals.length === 0) return [];
  const segments = [];
  let start = 0;
  let current = intervals[0].dominantLoopId;
  for (let i = 1; i <= intervals.length; i++) {
    const id = i < intervals.length ? intervals[i].dominantLoopId : Symbol('end');
    if (id !== current) {
      segments.push({ loopId: current, startIdx: start, endIdx: i });
      start = i;
      current = id;
    }
  }
  return segments;
}

// Subscripted models are out of scope for now (ADR-036) — instead of a bare
// "not supported", say why and what a modeller can do today with the tools
// that DO handle subscripts (user request: "add more of an explanation —
// about what a user could do just now").
const SUBSCRIPTED_WORKAROUNDS = [
  ['See your loops', 'In Design, open the Model tab and look at Loops. Or choose View → Loop labels to mark each loop on the diagram.'],
  ['Find out what changed a variable', 'In Run → Per variable, click the magnifier on any chart. It shows what pushed that variable up or down, and works for each subscript element (each region) separately.'],
  ['See how much a loop matters', 'In Sensitivity, change a number that sits on the loop (for example how fast something reacts) and see how much the results move.'],
  ['Turn a loop off and compare', 'Save a scenario where the loop is cut (for example set its effect to 0), then compare it with your normal run. Whatever changes is down to that loop.'],
  ['Get the full chart', 'Make a copy of the model without subscripts (one combined total instead of a value per region). Dominance works on that copy.'],
];

function SubscriptedHelp({ d }) {
  return (
    <div data-testid="dominance-subscripted-help" style={{ fontSize: t.fontSize.sm, color: d.text, background: d.surfaceAlt, border: `1px solid ${d.border}`, borderRadius: t.radius.md, padding: t.space.md }}>
      <p style={{ margin: '0 0 6px', fontWeight: t.fontWeight.semibold }}>This doesn’t work yet for models with subscripts</p>
      <p style={{ margin: '0 0 10px', color: d.textMuted }}>
        Some of your variables are subscripted: they have a separate value for each region (or for each item in another subscript range). Working out which loop is in charge gets much harder when those values are added up or averaged together (SUM, MEAN and similar), and we would rather show nothing than a wrong answer. We’re working on it.
      </p>
      <p style={{ margin: '0 0 4px', fontWeight: t.fontWeight.medium }}>What you can do for now</p>
      <ul style={{ margin: 0, paddingLeft: '18px', color: d.textMuted, display: 'flex', flexDirection: 'column', gap: '4px' }}>
        {SUBSCRIPTED_WORKAROUNDS.map(([title, body]) => (
          <li key={title}><span style={{ color: d.text, fontWeight: t.fontWeight.medium }}>{title}.</span> {body}</li>
        ))}
      </ul>
    </div>
  );
}

export default function LoopDominancePanel({ model, result }) {
  const { C: d } = useTheme();
  const [hiddenKeys, setHiddenKeys] = useState(new Set());

  const dom = useMemo(() => (result ? computeLoopDominance(model, result) : null), [model, result]);

  function toggleKey(key) {
    setHiddenKeys(prev => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key); else next.add(key);
      return next;
    });
  }

  const chartData = useMemo(() => {
    if (!dom || dom.intervals.length === 0) return [];
    return dom.intervals.map(iv => {
      const row = { time: iv.time };
      for (const s of iv.shares) row[s.loopId] = s.share;
      return row;
    });
  }, [dom]);

  const segments = useMemo(() => (dom ? buildDominanceSegments(dom.intervals) : []), [dom]);
  const loopById = useMemo(() => Object.fromEntries((dom?.loops || []).map(l => [l.id, l])), [dom]);
  const totalIntervals = dom?.intervals.length || 0;
  const lastInterval = dom?.intervals.at(-1) || null;

  return (
    <div style={{ padding: t.space.lg, display: 'flex', justifyContent: 'center' }}>
      <div style={{ width: '100%', maxWidth: '900px' }}>
        <h3 style={{ margin: '0 0 4px', fontSize: t.fontSize.lg, color: d.text }}>Loop Dominance</h3>
        <p style={{ fontSize: t.fontSize.xs, color: d.textMuted, marginTop: 0, marginBottom: t.space.md }}>
          Which feedback loop is driving behaviour, and when — reconstructed from the last run's recorded values.
        </p>

        {!result && (
          <p style={{ fontSize: t.fontSize.sm, color: d.textMuted }}>Run the model first to see which loops are dominant.</p>
        )}

        {result && dom?.unsupported === 'subscripted' && <SubscriptedHelp d={d} />}

        {result && dom?.unsupported == null && dom.loops.length === 0 && (
          <p style={{ fontSize: t.fontSize.sm, color: d.textMuted }}>No feedback loops detected in this model.</p>
        )}

        {result && dom?.unsupported == null && dom.loops.length > 0 && (
          <div>
            <ResultsChart
              mode="overlay"
              data={chartData}
              series={dom.loops.map(l => ({ key: l.id, label: `${l.id} · ${l.type === 'R' ? 'Reinforcing' : 'Balancing'}`, color: loopColor(l, d) }))}
              hiddenKeys={hiddenKeys}
              onToggleKey={toggleKey}
              xLabel="Time"
              yDomain={[0, 1]}
              exportFilename="loop_dominance.png"
            />

            {/* Dominance strip — which loop leads, when, at a glance. Each
                segment's width is proportional to how many recorded
                intervals it spans; a null segment (nothing scorable that
                stretch — e.g. every loop routes through an unreconstructable
                link, see ADR-036) renders as a neutral gap, not hidden. */}
            <div style={{ marginTop: t.space.lg }}>
              <span style={{ fontSize: t.fontSize.xs, fontWeight: t.fontWeight.medium, color: d.textMuted }}>Dominance over time</span>
              <div style={{ display: 'flex', height: '20px', borderRadius: t.radius.sm, overflow: 'hidden', border: `1px solid ${d.border}`, marginTop: '4px' }}>
                {segments.map((seg, i) => {
                  const loop = seg.loopId ? loopById[seg.loopId] : null;
                  const widthPct = totalIntervals > 0 ? ((seg.endIdx - seg.startIdx) / totalIntervals) * 100 : 0;
                  const startTime = dom.intervals[seg.startIdx]?.time;
                  const endTime = dom.intervals[Math.min(seg.endIdx, dom.intervals.length) - 1]?.time;
                  return (
                    <div
                      key={i}
                      title={loop ? `${loop.id} dominant, t=${startTime}–${endTime}` : `No dominant loop (unscored), t=${startTime}–${endTime}`}
                      style={{ width: `${widthPct}%`, background: loop ? loopColor(loop, d) : d.surfaceAlt, flexShrink: 0 }}
                    />
                  );
                })}
              </div>
            </div>

            {/* Per-loop current share, from the last recorded interval. */}
            <div style={{ marginTop: t.space.lg, display: 'flex', flexDirection: 'column', gap: t.space.xs }}>
              <span style={{ fontSize: t.fontSize.xs, fontWeight: t.fontWeight.medium, color: d.textMuted }}>Current share (last interval)</span>
              {dom.loops.map(l => {
                const share = lastInterval?.shares.find(s => s.loopId === l.id)?.share ?? null;
                return (
                  <div key={l.id} style={{ display: 'flex', alignItems: 'center', gap: t.space.sm, fontSize: t.fontSize.xs }}>
                    <span style={{ display: 'inline-block', width: '10px', height: '10px', borderRadius: '2px', background: loopColor(l, d), flexShrink: 0 }} />
                    <span style={{ width: '100px', color: d.text, flexShrink: 0 }}>{`${l.id} (${l.type === 'R' ? 'Reinforcing' : 'Balancing'})`}</span>
                    <span style={{ color: d.textMuted }}>{share == null ? 'not computable' : `${Math.round(share * 100)}%`}</span>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
