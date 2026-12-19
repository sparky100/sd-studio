// Facts Ask is given about a sub-model beyond its structure (pure, no React):
// which loops through it matter in the last run, what the run did to its
// members, how its goals fared, what each member is (equation or value), what
// backs each member, and its declared ports. Every fact is computed here, from
// the model and the run, and handed to the AI as data; the AI is never asked
// to work one out.
//
// Kept apart from modelExplanation.js and prompts.js on purpose: both are
// bundled into the MCP, and this is Ask-only.

import { computeLoopDominance, loopAnalysisLimitWords } from '../engine/loopDominance.js';
import { groupByDesignLoop, rankLoops, loopNamer, loopTypeWords, loopFullChain } from '../engine/loopDominanceSummary.js';
import { evaluateGoals } from '../engine/goalsEvaluation.js';
import { outputsOf } from '../engine/outputGroups.js';
import { describeSeries, formatNumber, timeLabel } from './resultsDigest.js';

export const MAX_SHOWN_LOOPS = 12;
const MAX_RANKED_LOOPS = 8;
const MAX_VALUE_LINES = 14;
const MAX_EVIDENCE_LINES = 12;
const MAX_UNBACKED_NAMES = 20;
const MAX_ISSUES = 6;
const DEFINITION_BUDGET = 8000;

const clip = (s, n) => {
  const t = String(s ?? '').replace(/\s+/g, ' ').trim();
  return t.length > n ? `${t.slice(0, n)}…` : t;
};
const pct = x => `${Math.round((x || 0) * 100)}%`;
const unitsOf = v => (v?.units ? `, ${v.units}` : '');

// ── Loops ────────────────────────────────────────────────────────────────────

// A sample of at most `count` loops that does not favour one polarity. The
// detector lists every reinforcing loop before any balancing one, so slicing
// the head gave an all-reinforcing sample. Reinforcing and balancing loops
// are taken in proportion to how many there are (at least one of each when
// both exist), the modeller's named loops first, then the shorter loops.
export function balanceLoops(loops, count, loopNames = {}) {
  const list = loops || [];
  const reinforcing = list.filter(l => l.type !== 'B');
  const balancing = list.filter(l => l.type === 'B');
  const order = (a, b) => {
    const named = l => (typeof loopNames?.[l.stableId] === 'string' && loopNames[l.stableId].trim() ? 0 : 1);
    return named(a) - named(b) || (a.members?.length || 0) - (b.members?.length || 0);
  };
  const r = [...reinforcing].sort(order);
  const b = [...balancing].sort(order);
  if (list.length <= count) return { shown: [...r, ...b].sort(order), reinforcing: r.length, balancing: b.length };
  let nb = b.length ? Math.max(1, Math.round((count * b.length) / list.length)) : 0;
  let nr = count - nb;
  if (nr > r.length) { nb += nr - r.length; nr = r.length; }
  if (nb > b.length) { nr += nb - b.length; nb = b.length; }
  return { shown: [...r.slice(0, nr), ...b.slice(0, nb)], reinforcing: r.length, balancing: b.length };
}

export function loopMixText(reinforcing, balancing) {
  const bits = [];
  if (reinforcing) bits.push(`${reinforcing} reinforcing`);
  if (balancing) bits.push(`${balancing} balancing`);
  return bits.join(' and ');
}

function structuralLoopLines(model, loops, { list = true } = {}) {
  const { shown, reinforcing, balancing } = balanceLoops(loops, MAX_SHOWN_LOOPS, model.loopNames);
  const lines = [];
  if (!loops.length) {
    lines.push('Feedback loops through it: none found.');
    return lines;
  }
  if (!list) {
    lines.push(`Structurally it sits in ${loopMixText(reinforcing, balancing)} feedback loops (${loops.length} in all).`);
    return lines;
  }
  const omitted = shown.length < loops.length;
  lines.push(`Feedback loops through it: ${loopMixText(reinforcing, balancing)} (${loops.length} in all). ${omitted ? `${shown.length} are listed, taken from both kinds; the rest are omitted, so this is a sample, not a ranking.` : 'All are listed.'}`);
  for (const l of shown) {
    const name = typeof model.loopNames?.[l.stableId] === 'string' ? model.loopNames[l.stableId].trim() : '';
    lines.push(`  - ${l.type === 'B' ? 'balancing' : 'reinforcing'}${name ? ` "${name}"` : ''}: ${[...l.members, l.members[0]].join(' → ')}`);
  }
  return lines;
}

