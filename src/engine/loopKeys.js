// The identity a loop shares with the Design loop it is an instance of.
// Pure, no model knowledge — used by the analysis and by the UI, so one
// definition decides both how element loops are grouped for display and how
// they are counted against the loop cap. Two definitions that drift would
// re-create the bug this exists to fix (a model refused because five segment
// copies of one loop were counted as five mechanisms).
//
// The key is the loop's variables, each once, in the order the loop visits
// them, rotated to start at the smallest id, so the same cycle written from
// any starting variable gives the same key. A loop that passes stateful
// calls (the full analysis records them in `via`) also carries the call
// functions, so a delay-based path and a direct one stay apart.
export function designCycleKey(baseNodeIds, via = null) {
  if (!baseNodeIds || baseNodeIds.length === 0) return null;
  let best = 0;
  for (let i = 1; i < baseNodeIds.length; i++) if (baseNodeIds[i] < baseNodeIds[best]) best = i;
  const rot = [...baseNodeIds.slice(best), ...baseNodeIds.slice(0, best)];
  const fns = (via || []).map(v => v && v.fn).filter(Boolean).sort().join(',');
  return `${rot.join('>')}${fns ? `|via:${fns}` : ''}`;
}

// The same variables, each once, in first-appearance order. A loop that
// visits one variable at two elements is one Design cycle with two element
// instances, not two mechanisms.
export function dedupeInOrder(ids) {
  const seen = new Set();
  const out = [];
  for (const id of ids) {
    if (seen.has(id)) continue;
    seen.add(id);
    out.push(id);
  }
  return out;
}
