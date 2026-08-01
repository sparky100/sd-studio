// Fields Describe mode doesn't generate or edit — populated elsewhere
// (canvas Inspector, the Interview tab) — that must survive a Describe
// edit untouched even though the LLM's response never mentions them.
// prompts.js's CRITICAL RULES ask the LLM to always return these as empty
// arrays, but that's a best-effort prompt instruction, not a guarantee —
// restorePreservedFields is the deterministic backstop: it unconditionally
// overwrites these fields with the pre-edit model's values, regardless of
// what the LLM actually returned, fabricated or not, so a model with real
// evidence/assumptions/reference modes can never lose them to a
// hallucinated or copied-through value.
//
// Kept in its own file (rather than inline in AIDesigner.jsx) so it can be
// unit-tested without pulling in AIDesigner.jsx's import chain down to
// llm/apiClient.js -> db/supabase.js, which calls createClient() at module
// load time and throws in a test environment with no VITE_SUPABASE_URL set.
export const PRESERVED_FIELDS = ['referenceModes', 'evidence', 'assumptions', 'backingLinks'];

export function restorePreservedFields(candidateModel, sourceModel) {
  const restored = { ...candidateModel };
  for (const key of PRESERVED_FIELDS) restored[key] = sourceModel[key];
  return restored;
}
