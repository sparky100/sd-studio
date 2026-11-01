// How a validator warning maps onto a dimension of the model, in one place.
//
// The health panel needs it to group warnings; the assessor needs it to decide
// whether a warning makes a model "Sound". Two copies would drift, and a
// warning would end up filed under Units in one surface and Structure in
// another. So the categories live here and both read them.
//
// The patterns are stable fragments of the validator's own user-facing
// messages — the validator returns prose, not codes. The `other` bucket is
// deliberate: a new warning must never vanish from a surface just because no
// pattern claimed it.

export const WARNING_DIMENSIONS = [
  { key: 'units', label: 'Units', patterns: [/incompatible units/, /no units defined/, /per time unit|should be measured in its/, /time constant/] },
  { key: 'structure', label: 'Structure & orphans', patterns: [/^Loop polarity uncertain:/, /not referenced by any other variable/, /has no (?!evidence)/, /is used by \d+ variables/, /reserved word/, /sub-model/i, /headline variable/, /no value set for element/] },
  // W24/W25 (src/engine/formulaShape.js): notes for a reader, not defects.
  { key: 'readability', label: 'Readability', patterns: [/nests \d+ levels deep/, /only restates/] },
  { key: 'drift', label: 'Diagram ↔ equation drift', patterns: [/the arrow is stale/, /polarity.*may be out of date/] },
  { key: 'evidence', label: 'Evidence & assumptions', patterns: [/^Evidence /, /^Assumption /, /^Backing link/, /feedback loops/] },
  { key: 'data', label: 'Data & reference modes', patterns: [/^Reference mode/, /dataPoints|sketchData/] },
  { key: 'simulation', label: 'Simulation settings', patterns: [/^DT=/, /duplicate element/, /before startTime|exceeds stopTime/] },
];

export function warningDimension(text) {
  const found = WARNING_DIMENSIONS.find(c => c.patterns.some(p => p.test(String(text ?? ''))));
  return found ? found.key : 'other';
}

/**
 * errors first, then warnings grouped by category in the order above, with
 * "Other checks" last and only when it holds something.
 */
export function summariseWarnings(validation) {
  const errors = validation?.errors || [];
  const warnings = validation?.warnings || [];
  const groups = WARNING_DIMENSIONS.map(c => ({ key: c.key, label: c.label, items: [] }));
  const other = { key: 'other', label: 'Other checks', items: [] };
  for (const w of warnings) {
    const key = warningDimension(w);
    (key === 'other' ? other : groups.find(g => g.key === key)).items.push(w);
  }
  return { errors, groups: [...groups, other].filter(g => g.items.length > 0), warningCount: warnings.length };
}

/** Count of warnings per dimension, for a verdict that needs numbers only. */
export function warningCounts(validation) {
  const counts = { units: 0, structure: 0, readability: 0, drift: 0, evidence: 0, data: 0, simulation: 0, other: 0 };
  for (const w of validation?.warnings || []) counts[warningDimension(w)] += 1;
  return counts;
}
