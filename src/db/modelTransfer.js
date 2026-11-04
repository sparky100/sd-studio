import { FORMAT_FIELD, MODEL_FORMAT_VERSION } from '../engine/modelFormat.js';
import { SOURCE_MODEL_FIELD, scenariosForExport } from './scenarioTransfer.js';

// JSON export is a snapshot of the complete model, including the separately
// stored scenarios. A failed lookup must not look like an empty collection.
// Dependency injection keeps the DB call at the boundary and testable.
export async function createModelExport(model, fetchScenarios) {
  const { data, error } = await fetchScenarios(model.id);
  if (error || !Array.isArray(data)) {
    throw new Error('Saved scenarios could not be loaded. Please try exporting again.');
  }
  const { id, is_public, is_locked, user_id, row_version, created_at, updated_at, scenarios: _scenarios, ...portable } = model;
  const scenarios = scenariosForExport(data);
  return {
    ...portable,
    ...(scenarios.length ? { scenarios } : {}),
    [FORMAT_FIELD]: MODEL_FORMAT_VERSION,
    [SOURCE_MODEL_FIELD]: id,
  };
}
