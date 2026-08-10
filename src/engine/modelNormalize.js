// Additive, non-destructive migration of the legacy `sectors`/`sectorId`
// fields to `subModels`/`subModelId` — see docs/decisions/ADR-024-sub-models.md
// and docs/decisions/ADR-007-sectors.md (the MVP this upgrades). Pure JS, no
// React/DOM/Supabase (src/engine/ contract) — safe to call from a UI load
// path, a test fixture, or the engine's own validator.
//
// Runs once, on model load (see ModelDetail.jsx), so every other file
// downstream only ever has to know about `subModels`/`subModelId`. The old
// `sectors`/`sectorId` fields are left in place untouched — never rewritten,
// never deleted — for one deprecation window: a model briefly open in an
// older cached tab that only knows `sectors` won't silently lose data, and
// nothing here is destructive if this function is accidentally called twice
// (idempotent — see the early return below).

const SUBMODEL_MEMBER_LIST_KEYS = ['stocks', 'flows', 'auxiliaries', 'constants', 'tableFunctions'];

export function normalizeSubModels(modelJson) {
  if (!modelJson) return modelJson;
  if (Array.isArray(modelJson.subModels)) return modelJson; // already migrated — no-op

  const legacySectors = modelJson.sectors;
  if (!Array.isArray(legacySectors) || legacySectors.length === 0) {
    // Nothing to migrate, but every downstream reader should be able to
    // assume `subModels` exists rather than defensively falling back to
    // `sectors` everywhere.
    return { ...modelJson, subModels: [] };
  }

  const subModels = legacySectors.map(s => ({ id: s.id, name: s.name, color: s.color, headlineVariableId: null }));
  const patch = { ...modelJson, subModels };
  for (const key of SUBMODEL_MEMBER_LIST_KEYS) {
    const list = modelJson[key];
    if (!Array.isArray(list)) continue;
    patch[key] = list.map(v => (v.sectorId !== undefined ? { ...v, subModelId: v.sectorId } : v));
  }
  return patch;
}