// What the last run says about loops. With `memberIds` (a sub-model's members
// or one variable) only the loops through them; with null, the whole model.
// `{ why }` when the analysis could not be made, with the reason.
function rankedLoopFacts(model, run, memberIds, structural, { subject = 'this sub-model' } = {}) {
  const whole = !memberIds;
  let dom;
  try {
    dom = groupByDesignLoop(computeLoopDominance(run.model || model, run.result));
  } catch (error) {
    return { why: 'The loop analysis could not be computed for this run.' };
  }
  if (dom.unsupported) return { why: `Loop shares are not available for this run (${dom.unsupported}${dom.unsupportedReason ? `: ${dom.unsupportedReason}` : ''} model).` };
  if (dom.tooComplex) return { why: `Loop shares are not available: ${loopAnalysisLimitWords(dom.tooComplex)}` };
  if (!dom.loops?.length) return { why: 'The run has no feedback loops to rank.' };
  const ranking = rankLoops(dom);
  const touches = e => whole || (e.loop.baseNodeIds || e.loop.nodeIds || []).some(id => memberIds.has(id));
  const scored = ranking.scored.filter(touches);
  const unscored = ranking.unscored.filter(touches);
  const matters = scored.filter(e => e.matters);
  const minor = scored.length - matters.length;
  const nameOf = loopNamer(dom.loops, model.loopNames);
  const lines = [];
  const total = scored.length + unscored.length;
  lines.push(whole
    ? `Loop shares in the last run, for the ${total} loop${total === 1 ? '' : 's'} the run analysis found (the structure has ${structural}; the analysis may group or cap them). Listed in order of how much they matter:`
    : `Loop shares in the last run, for the ${total} loop${total === 1 ? '' : 's'} through ${subject} that the run analysis found (the structure has ${structural}; the analysis may group or cap them):`);
  if (!matters.length) lines.push(whole ? '  No loop matters in this run: none is ever in charge or above a 5% share.' : `  No loop through ${subject} matters in this run: none is ever in charge or above a 5% share.`);
  for (const e of matters.slice(0, MAX_RANKED_LOOPS)) {
    lines.push(`  - ${nameOf(e.loop)} (${e.loop.id}, ${loopTypeWords(e.loop)}): in charge for ${pct(e.dominantFraction)} of the run, mean share ${pct(e.meanShare)}, peak share ${pct(e.peakShare)}. Path: ${loopFullChain(e.loop)}`);
  }
  if (matters.length > MAX_RANKED_LOOPS) lines.push(`  …and ${matters.length - MAX_RANKED_LOOPS} more loops that matter, not listed.`);
  if (whole && matters.length) {
    const kind = t => matters.filter(e => (e.loop.type === 'B') === (t === 'B'));
    const inCharge = t => kind(t).reduce((n, e) => n + (e.dominantFraction || 0), 0);
    lines.push(`  Of the loops that matter, ${kind('R').length} reinforcing (in charge for ${pct(inCharge('R'))} of the run between them) and ${kind('B').length} balancing (${pct(inCharge('B'))}).`);
  }
  if (minor) lines.push(`  ${minor} further loop${minor === 1 ? '' : 's'}${whole ? '' : ' through it'} never exceed${minor === 1 ? 's' : ''} a 5% share and are in charge at no time; not listed one by one.`);
  if (unscored.length) lines.push(`  ${unscored.length} loop${unscored.length === 1 ? '' : 's'}${whole ? '' : ' through it'} could not be scored in this run, so their strength is not measured.`);
  if (dom.loopsNotShown) lines.push(`  The analysis scored only the top ${dom.loops.length} of ${dom.totalLoops} loops in the model; the rest are counted in the shares but not listed.`);
  const leader = ranking.scored.find(e => e.dominantFraction > 0);
  if (leader && !whole) {
    lines.push(`  Across the whole model the loop most often in charge is ${nameOf(leader.loop)} (${leader.loop.id}), for ${pct(leader.dominantFraction)} of the run${touches(leader) ? `, and it passes through ${subject}` : `, and it does not pass through ${subject}`}.`);
  }
  return { lines };
}

// ── Members ──────────────────────────────────────────────────────────────────

