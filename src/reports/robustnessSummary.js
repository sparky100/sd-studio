import { assessModel, stateWords } from '../engine/assessModel.js';

// The single-run Robust verdict, for any output that shows a run to someone
// else (the Run page, the published page, the comparison PDF, the run report).
// Returns null when there is nothing to flag, so callers can render nothing
// rather than a reassuring line. The half-step check is not part of this:
// it is a deliberate button in Assess, not something shared outputs run.
export function robustnessFor(model, result) {
  if (!model || !result?.timeSeries) return null;
  const verdict = assessModel(model, { result }).verdicts.robust;
  if (!verdict || (verdict.state !== 'attention' && verdict.state !== 'problem')) return null;
  return {
    state: verdict.state,
    stateLabel: stateWords(verdict.state),
    headline: verdict.headline,
    messages: verdict.findings.map(f => f.message),
  };
}
