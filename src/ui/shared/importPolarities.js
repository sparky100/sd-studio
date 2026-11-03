import { refreshArrowPolarities } from './equationCausalLinks.js';

// Import only fills unspecified signs. Existing assertions belong to the author.
export function resolveImportPolarities(model) {
  if (!model) return { model, updated: 0, unresolved: [] };
  const candidates = (model.causalLinks || []).filter(l => !l.polarity || l.polarity === '?' || l.polarity === 'unknown');
  if (!candidates.length) return { model, updated: 0, unresolved: [] };
  const inferred = refreshArrowPolarities({
    ...model,
    stocks: (model.stocks || []).map(s => ({ ...s, equation: s.initialEquation })),
    causalLinks: candidates.map(l => ({ ...l, polaritySource: 'equation' })),
  });
  const replacements = new Map(inferred.filter(l => l.polarity === '+' || l.polarity === '-').map(l => [l.id, l]));
  return {
    model: { ...model, causalLinks: model.causalLinks.map(l => replacements.get(l.id) || l) },
    updated: replacements.size,
    unresolved: candidates.filter(l => !replacements.has(l.id)),
  };
}

export function importPolarityMessage(updated, remaining) {
  const result = updated
    ? `Updated polarity for ${updated} ${updated === 1 ? 'link' : 'links'} from the model’s equations.`
    : 'No link polarities could be updated from the model’s equations.';
  return remaining ? `${result} ${remaining} ${remaining === 1 ? 'link needs' : 'links need'} review.` : result;
}
