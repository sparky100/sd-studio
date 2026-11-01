// Adapter from the pure convergence orchestrator to Loop's public engine.
// Does not mutate the supplied model or its experiment defaults.
import { buildModel } from './index.js';
import { runConvergenceStudy } from './runConvergenceStudy.js';

// The budget Run Settings' DT assessment uses; the MCP server's
// loop_check_step_size uses it too, so both give the same answer.
export const DT_STUDY_BUDGET = { maxRuns: 5, maxTotalSteps: 200_000 };

/** The comparison options the study uses: the stocks only, when the model has any. */
export function stockComparison(model) {
  const stockIds = new Set((model?.stocks || []).map(st => st.id));
  return { include: stockIds.size ? id => stockIds.has(id) : null };
}

export function studyModelConvergence(model, {
  config = {},
  maxRuns = 6,
  maxTotalSteps = 2_000_000,
  minDt = 1e-9,
  signal,
  onProgress,
  onRunStart,
  comparisonOptions = {},
} = {}) {
  const effective = { ...(model?.experimentDefaults || {}), ...config };
  // Keep observation times fixed across DT refinements; the normal default
  // (save every DT) otherwise produces different axes for each run.
  if (effective.savePer == null) effective.savePer = Number(effective.dt ?? 0.25);
  // Judge convergence on the stocks, which carry the model's state. A switch's
  // on/off flow can flip at any step size and would otherwise block a verdict
  // the stocks already reach. Models with no stocks compare everything.
  const { include } = stockComparison(model);
  return runConvergenceStudy({
    model,
    config: effective,
    initialDt: Number(effective.dt ?? 0.25),
    maxRuns,
    maxTotalSteps,
    minDt,
    signal,
    onProgress,
    onRunStart,
    comparisonOptions: { include, ...comparisonOptions },
    run: (_dt, runConfig) => buildModel(model, runConfig).run(),
  });
}
