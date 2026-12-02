// The headline figures: the few final values shown at the top of the results.
//
// A headline is a KEY RESULT, not the same question as "which outputs are
// charted". The published simulator has its own headline picker for exactly
// this reason; in the app the selection is the model's `headlineOutputs` list
// (top level, like `outputGroups`), and it is deliberately independent of
// `experimentDefaults.outputVariables`. Choosing a variable as a headline does
// not tick it in Outputs, and ticking an output does not make it a headline.
//
// Pure, so the selection and the series it resolves to can be tested without a
// browser.

export function selectedHeadlineIds(model) {
  const ids = Array.isArray(model?.headlineOutputs) ? model.headlineOutputs : [];
  const known = new Set([
    ...(model?.stocks || []).map(v => v.id),
    ...(model?.flows || []).map(v => v.id),
    ...(model?.auxiliaries || []).map(v => v.id),
  ]);
  return [...new Set(ids.filter(id => typeof id === 'string' && id.length > 0 && known.has(id)))];
}

// The selected ids in the order the author chose them. An empty selection
// removes the key rather than leaving an empty array, so a model that has never
// used the feature looks untouched in an export.
export function withHeadlineOutputs(model, ids) {
  const clean = [...new Set((ids || []).filter(id => typeof id === 'string' && id.length > 0))];
  const next = { ...model };
  if (clean.length > 0) next.headlineOutputs = clean;
  else delete next.headlineOutputs;
  return next;
}

// Everything that can be a headline: the variables the engine records. A
// parameter is not a result, so constants are not offered.
export function headlineChoices(model) {
  return [...(model?.stocks || []), ...(model?.flows || []), ...(model?.auxiliaries || [])]
    .map(v => ({ id: v.id, name: v.name || v.id, units: v.units ?? v.outputUnits }));
}

// The series the headline strip shows, in the author's chosen order. The
// caller has already applied the segment scope, so a subscripted headline
// variable contributes one element, every element, or its combined series —
// whichever the charts are showing. An id the run did not record is skipped
// rather than rendered as an empty card.
export function headlineSeriesFor(seriesList, model) {
  const byId = new Map();
  for (const s of seriesList || []) {
    const list = byId.get(s.id) || [];
    list.push(s);
    byId.set(s.id, list);
  }
  return selectedHeadlineIds(model).flatMap(id => byId.get(id) || []);
}