function findVariable(model, kind, id) {
  const list = kind === 'stock' ? model.stocks : kind === 'flow' ? model.flows : kind === 'auxiliary' ? model.auxiliaries : model.constants;
  return (list || []).find(v => v && v.id === id) || null;
}

const PORT_WORDS = { in: 'input port', out: 'output port', flow: 'flow port' };

function definitionLine(model, member, limit) {
  const v = findVariable(model, member.kind, member.id);
  if (!v) return `${member.name} (${member.kind})`;
  const tag = `${member.kind}${unitsOf(v)}${v.port ? `, ${PORT_WORDS[v.port] || `${v.port} port`}` : ''}`;
  if (member.kind === 'stock') return `${v.name} (${tag}): starts at ${clip(v.initialEquation ?? v.initialValue ?? '?', limit)}`;
  if (member.kind === 'constant') {
    const range = v.min != null || v.max != null ? ` (range ${v.min ?? '…'} to ${v.max ?? '…'})` : '';
    return `${v.name} (${tag}) = ${formatNumber(Number(v.value))}${range}`;
  }
  return `${v.name} (${tag}) = ${clip(v.equation || '?', limit)}`;
}

function definitionLines(model, members) {
  for (const limit of [160, 100, 60]) {
    const lines = members.map(m => definitionLine(model, m, limit));
    const total = lines.reduce((n, l) => n + l.length + 3, 0);
    if (total <= DEFINITION_BUDGET || limit === 60) {
      if (total <= DEFINITION_BUDGET) return lines;
      const kept = [];
      let used = 0;
      for (const l of lines) {
        if (used + l.length + 3 > DEFINITION_BUDGET) break;
        kept.push(l);
        used += l.length + 3;
      }
      kept.push(`…and ${lines.length - kept.length} more members not listed here (ask about one by name to see its equation).`);
      return kept;
    }
  }
  return [];
}

// ── Run values and goals ─────────────────────────────────────────────────────

function runValueLines(model, run, members) {
  const series = run.result?.timeSeries || {};
  const timeUnit = (run.model || model).experimentDefaults?.timeUnit;
  const rank = m => (m.kind === 'stock' ? 0 : findVariable(model, m.kind, m.id)?.port ? 1 : m.kind === 'flow' ? 2 : m.kind === 'auxiliary' ? 3 : 4);
  const ordered = members.filter(m => m.kind !== 'constant' && series[m.id]?.length).sort((a, b) => rank(a) - rank(b));
  const lines = [];
  let described = 0;
  for (const m of ordered) {
    if (lines.length >= MAX_VALUE_LINES) break;
    const vals = series[m.id];
    const label = `${m.name}${m.units ? ` (${m.units})` : ''}`;
    if (typeof vals[0] === 'object' && vals[0] !== null) {
      for (const element of Object.keys(vals[0]).slice(0, 2)) {
        lines.push(describeSeries(`${label}[${element}]`, vals.map(x => Number(x?.[element]) || 0), run.result.timeAxis, timeUnit));
      }
    } else {
      lines.push(describeSeries(label, vals, run.result.timeAxis, timeUnit));
    }
    described++;
  }
  return { lines: lines.slice(0, MAX_VALUE_LINES), notShown: ordered.length - described };
}

function goalLines(model, run, memberIds) {
  const goals = (model.goals || []).filter(g => g && memberIds.has(g.variableId));
  if (!goals.length) return [];
  const evaluated = evaluateGoals(goals, run.result, run.model || model);
  return evaluated.map(g => {
    const target = `${g.metric} ${g.operator} ${g.target}`;
    if (!g.evaluated) return `  - ${g.label || g.variableId}: ${target}: not checked in this run`;
    return `  - ${g.label || g.variableId}: ${target}: ${g.pass ? 'met' : 'missed'}${g.actual != null && Number.isFinite(Number(g.actual)) ? ` (actual ${formatNumber(Number(g.actual))})` : ''}`;
  });
}

// ── Evidence ─────────────────────────────────────────────────────────────────

