// Filters for Run → Settings' two long lists — Outputs and Slider parameters.
//
// A large model has 200+ constants and 200+ outputs, and each list was a wall
// of chips in sub-model groups with no way to find one variable or see whether
// it was on. These are the matching rules, kept pure so they can be tested
// without a browser; the panels own the text/state and a small filter bar
// renders them.

export const STATUS_FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'shown', label: 'Shown' },
  { id: 'hidden', label: 'Hidden' },
];

// "unit rate" finds "unit_rate": names and queries are compared with
// underscores, hyphens and runs of spaces read as one space, so a modeller can
// type what they see rather than what the model happens to spell.
export function normaliseSearch(text) {
  return String(text ?? '').toLowerCase().replace(/[\s_-]+/g, ' ').trim();
}

// `shown` is the item's state in this list: an output is shown when it is
// ticked, a parameter when it is not hidden. An unknown status behaves as
// "all", so a stale saved value can never hide the whole list.
export function matchesVariableFilter(item, { query = '', status = 'all' } = {}, shown = true) {
  if (status === 'shown' && !shown) return false;
  if (status === 'hidden' && shown) return false;
  const q = normaliseSearch(query);
  if (!q) return true;
  return normaliseSearch(item?.name).includes(q);
}

export function filterVariables(items, options, isShown) {
  return (items || []).filter(item => matchesVariableFilter(item, options, isShown(item)));
}
