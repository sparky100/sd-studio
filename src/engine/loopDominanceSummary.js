// Plain-language reading of computeLoopDominance's output (loopDominance.js)
// for the Run → Dominance panel: readable loop names, a ranking that picks
// the handful of loops worth charting, and a short "what drove this run"
// summary. Pure — no React/DOM.

const MAX_CHAIN_NAMES = 4;

// A loop's name in the UI: the modeller's own name for it when they've given
// one (model.loopNames, keyed by the loop's stableId so it survives
// renumbering), else its variables in order — "Population → Births →
// Population" says what the loop is in a way "R1" can't.
export function loopDisplayName(loop, loopNames) {
  const custom = loopNames?.[loop.stableId];
  if (typeof custom === 'string' && custom.trim()) return custom.trim();
  const names = loop.nodeNames?.length ? loop.nodeNames : [loop.id];
  const shown = names.length > MAX_CHAIN_NAMES ? [...names.slice(0, MAX_CHAIN_NAMES - 1), '…'] : names;
  return [...shown, names[0]].join(' → ');
}

// loopDisplayName for every loop of a set, made unique. Shortened names
// collide easily ("waiting_homes → waiting_time → wait_deterrent → … →
// waiting_homes" can be a short balancing loop or a long reinforcing one
// through recruitment), so a shortened name that another loop in the set
// also has gains the first variable on it that some of the others lack
// ("…, via desired_capacity") and, if that still isn't enough, its length.
// Custom names are left alone. Returns a function loop → name.
export function loopNamer(loops, loopNames) {
  const base = new Map((loops || []).map(l => [l.id, loopDisplayName(l, loopNames)]));
  const groups = new Map();
  for (const l of loops || []) {
    if (typeof loopNames?.[l.stableId] === 'string' && loopNames[l.stableId].trim()) continue;
    const name = base.get(l.id);
    groups.set(name, [...(groups.get(name) || []), l]);
  }
  const names = new Map(base);
  for (const [name, group] of groups) {
    if (group.length < 2) continue;
    const chains = group.map(l => (l.nodeNames?.length ? l.nodeNames : [l.id]));
    const withVia = group.map((l, i) => {
      const others = chains.filter((_, j) => j !== i);
      const via = chains[i].slice(1).find(v => others.some(c => !c.includes(v)));
      return via ? `${name}, via ${via}` : name;
    });
    group.forEach((l, i) => {
      const clash = withVia.filter(n => n === withVia[i]).length > 1;
      names.set(l.id, clash ? `${withVia[i]} (${chains[i].length} variables)` : withVia[i]);
    });
  }
  return loop => names.get(loop.id) ?? loopDisplayName(loop, loopNames);
}

// The modeller's named loops this loop has links in common with (a loop's
// stableId is its link ids, sorted and joined with '|'). A long loop the run
// ranks highly is usually named mechanisms chained together, and saying so
// ties the ranking back to the story the model tells. `shared` is how many
// of the named loop's `total` links are on this loop. Two shared links are
// needed to count (one is just a common variable). Empty for a loop that is
// itself named. Most shared first.
export function relatedNamedLoops(loop, loopNames) {
  if (!loop?.stableId || !loopNames || (typeof loopNames[loop.stableId] === 'string' && loopNames[loop.stableId].trim())) return [];
  const links = new Set(String(loop.stableId).split('|'));
  const related = [];
  for (const [stableId, name] of Object.entries(loopNames)) {
    if (typeof name !== 'string' || !name.trim()) continue;
    const own = stableId.split('|');
    const shared = own.filter(id => links.has(id)).length;
    if (shared >= 2) related.push({ name: name.trim(), shared, total: own.length });
  }
  return related.sort((x, y) => y.shared / y.total - x.shared / x.total || y.shared - x.shared);
}

// "Built from your named loops: A (3 of 5 links); B (6 of 8)": the closest few.
export function relatedLoopsText(related, max = 3) {
  if (!related.length) return '';
  return `Built from your named loops: ${related.slice(0, max).map(r => `${r.name} (${r.shared} of ${r.total} links)`).join('; ')}${related.length > max ? `; and ${related.length - max} more` : ''}`;
}

// Every variable on the loop, in order, back to the start: what a
// shortened or custom name stands for.
export function loopFullChain(loop) {
  const names = loop.nodeNames?.length ? loop.nodeNames : [loop.id];
  return [...names, names[0]].join(' → ');
}

