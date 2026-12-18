// One-at-a-time ("tornado") sensitivity: move each parameter by the same
// percentage, down and up, with every other parameter at its own value, and
// rank the parameters by how far the output's final value moves. Pure.

import { applyOverrides } from '../../engine/applyOverrides.js';

// Two runs per parameter plus the base run; the cap keeps a model with
// hundreds of constants from queueing hundreds of runs.
export const MAX_TORNADO_PARAMS = 30;
export const DEFAULT_TORNADO_PCT = 10;

// A parameter at zero cannot be moved by a percentage, so it is left out.
// `used` is capped; `skipped` says how many usable ones the cap left out and
// `zero` how many were left out for being zero.
export function tornadoParameters(overridables) {
  const usable = (overridables || []).filter(v => Number.isFinite(v.value) && v.value !== 0);
  return {
    used: usable.slice(0, MAX_TORNADO_PARAMS),
    skipped: Math.max(0, usable.length - MAX_TORNADO_PARAMS),
    zero: (overridables || []).length - usable.length,
  };
}

// runs[0] is the base model; then, per parameter, the low run and the high run.
export function buildTornadoRuns(params, model, config, pct) {
  const f = pct / 100;
  const runs = [{ label: 'Base', modelJson: applyOverrides(model, {}).model, config }];
  for (const p of params) {
    for (const [tag, factor] of [['−', 1 - f], ['+', 1 + f]]) {
      runs.push({
        label: `${p.name} ${tag}${pct}%`,
        modelJson: applyOverrides(model, { [p.id]: p.value * factor }).model,
        config,
      });
    }
  }
  return runs;
}

function finalOf(run, outputId, element) {
  if (!run?.result) return null;
  const raw = run.result.timeSeries?.[outputId] || [];
  const vals = element ? raw.map(v => v?.[element]).filter(v => typeof v === 'number') : raw;
  const v = vals.at(-1);
  return Number.isFinite(v) ? v : null;
}

// Rows ranked by the larger of the two moves; a parameter with a failed run
// goes last, marked. `base` is null when the base run failed.
export function tornadoRows(results, params, outputId, element = null) {
  const base = finalOf(results?.[0], outputId, element);
  const rows = params.map((p, i) => {
    const low = finalOf(results?.[1 + 2 * i], outputId, element);
    const high = finalOf(results?.[2 + 2 * i], outputId, element);
    const ok = base !== null && low !== null && high !== null;
    return {
      id: p.id, name: p.name, value: p.value, low, high, ok,
      lowDelta: ok ? low - base : null,
      highDelta: ok ? high - base : null,
      swing: ok ? Math.max(Math.abs(low - base), Math.abs(high - base)) : null,
    };
  });
  rows.sort((a, b) => (a.ok === b.ok ? (b.swing ?? 0) - (a.swing ?? 0) : a.ok ? -1 : 1));
  return { base, rows };
}