function evidenceFacts(model, members) {
  const evidenceById = new Map((model.evidence || []).map(e => [e.id, e]));
  const assumptionById = new Map((model.assumptions || []).map(a => [a.id, a]));
  const backed = [];
  const unbacked = [];
  for (const m of members) {
    const targetType = m.kind === 'stock' ? 'stock' : m.kind === 'flow' ? 'flow' : 'variable';
    const records = [];
    for (const bl of model.backingLinks || []) {
      if (bl.targetType !== targetType || bl.targetId !== m.id) continue;
      const rec = bl.recordType === 'evidence' ? evidenceById.get(bl.recordId) : assumptionById.get(bl.recordId);
      if (!rec) continue;
      const detail = bl.recordType === 'evidence' ? rec.description || rec.name || '' : rec.text || rec.name || '';
      records.push(`${bl.recordType === 'evidence' ? 'evidence' : 'assumption'}: ${clip(detail, 100)}${rec.source ? ` (${clip(rec.source, 40)})` : ''}${rec.contested ? ' [contested]' : ''}`);
    }
    if (records.length) backed.push({ name: m.name, records }); else unbacked.push(m.name);
  }
  const lines = [`Backing: ${backed.length} of ${members.length} members have an evidence record or assumption behind them.`];
  for (const b of backed.slice(0, MAX_EVIDENCE_LINES)) lines.push(`  - ${b.name}: ${b.records.slice(0, 2).join('; ')}${b.records.length > 2 ? `; and ${b.records.length - 2} more` : ''}`);
  if (backed.length > MAX_EVIDENCE_LINES) lines.push(`  …and ${backed.length - MAX_EVIDENCE_LINES} more backed members not listed.`);
  if (unbacked.length) lines.push(`  Not backed: ${unbacked.slice(0, MAX_UNBACKED_NAMES).join(', ')}${unbacked.length > MAX_UNBACKED_NAMES ? `, and ${unbacked.length - MAX_UNBACKED_NAMES} more` : ''}.`);
  return lines;
}

// ── Ports ────────────────────────────────────────────────────────────────────

function portLines(focus) {
  const ports = focus.ports || [];
  const issues = focus.interfaceIssues || [];
  if (focus.interface !== 'declared') return ['Interface: open (the sub-model is grouping only; it has declared no ports).'];
  const by = kind => ports.filter(p => p.port === kind).map(p => `${p.name}${p.units ? ` (${p.units})` : ''}`);
  const bits = [];
  if (by('in').length) bits.push(`inputs: ${by('in').join(', ')}`);
  if (by('out').length) bits.push(`outputs: ${by('out').join(', ')}`);
  if (by('flow').length) bits.push(`flow ports: ${by('flow').join(', ')}`);
  const lines = [`Interface: declared${bits.length ? ` — ${bits.join('; ')}` : ' with no ports yet'}.`];
  if (issues.length) {
    lines.push(`  Where the boundary is crossed without a port (${issues.length}):`);
    for (const i of issues.slice(0, MAX_ISSUES)) lines.push(`  - ${clip(i.message, 160)}`);
    if (issues.length > MAX_ISSUES) lines.push(`  …and ${issues.length - MAX_ISSUES} more.`);
  } else {
    lines.push('  Every crossing of its boundary goes through a declared port.');
  }
  return lines;
}

// ── Run status ───────────────────────────────────────────────────────────────

// One honest statement of whether a run exists, said once for every question.
export function runStatusText(model, run, { valuesIncluded }) {
  if (!run?.result?.timeSeries) {
    return 'Run status: the model has not been run in this session, so there are no run values, no loop shares and no goal results. If asked for them, say that the model needs to be run first (Run tab).';
  }
  const unit = (run.model || model).experimentDefaults?.timeUnit;
  const axis = run.result.timeAxis || [];
  const span = axis.length ? ` from ${timeLabel(axis[0], unit)} to ${timeLabel(axis[axis.length - 1], unit)}` : '';
  const stopped = run.result.meta?.stopped;
  const stop = stopped ? ` The run ended early at ${timeLabel(stopped.time, unit)} (${stopped.variable} reached ${formatNumber(stopped.value)}); nothing after that is simulated.` : '';
  const stale = run.current === false ? ' This run is of an earlier version of the model: the model has been edited since, so its numbers may not match the equations below.' : '';
  const scope = valuesIncluded
    ? ' Its results for this question are given below.'
    : ' No run values or loop shares are included for this question; do not state any numbers from the run, and say the Run tab, or a question about a named variable or sub-model, can give them.';
  return `Run status: the model has been run${span}.${stop}${stale}${scope}`;
}

