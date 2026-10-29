// How long a run will take, and how far a running one has got — the
// wording for Run's progress line and Run → Settings' heavy-run note.
// Pure, so the arithmetic and the wording are testable without a browser.

import { getSubscripts } from '../../engine/subscriptUtils.js';

// A run doing at least this many equation evaluations is called heavy
// before it has ever been timed. The electricity supplier model is about
// 3.9 million and takes 20-25 s on a laptop; the reference models are all
// under 0.1 million.
export const HEAVY_RUN_EVALUATIONS = 2_000_000;
// Once a run has been timed, heavy means an expected wait this long.
export const HEAVY_RUN_MS = 10_000;

const number = n => Math.round(n).toLocaleString('en-GB');

// "under a second", "4 s", "1 min 20 s", "12 min".
export function formatDuration(ms) {
  if (!Number.isFinite(ms) || ms < 1000) return 'under a second';
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s} s`;
  const min = Math.floor(s / 60);
  const rest = s % 60;
  if (min >= 10 || rest === 0) return `${Math.round(s / 60)} min`;
  return `${min} min ${rest} s`;
}

// Integration steps one run takes, or null when the settings can't run.
export function stepsPerRun(ed = {}) {
  const start = Number(ed.startTime ?? 0);
  const stop = Number(ed.stopTime || 100);
  const dt = Number(ed.dt || 0.25);
  if (!Number.isFinite(start) || !Number.isFinite(stop) || !(dt > 0) || stop <= start) return null;
  const steps = Math.round((stop - start) / dt);
  return Number.isFinite(steps) ? steps : null;
}

// How many values the engine works out per evaluation: one per scalar
// stock, flow and auxiliary, one per element of an arrayed one.
export function valuesPerEvaluation(model = {}) {
  const rangeSize = {};
  for (const r of model.subscriptRanges || []) rangeSize[r.id] = (r.elements || []).length;
  let n = 0;
  for (const v of [...(model.stocks || []), ...(model.flows || []), ...(model.auxiliaries || [])]) {
    const subs = getSubscripts(v);
    n += subs.reduce((size, id) => size * (rangeSize[id] ?? 1), 1);
  }
  return n;
}

// Equation evaluations in one run: RK4 evaluates the model four times a step.
export function evaluationsPerRun(model, steps, integrationMethod) {
  if (steps == null) return null;
  return steps * ((integrationMethod || 'rk4') === 'rk4' ? 4 : 1) * valuesPerEvaluation(model);
}

/**
 * What Run → Settings says about the current settings' cost.
 *
 * lastRunMeta is a finished run's meta (stepsTotal, integrationMethod,
 * wallClockMs). When there is one, the estimate scales its measured time
 * by the work the new settings do, so it reflects this device. Without
 * one, only the work count can say whether a run is heavy.
 *
 * Returns { steps, evaluations, estimateMs, heavy, text } or null.
 */
export function runCostNote(model, ed = {}, lastRunMeta = null) {
  const steps = stepsPerRun(ed);
  if (steps == null) return null;
  const evaluations = evaluationsPerRun(model, steps, ed.integrationMethod);
  let estimateMs = null;
  const measured = lastRunMeta && lastRunMeta.wallClockMs > 0 && lastRunMeta.stepsTotal > 0
    ? evaluationsPerRun(model, lastRunMeta.stepsTotal, lastRunMeta.integrationMethod)
    : 0;
  if (measured > 0) estimateMs = lastRunMeta.wallClockMs * (evaluations / measured);
  const heavy = estimateMs != null ? estimateMs >= HEAVY_RUN_MS : evaluations >= HEAVY_RUN_EVALUATIONS;

  const parts = [`${number(steps)} steps per run`];
  if (estimateMs != null) parts.push(`${estimateMs < 1000 ? '' : 'about '}${formatDuration(estimateMs)} a run on this device`);
  let text = `${parts.join(', ')}.`;
  if (heavy) {
    text += estimateMs != null
      ? ' Each slider change re-runs it, and the DT check takes about seven runs.'
      : ` That is ${number(evaluations / 1e6)} million equation evaluations, so expect a long run. Each slider change re-runs it, and the DT check takes about seven runs.`;
  }
  return { steps, evaluations, estimateMs, heavy, text };
}

// Run's progress line: "Step 1,200 of 8,320 · about 18 s left". The time
// left appears once there is enough of the run to extrapolate from.
export function progressText(progress) {
  if (!progress || !(progress.total > 0)) return null;
  const { done, total, elapsedMs } = progress;
  const text = `Step ${number(done)} of ${number(total)}`;
  const fraction = done / total;
  if (fraction < 0.02 || !(elapsedMs >= 500)) return text;
  const leftMs = elapsedMs * (1 - fraction) / fraction;
  return `${text} · ${leftMs < 1000 ? 'almost done' : `about ${formatDuration(leftMs)} left`}`;
}

// The short warning beside Run & Save, for a heavy run that hasn't started.
export function heavyRunHint(note) {
  if (!note?.heavy) return null;
  return note.estimateMs != null ? `Long run: about ${formatDuration(note.estimateMs)}` : 'Long run: this may take a while';
}
