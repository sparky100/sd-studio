import { findVariableReferenceSpans, parseEquation } from './equations.js';

const TYPES = [['stocks', 'initialEquation', 'Initial equation'], ['flows', 'equation', 'Main equation'],
  ['auxiliaries', 'equation', 'Main equation'], ['constants'], ['tableFunctions']];

// Saved arrows have no provenance: sync is additive and manual creation writes
// the same shape. Describe current formula support, never guess their origin.
export function causalLinkBasis(model, link) {
  const variables = TYPES.flatMap(([key]) => model[key] || []);
  const source = variables.find(v => v.id === link.fromId);
  const destination = variables.find(v => v.id === link.toId);
  const config = TYPES.find(([key]) => (model[key] || []).includes(destination));
  const names = new Set(variables.map(v => v.name).concat(['TIME', 'DATE']));
  const locations = [];
  let unreadable = false;
  if (source && destination && config?.[1]) {
    const [, field, label] = config;
    const fields = [{ field, label, formula: destination[field] },
      ...Object.entries(destination.exceptEquations || {}).map(([element, formula]) => ({
        field: 'exceptEquations', element, label: `${label} — ${element.split('|').join(', ')} override`, formula,
      }))];
    for (const location of fields) {
      if (!location.formula?.trim()) continue;
      if (!parseEquation(location.formula, names).ok) { unreadable = true; continue; }
      const spans = findVariableReferenceSpans(location.formula, source.name, names);
      if (spans.length) locations.push({ ...location, destinationId: destination.id, destinationName: destination.name, spans });
    }
  }
  return {
    label: locations.length ? 'Equation dependency' : 'Check relationship',
    explanation: locations.length
      ? `${source.name} is referenced by ${destination.name}.`
      : unreadable ? 'A destination formula cannot be parsed. Fix it before checking this relationship.'
        : 'No supporting formula reference found. This model does not record whether links were drawn manually or generated from equations; this may be a manual relationship or an outdated dependency.',
    locations,
  };
}