export function loopTypeWords(loop) {
  const words = type => (type === 'R' ? 'reinforcing' : 'balancing');
  // runType (loopDominance.js): the sign the run measured for a loop whose
  // structural label rests on a link of unknown sign.
  if (loop.polarityUncertain && loop.runType && loop.runType !== loop.type) {
    return `${words(loop.type)} by structure, but ${words(loop.runType)} in this run (polarity uncertain)`;
  }
  if (loop.polarityFromRun) return `${words(loop.type)} (sign confirmed by the run)`;
  return words(loop.type) + (loop.polarityUncertain ? ' (polarity uncertain)' : '');
}

// A loop "matters" when it is in charge at some point in the run, or when it
// explains at least this share of the behaviour at some point. Everything
// else is a minor loop: still counted in every share (and in the chart's
// "Other" band), but not listed one by one — a model with hundreds of loops
// would otherwise bury the handful that drive it.
export const MATTERS_THRESHOLD = 0.05;

// Per loop: its mean share across the run (an unscorable interval counts as
// 0), its peak share, how many intervals it was the dominant loop, and
// whether it matters (above). Loops that can't be scored at any interval are
// reported separately (`unscored`) rather than ranked last with a
// misleading 0%.
export function rankLoops(dom, { threshold = MATTERS_THRESHOLD } = {}) {
  const n = dom?.intervals?.length || 0;
  const stats = new Map((dom?.loops || []).map(l => [l.id, { loop: l, sum: 0, scored: 0, dominant: 0, peak: 0 }]));
  for (const iv of dom?.intervals || []) {
    for (const { loopId, share } of iv.shares) {
      const st = stats.get(loopId);
      if (st && share != null) { st.sum += share; st.scored++; if (share > st.peak) st.peak = share; }
    }
    if (iv.dominantLoopId && stats.has(iv.dominantLoopId)) stats.get(iv.dominantLoopId).dominant++;
  }
  const scored = [];
  const unscored = [];
  for (const st of stats.values()) {
    const entry = {
      loop: st.loop,
      meanShare: n ? st.sum / n : 0,
      dominantFraction: n ? st.dominant / n : 0,
      peakShare: st.peak,
    };
    entry.matters = entry.dominantFraction > 0 || entry.peakShare >= threshold;
    if (st.scored === 0) unscored.push(entry); else scored.push(entry);
  }
  scored.sort((a, b) => b.dominantFraction - a.dominantFraction || b.meanShare - a.meanShare);
  return { scored, unscored };
}

// The ranked loops split into the ones that matter and the minor ones,
// each keeping the ranking's order.
export function splitByImportance(ranking) {
  const scored = ranking?.scored || [];
  return { matters: scored.filter(e => e.matters), minor: scored.filter(e => !e.matters) };
}

// The ranking as plain data — what the Design canvas, its panels and the
// worker pass around. Built from rankLoops, so it is exactly the Dominance
// page's order and the same "matters" rule.
export function loopRanking(dom, opts = {}) {
  if (!dom || dom.unsupported) return { unsupported: dom?.unsupported || null, loops: [], unscored: [], totalLoops: 0, loopsNotShown: 0, enumerationTruncated: false };
  if (dom.tooComplex) return { unsupported: null, tooComplex: dom.tooComplex, loops: [], unscored: [], totalLoops: dom.totalLoops, loopsNotShown: 0, enumerationTruncated: !!dom.enumerationTruncated };
  const { scored, unscored } = rankLoops(dom, opts);
  const plain = e => ({
    id: e.loop.id, stableId: e.loop.stableId, type: e.loop.type, label: e.loop.label,
    nodeIds: e.loop.nodeIds, nodeNames: e.loop.nodeNames,
    // Polarity as the run left it (loopDominance.js): still uncertain, or
    // what the run measured.
    polarityUncertain: !!e.loop.polarityUncertain,
    ...(e.loop.runType ? { runType: e.loop.runType, polarityFromRun: !!e.loop.polarityFromRun } : {}),
    // Subscripted models (ADR-041): the element loop's Design loop.
    ...(e.loop.baseNodeIds ? { baseNodeIds: e.loop.baseNodeIds, baseStableId: e.loop.baseStableId, elements: e.loop.elements } : {}),
    dominantFraction: e.dominantFraction, meanShare: e.meanShare, peakShare: e.peakShare, matters: e.matters,
  });
  return {
    unsupported: null,
    loops: scored.map(plain),
    unscored: unscored.map(e => ({ ...plain(e), blockedBy: e.loop.blockedBy || [] })),
    totalLoops: dom.totalLoops ?? (dom.loops || []).length,
    loopsNotShown: dom.loopsNotShown || 0,
    enumerationTruncated: !!dom.enumerationTruncated,
  };
}

