import { getRuns, getRun } from '../../db/models.js';
import { simulationSignature } from '../../engine/modelTests.js';

// The model's most recent non-archived Run & Save run (saved slider previews
// and scenario runs carry a sourceType and don't count), so the Run screen can open
// on it instead of an empty state. Returns { result, context } in the shape
// ModelDetail keeps for a fresh run (context.savedRun says when it was run),
// or null when there's no usable run or the lookup fails. Never throws: a
// missing run should leave the Run screen as it was, not break opening.
export async function loadLastSavedRun(modelId) {
  if (!modelId) return null;
  try {
    const { data: rows, error } = await getRuns(modelId, { limit: 50 });
    if (error) return null;
    const latest = (rows || []).find(r => !r.archived && !r.experiment_config?.sourceType);
    if (!latest) return null;
    const { data: run, error: runError } = await getRun(latest.id);
    if (runError || !run?.results?.timeSeries) return null;
    const snapshot = run.model_snapshot || null;
    return {
      result: run.results,
      context: {
        sliderRun: false,
        signature: snapshot ? simulationSignature(snapshot) : null,
        model: snapshot,
        savedRun: { id: run.id, label: run.run_label, runAt: run.run_at },
      },
    };
  } catch {
    return null;
  }
}

// "30 Oct 2026, 14:12" for the Run screen's saved-run note.
export function formatSavedRunTime(iso) {
  const at = iso ? new Date(iso) : null;
  if (!at || Number.isNaN(at.getTime())) return '';
  return at.toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}
