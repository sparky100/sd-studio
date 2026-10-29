// Bounded deterministic convergence study orchestration.
// Caller supplies the runner so this can be used by a worker, CLI or tests.
// run(dt) may be synchronous or asynchronous. Cancellation is checked between runs.
import { compareConvergenceRuns, evaluateConvergenceStudy } from './convergenceStudy.js';

export async function runConvergenceStudy({
  model,
  run,
  initialDt = model?.experimentDefaults?.dt,
  config = {},
  maxRuns = 6,
  maxTotalSteps = 2_000_000,
  minDt = 1e-9,
  signal,
  onProgress,
  onRunStart,
  comparisonOptions = {},
} = {}) {
  if (typeof run !== 'function') throw new TypeError('A run(dt) function is required.');
  const start = Number(config.startTime ?? model?.experimentDefaults?.startTime ?? 0);
  const stop = Number(config.stopTime ?? model?.experimentDefaults?.stopTime ?? 100);
  if (!Number.isFinite(start) || !Number.isFinite(stop) || stop <= start ||
      !Number.isFinite(initialDt) || initialDt <= 0)
    return { status: 'inconclusive', reason: 'invalid-configuration', runs: [] };
  if (!Number.isFinite(maxRuns) || !Number.isFinite(maxTotalSteps) || maxTotalSteps <= 0)
    return { status: 'inconclusive', reason: 'invalid-budget', runs: [] };
  const budget = Math.max(0, Math.min(10, Math.floor(maxRuns)));
  if (budget < 3) return { status: 'inconclusive', reason: 'need-three-runs', runs: [] };
  const completed = [];
  let totalSteps = 0;
  for (let i = 0; i < budget; i++) {
    if (signal?.aborted) return { status: 'cancelled', runs: completed };
    const dt = initialDt / (2 ** i);
    const steps = Math.ceil((stop - start) / dt);
    if (dt < minDt || !Number.isFinite(steps) || totalSteps + steps > maxTotalSteps) {
      return { ...evaluateConvergenceStudy(completed, comparisonOptions),
        status: 'inconclusive', reason: 'step-budget', runs: completed };
    }
    onRunStart?.({ current: i + 1, maximum: budget, dt, completed: completed.length });
    let result;
    try { result = await run(dt, { ...config, dt }); }
    catch (error) {
      return { status: 'inconclusive', reason: 'run-failed',
        error: String(error?.message || error), runs: completed };
    }
    if (signal?.aborted) return { status: 'cancelled', runs: completed, totalSteps };
    totalSteps += steps;
    completed.push({ dt, result });
    let comparison = null;
    if (completed.length >= 2) {
      const previous = completed.at(-2);
      const { compared, reason, worst, worstRelative, acceptable } = compareConvergenceRuns(previous.result, result, comparisonOptions);
      comparison = { coarseDt: previous.dt, fineDt: dt, compared, reason, worst, worstRelative, acceptable };
    }
    onProgress?.({ completed: completed.length, maximum: budget, dt, totalSteps, comparison });
    if (completed.length >= 3) {
      const report = evaluateConvergenceStudy(completed, comparisonOptions);
      if (report.status === 'converged')
        return { ...report, runs: completed, totalSteps };
    }
  }
  const report = evaluateConvergenceStudy(completed, comparisonOptions);
  return { ...report, status: report.status === 'converged' ? 'converged' : 'inconclusive',
    reason: report.status === 'converged' ? report.reason : 'run-budget', runs: completed, totalSteps };
}