// On a subscripted model each element's copy of a loop is scored as a loop
// of its own (ADR-041), so one Design loop's share is split across
// "[Default]", "[Fixed]"… copies and a chart of the top few leaves most of
// the behaviour in Other. This folds the copies back into one loop per
// Design loop: the same variables in the same order, whatever elements they
// run through. Shares add (they are shares of one total), the loop in
// charge is recomputed from the summed shares, and each grouped loop keeps
// its copies under `members`. Returns the dominance unchanged when nothing
// would group (no subscripts, or every Design loop has one copy).
const ELEMENT_SUFFIX = /\[[^\]]*\]$/;
function designLoopKey(loop) {
  const ids = loop.baseNodeIds;
  if (!ids?.length) return null;
  // The same cycle can be written from any starting variable: start at the
  // smallest id so every copy gets the same key.
  let best = 0;
  for (let i = 1; i < ids.length; i++) if (ids[i] < ids[best]) best = i;
  const rot = [...ids.slice(best), ...ids.slice(0, best)];
  const via = (loop.via || []).map(v => v.fn).sort().join(',');
  return `${rot.join('>')}${via ? `|via:${via}` : ''}`;
}

export function groupByDesignLoop(dom) {
  const loops = dom?.loops || [];
  if (!loops.length || dom.unsupported || dom.tooComplex) return dom;
  const groups = new Map();
  for (const l of loops) {
    const key = designLoopKey(l) ?? `loop:${l.id}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(l);
  }
  if (groups.size === loops.length) return dom;
  const groupOf = new Map();
  const list = [...groups.entries()].map(([key, members], g) => {
    for (const m of members) groupOf.set(m.id, g);
    return { key, members };
  });
  const intervals = (dom.intervals || []).map(iv => {
    const share = new Array(list.length).fill(null);
    const signed = new Array(list.length).fill(null);
    const score = new Array(list.length).fill(null);
    for (const s of iv.shares) {
      const g = groupOf.get(s.loopId);
      if (g == null || s.share == null) continue;
      share[g] = (share[g] ?? 0) + s.share;
      signed[g] = (signed[g] ?? 0) + (s.signedShare ?? s.share);
      score[g] = (score[g] ?? 0) + (s.score ?? 0);
    }
    let dominant = -1;
    for (let g = 0; g < list.length; g++) if (share[g] != null && (dominant < 0 || share[g] > share[dominant])) dominant = g;
    return { ...iv, share, signed, score, dominant };
  });
  // Label in the same order the analysis does: time in charge, then share.
  const inCharge = new Array(list.length).fill(0);
  const total = new Array(list.length).fill(0);
  for (const iv of intervals) {
    if (iv.dominant >= 0) inCharge[iv.dominant]++;
    iv.share.forEach((v, g) => { if (v != null) total[g] += v; });
  }
  const order = [...list.keys()].sort((a, b) => inCharge[b] - inCharge[a] || total[b] - total[a] || a - b);
  // Every loop is relabelled in the grouped order, so labels run R1, R2…
  // as they do in the ungrouped view.
  const ids = new Array(list.length);
  let r = 0, b = 0;
  const grouped = order.map(g => {
    const { key, members } = list[g];
    const first = members[0];
    const id = first.type === 'B' ? `B${++b}` : `R${++r}`;
    ids[g] = id;
    if (members.length === 1) return { ...first, id, label: id };
    const baseStableId = members.find(m => m.baseStableId)?.baseStableId || null;
    return {
      id, label: id, type: first.type, polarityUncertain: members.some(m => m.polarityUncertain),
      stableId: baseStableId || `design:${key}`,
      nodeIds: first.baseNodeIds,
      nodeNames: first.nodeNames.map(n => n.replace(ELEMENT_SUFFIX, '')),
      linkIds: first.linkIds,
      via: first.via || [],
      blockedBy: first.blockedBy || [],
      baseNodeIds: first.baseNodeIds,
      baseStableId,
      elements: [...new Set(members.flatMap(m => m.elements || []))],
      members: members.map(m => ({ id: m.id, nodeNames: m.nodeNames, elements: m.elements || [] })),
    };
  });
  return {
    ...dom,
    loops: grouped,
    groupedFrom: loops.length,
    intervals: intervals.map(({ share, signed, score, dominant, ...iv }) => ({
      ...iv,
      shares: order.map(g => ({ loopId: ids[g], share: share[g], signedShare: signed[g], score: score[g] })),
      dominantLoopId: dominant >= 0 ? ids[dominant] : null,
    })),
  };
}

// Narrow a list of ranked entries (rankLoops' { loop } or loopRanking's flat
// rows) by text, by a variable the loop must pass through, and by type.
// `nameOf(loop)` gives the display name the text is also matched against.
export function filterLoopEntries(entries, { query = '', variableId = null, type = null } = {}, nameOf = null) {
  const q = query.trim().toLowerCase();
  return (entries || []).filter(e => {
    const loop = e.loop || e;
    if (type && loop.type !== type) return false;
    if (variableId && !(loop.baseNodeIds || loop.nodeIds || []).includes(variableId) && !(loop.nodeIds || []).includes(variableId)) return false;
    if (!q) return true;
    const text = [nameOf ? nameOf(loop) : '', loop.id, ...(loop.nodeNames || [])].join(' ').toLowerCase();
    return text.includes(q);
  });
}

// The loops worth a band of their own in the share chart: the ones that
// explain the most of the behaviour on average. Ranking by time in charge
// instead favours loops that win narrowly in a run that flickers, and
// leaves most of the chart to Other.
export function chartLoopIds(ranking, n) {
  return [...(ranking?.scored || [])]
    .sort((a, b) => b.meanShare - a.meanShare || b.dominantFraction - a.dominantFraction)
    .slice(0, n)
    .map(e => e.loop.id);
}

// Chart rows for a stacked share chart: one key per top loop plus `__other`
// (the summed share of every other loop, including those not listed at all
// — an interval's hiddenShare), so a model with 30 loops draws 6 bands
// instead of 30 tangled lines.
export const OTHER_KEY = '__other';
export function stackedShareRows(dom, topIds) {
  const top = new Set(topIds);
  return (dom?.intervals || []).map(iv => {
    const row = { time: iv.time, [OTHER_KEY]: iv.hiddenShare || 0 };
    for (const id of topIds) row[id] = 0;
    for (const { loopId, share } of iv.shares) {
      if (share == null) continue;
      if (top.has(loopId)) row[loopId] = share; else row[OTHER_KEY] += share;
    }
    return row;
  });
}

// Dominant-loop periods with brief flickers (shorter than `minFraction` of
// the run) folded into the neighbouring period, so the summary describes
// the real phases rather than every one-step handover. Returns
// [{ loopId, startIdx, endIdx }] (endIdx exclusive).
export function dominancePeriods(intervals, minFraction = 0.05) {
  const n = intervals?.length || 0;
  if (n === 0) return [];
  let segs = [];
  for (let i = 0; i < n; i++) {
    const id = intervals[i].dominantLoopId;
    const last = segs[segs.length - 1];
    if (last && last.loopId === id) last.endIdx = i + 1;
    else segs.push({ loopId: id, startIdx: i, endIdx: i + 1 });
  }
  const minLen = Math.max(1, Math.ceil(n * minFraction));
  for (;;) {
    if (segs.length <= 1) break;
    let shortest = -1;
    for (let i = 0; i < segs.length; i++) {
      const len = segs[i].endIdx - segs[i].startIdx;
      if (len < minLen && (shortest < 0 || len < segs[shortest].endIdx - segs[shortest].startIdx)) shortest = i;
    }
    if (shortest < 0) break;
    const seg = segs[shortest];
    // Fold into the longer neighbour.
    const prev = segs[shortest - 1];
    const next = segs[shortest + 1];
    const into = !prev ? next : !next ? prev : (prev.endIdx - prev.startIdx >= next.endIdx - next.startIdx ? prev : next);
    into.startIdx = Math.min(into.startIdx, seg.startIdx);
    into.endIdx = Math.max(into.endIdx, seg.endIdx);
    segs.splice(shortest, 1);
    // Merge neighbours that now share a loop.
    const merged = [];
    for (const s of segs) {
      const last = merged[merged.length - 1];
      if (last && last.loopId === s.loopId) last.endIdx = s.endIdx;
      else merged.push(s);
    }
    segs = merged;
  }
  return segs;
}

export function formatTime(v) {
  if (typeof v !== 'number' || !Number.isFinite(v)) return String(v);
  return String(Number(v.toPrecision(4)));
}

const MAX_PHASES = 4;
const TYPE_EXPLAINER = {
  R: 'a reinforcing loop, which feeds on itself and speeds change up',
  B: 'a balancing loop, which pushes back toward a target or limit',
};

// A few plain-English sentences on which loops drove the run, and when.
// `nameOf(loop)` gives the loop's display name.
// opts.timeLabel(time) words a time (default "t=12"; the AI prompts say
// "week 12"); opts.moreHint ends the "changes hands N more times" sentence
// (default points at the panel's strip).
export function summarizeDominance(dom, nameOf, { timeLabel: timeLabelFn = v => `t=${formatTime(v)}`, moreHint = ' — see the strip below' } = {}) {
  const intervals = dom?.intervals || [];
  if (intervals.length === 0 || !(dom?.loops || []).length) return [];
  const byId = new Map(dom.loops.map(l => [l.id, l]));
  const timeAt = idx => timeLabelFn(intervals[Math.min(idx, intervals.length - 1)].time);
  const periods = dominancePeriods(intervals).filter(p => p.loopId);
  if (periods.length === 0) {
    return ['None of this model’s loops could be scored for this run, so there’s no dominant loop to show. The list below says why.'];
  }
  // The phases above fold away handovers shorter than 5% of the run; the
  // strip draws every one, so say how many there are in all.
  let switches = 0;
  let prevId = null;
  for (const iv of intervals) {
    if (!iv.dominantLoopId) continue;
    if (prevId && iv.dominantLoopId !== prevId) switches++;
    prevId = iv.dominantLoopId;
  }
  const brief = switches > periods.length - 1
    ? `Counting brief handovers (each under 5% of the run), control changes hands ${switches} time${switches === 1 ? '' : 's'} in all${moreHint}.`
    : null;
  const sentences = [];
  const first = byId.get(periods[0].loopId);
  if (periods.length === 1) {
    sentences.push(`“${nameOf(first)}” drives the behaviour for the whole run. It’s ${TYPE_EXPLAINER[first.type]}.`);
    if (brief) sentences.push(brief);
  } else {
    const startsLate = periods[0].startIdx > 0 ? ` from ${timeAt(periods[0].startIdx)}` : '';
    sentences.push(`“${nameOf(first)}” (${loopTypeWords(first)}) drives the behaviour first${startsLate}.`);
    for (const p of periods.slice(1, MAX_PHASES)) {
      const loop = byId.get(p.loopId);
      sentences.push(`Around ${timeAt(p.startIdx)}, “${nameOf(loop)}” (${loopTypeWords(loop)}) takes over.`);
    }
    if (periods.length > MAX_PHASES) {
      sentences.push(`Control changes hands ${periods.length - MAX_PHASES} more time${periods.length - MAX_PHASES === 1 ? '' : 's'} after that${brief ? '' : moreHint}.`);
    }
    if (brief) sentences.push(brief);
    const kinds = new Set(periods.map(p => byId.get(p.loopId).type));
    if (kinds.size === 2) {
      sentences.push('A switch from a reinforcing to a balancing loop is often where growth slows or levels off; the reverse is often where a decline or take-off begins.');
    }
  }
  return sentences;
}

const REASON_WORDS = {
  delay: 'uses a delay or smoothing function (DELAY, SMOOTH and similar), whose inner workings a finished run doesn’t record',
  random: 'uses a random function, so its values can’t be recalculated exactly',
  unreadable: 'has an equation that couldn’t be read',
  'no-equation': 'has no equation yet',
};

// Why a loop has no score, in plain words.
export function unscoredReason(loop) {
  const blocked = loop.blockedBy || [];
  if (blocked.length === 0) return 'Its values couldn’t be recalculated from this run.';
  const parts = blocked.slice(0, 3).map(b => `${b.name} ${REASON_WORDS[b.reason] || 'can’t be recalculated'}`);
  const more = blocked.length > 3 ? ` (and ${blocked.length - 3} more)` : '';
  return `It goes through ${parts.join('; ')}${more}.`;
}