// ── The block ────────────────────────────────────────────────────────────────

export function buildSubModelFacts(model, focus, run) {
  const members = focus.members || [];
  const memberIds = new Set(members.map(m => m.id));
  const out = [];
  out.push(`More facts about the sub-model ${focus.name}, worked out by the app. They add to the structure given above.`);
  out.push(runStatusText(model, run, { valuesIncluded: !!run?.result?.timeSeries }));
  out.push('');

  // Loops: the run's ranking when there is one, else (or as well) the structure.
  const loops = focus.loops || [];
  const reinforcing = loops.filter(l => l.type !== 'B').length;
  const balancing = loops.length - reinforcing;
  const structural = loopMixText(reinforcing, balancing) || 'none';
  let ranked = null;
  if (run?.result?.timeSeries) ranked = rankedLoopFacts(model, run, memberIds, structural);
  if (ranked?.lines) out.push(...ranked.lines);
  else if (ranked?.why) out.push(ranked.why);
  out.push(...structuralLoopLines(model, loops, { list: !ranked?.lines }));
  out.push('');

  if (run?.result?.timeSeries) {
    const { lines, notShown } = runValueLines(model, run, members);
    if (lines.length) {
      out.push('What the last run did to its members (constants are in the definitions below):');
      out.push(...lines.map(l => `  - ${l}`));
      if (notShown) out.push(`  …and ${notShown} more members not listed.`);
      out.push('');
    }
    const goals = goalLines(model, run, memberIds);
    if (goals.length) { out.push('Goals on its members in the last run:'); out.push(...goals); out.push(''); }
  }

  out.push('What each member is:');
  out.push(...definitionLines(model, members).map(l => `  - ${l}`));
  out.push('');
  out.push(...evidenceFacts(model, members));
  out.push('');
  out.push(...portLines(focus));
  return out.join('\n');
}

// ── Whole-model and variable questions ───────────────────────────────────────

const MAX_HEADLINES = 8;

// The few numbers that say how the run went: the modeller's headline figures,
// else their chosen outputs, else the stocks. Ranked and clipped.
function headlineMembers(model) {
  const all = [...(model.stocks || []).map(v => ({ v, kind: 'stock' })), ...(model.flows || []).map(v => ({ v, kind: 'flow' })), ...(model.auxiliaries || []).map(v => ({ v, kind: 'auxiliary' }))];
  const byId = new Map(all.map(e => [e.v.id, e]));
  const pick = ids => (ids || []).map(id => byId.get(id)).filter(Boolean);
  let chosen = pick(model.headlineOutputs);
  let label = 'Headline figures';
  if (!chosen.length && Array.isArray(model.experimentDefaults?.outputVariables)) { chosen = pick(outputsOf(model)); label = 'Chosen outputs'; }
  if (!chosen.length) { chosen = all.filter(e => e.kind === 'stock'); label = 'Stocks'; }
  return { label, members: chosen.map(({ v, kind }) => ({ id: v.id, kind, name: v.name, units: v.units })) };
}

function modelGoalLines(model, run) {
  const goals = (model.goals || []).filter(g => g && g.variableId);
  if (!goals.length) return [];
  return goalLines({ ...model, goals }, run, new Set(goals.map(g => g.variableId)));
}

// Facts for a question about the model as a whole: the loops that mattered in
// the last run, headline values, goal results and the run status. Returns the
// text and whether it holds a ranked loop list (so the structural sample can go).
// How the model is set up to run and what checks it carries. Both are part of
// the model, not of a run, so a question can be answered before anything has
// been run: "what is the time unit?", "how long does it run?", "does it have
// tests?". Results of the tests are not given; they belong to a run.
const MAX_TEST_LABELS = 8;
export function modelSettingsFacts(model) {
  const ed = model?.experimentDefaults || {};
  const real = ed.timeUnit && ed.timeUnit !== 'unitless' ? ed.timeUnit : '';
  const nameOfVar = id => [...(model?.stocks || []), ...(model?.flows || []), ...(model?.auxiliaries || []), ...(model?.constants || [])].find(v => v.id === id)?.name || id;
  const lines = [];
  lines.push(`Run settings: time unit ${real || 'unitless (no real time unit is set)'}, from ${ed.startTime ?? 0} to ${ed.stopTime ?? 100}, step (dt) ${ed.dt ?? 0.25}, ${ed.integrationMethod || 'rk4'} integration${ed.startDate && real ? `, calendar start ${ed.startDate}` : ''}${ed.warmupPeriod ? `, warm-up ${ed.warmupPeriod}` : ''}.`);
  if (ed.stopWhen && ed.stopWhen.variableId) lines.push(`The run ends early when ${nameOfVar(ed.stopWhen.variableId)} ${ed.stopWhen.operator} ${ed.stopWhen.threshold}.`);
  const tests = (model?.tests || []).filter(Boolean);
  lines.push(tests.length
    ? `Tests recorded in the model (${tests.length}): ${tests.slice(0, MAX_TEST_LABELS).map(t => t.label || t.id).join('; ')}${tests.length > MAX_TEST_LABELS ? `; …and ${tests.length - MAX_TEST_LABELS} more` : ''}. Whether they pass is shown on the Tests tab after a run and is not given here.`
    : 'The model records no tests.');
  return lines.join('\n');
}

