// Replay motion helpers for the Run tab's Diagram view: how fast and in
// which direction material moves along each pipe, and whether each stock is
// rising or falling, at the current scrub position.
//
// Pipe speed is relative to each flow's OWN peak over the run (|value| /
// max |value|), never to other flows: flows in a model routinely differ by
// orders of magnitude and units, so a shared scale would leave most pipes
// looking still. The sign carries direction — a negative flow runs its dots
// backwards along the pipe.

// Peak |value| per flow id over the whole run. Subscripted (per-element)
// flows and flows that are zero for the whole run are left out, so their
// pipes show no dots.
export function computeFlowPeaks(model, simulationResult) {
  const peaks = new Map();
  const series = simulationResult?.timeSeries;
  if (!series) return peaks;
  for (const f of model?.flows || []) {
    const s = series[f.id];
    if (!Array.isArray(s)) continue;
    let peak = 0;
    for (const v of s) if (typeof v === 'number' && Number.isFinite(v)) peak = Math.max(peak, Math.abs(v));
    if (peak > 0) peaks.set(f.id, peak);
  }
  return peaks;
}

// Normalised rate per flow id at `scrubIndex`, in [-1, 1], rounded to 2 dp
// so a pipe's edge object only changes when its speed visibly changes.
export function computeFlowRates(flowPeaks, simulationResult, scrubIndex) {
  const rates = new Map();
  const series = simulationResult?.timeSeries;
  if (!series || scrubIndex == null) return rates;
  for (const [id, peak] of flowPeaks) {
    const v = series[id]?.[scrubIndex];
    if (typeof v !== 'number' || !Number.isFinite(v)) continue;
    rates.set(id, Math.round((v / peak) * 100) / 100);
  }
  return rates;
}

// 'up' | 'down' | null per stock id: the direction of the last recorded
// step into `scrubIndex`. Changes smaller than 0.1% of the stock's own range
// over the run count as flat, so float noise doesn't flicker the arrow.
export function computeStockTrends(model, simulationResult, scrubIndex, globalRange) {
  const trends = {};
  const series = simulationResult?.timeSeries;
  if (!series || !scrubIndex) return trends;
  for (const s of model?.stocks || []) {
    const vals = series[s.id];
    const cur = vals?.[scrubIndex], prev = vals?.[scrubIndex - 1];
    if (typeof cur !== 'number' || typeof prev !== 'number') continue;
    const range = globalRange?.[s.id] ? globalRange[s.id].max - globalRange[s.id].min : 0;
    const eps = range > 0 ? range * 0.001 : Math.abs(cur) * 1e-9;
    if (cur - prev > eps) trends[s.id] = 'up';
    else if (prev - cur > eps) trends[s.id] = 'down';
  }
  return trends;
}

// Which flow a pipe edge carries: one end of every pipe (stock<->flow or
// cloud<->flow) is the flow itself. `resolve` maps a canvas node id to its
// variable id (ghost instances included).
export function flowIdOfPipe(edge, flowIds, resolve) {
  const s = resolve(edge.source);
  if (flowIds.has(s)) return s;
  const t = resolve(edge.target);
  if (flowIds.has(t)) return t;
  return null;
}

// Dot speed along a pipe in px/second for a normalised rate. A floor keeps
// small-but-real flows visibly moving; the square root spreads the low end,
// where most of a run usually sits, without letting peaks blur.
export const PIPE_DOT_MIN_RATE = 0.005;
export function pipeDotSpeed(rate) {
  if (typeof rate !== 'number' || Math.abs(rate) < PIPE_DOT_MIN_RATE) return 0;
  return Math.sign(rate) * (18 + 72 * Math.sqrt(Math.min(1, Math.abs(rate))));
}