export function buildModelFacts(model, loops, run) {
  const out = [];
  out.push('More facts about the model as a whole, worked out by the app. They add to the structure given above.');
  out.push(runStatusText(model, run, { valuesIncluded: !!run?.result?.timeSeries }));
  let rankedLoops = false;
  if (run?.result?.timeSeries) {
    out.push('');
    const reinforcing = (loops || []).filter(l => l.type !== 'B').length;
    const structural = loopMixText(reinforcing, (loops || []).length - reinforcing) || 'none';
    const ranked = rankedLoopFacts(model, run, null, structural);
    if (ranked.lines) { out.push(...ranked.lines); rankedLoops = true; } else out.push(ranked.why);
    const { label, members } = headlineMembers(model);
    const { lines, notShown } = runValueLines(model, run, members.slice(0, MAX_HEADLINES));
    if (lines.length) {
      out.push('');
      out.push(`${label} in the last run:`);
      out.push(...lines.map(l => `  - ${l}`));
      if (members.length > MAX_HEADLINES || notShown) out.push(`  …and ${Math.max(members.length - MAX_HEADLINES, 0) + notShown} more not listed; ask about one by name for its values.`);
    }
    const goals = modelGoalLines(model, run);
    if (goals.length) { out.push(''); out.push('Goals in the last run:'); out.push(...goals.slice(0, 12)); }
    out.push('');
    out.push('Only these run numbers are given. Do not state a run value for anything not listed here; say it can be asked about by name.');
  }
  return { text: out.join('\n'), rankedLoops };
}

// Facts for a question about one variable: its values in the last run (start,
// peak, end, trend), its goals and the loops through it with their shares. Its
// equation or value and description are already in the structure above.
export function buildVariableFacts(model, focus, run) {
  const member = { id: focus.id, kind: focus.kind, name: focus.name, units: focus.units };
  const out = [];
  out.push(`More facts about ${focus.name}, worked out by the app. They add to the structure given above.`);
  out.push(runStatusText(model, run, { valuesIncluded: !!run?.result?.timeSeries }));
  let rankedLoops = false;
  if (run?.result?.timeSeries) {
    out.push('');
    if (focus.kind === 'constant') {
      out.push(`${focus.name} is a constant: it does not change during a run (its value is given above).`);
    } else {
      const { lines } = runValueLines(model, run, [member]);
      if (lines.length) { out.push(`What the last run did to ${focus.name}:`); out.push(...lines.map(l => `  - ${l}`)); }
      else out.push(`${focus.name} was not recorded in the last run (it may not be one of its outputs), so its values are not available; say the Run tab can show it once it is an output.`);
    }
    const loops = focus.loops || [];
    const reinforcing = loops.filter(l => l.type !== 'B').length;
    const ranked = rankedLoopFacts(model, run, new Set([focus.id]), loopMixText(reinforcing, loops.length - reinforcing) || 'none', { subject: focus.name });
    out.push('');
    if (ranked.lines) { out.push(...ranked.lines); rankedLoops = true; } else out.push(ranked.why);
    const goals = goalLines(model, run, new Set([focus.id]));
    if (goals.length) { out.push(''); out.push(`Goals on ${focus.name} in the last run:`); out.push(...goals); }
  }
  return { text: out.join('\n'), rankedLoops };
}
