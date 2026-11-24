// 4I (FN-29): grounds every analysis prompt in the SAME deterministic
// findings the app's own panels already show — 4B's loops, leverage
// tiers, empirical fit, validator health, and goal/assertion outcomes,
// computed HERE (not re-derived by the LLM from a plain-text results
// summary), plus whatever of 4F's tornado ranking / 4G's loop dominance
// the caller already has computed. Pure — no React/DOM/Supabase, same
// contract as prompts.js itself.
//
// Before this, buildLoopAnalysisPrompt/buildSensitivityPrompt/
// buildNarrativePrompt/buildReportRecommendationsPrompt passed only
// modelSummary()/summariseResults() text — none received detectLoops,
// classifyModelLevers, compareEmpiricalData, validator output, or
// evaluateGoals, so the LLM had to re-derive loop structure (and could
// name loops that don't match the Loops panel) instead of explaining
// structure the app already knows for certain.

import { detectLoops } from '../engine/loops.js';
import { classifyModelLevers } from '../engine/leveragePoints.js';
import { compareEmpiricalData } from '../engine/compareData.js';
import { validateModel } from '../engine/validator.js';
import { evaluateGoals } from '../engine/goalsEvaluation.js';
import { loopAnalysisLimitWords } from '../engine/loopDominance.js';
import { summarizeDominance, loopDisplayName, loopNamer, relatedNamedLoops, relatedLoopsText, rankLoops, splitByImportance, unscoredReason, MATTERS_THRESHOLD } from '../engine/loopDominanceSummary.js';
import { timeLabel } from './resultsDigest.js';

// Long enough that a normal-sized model's full loop/goal/warning lists fit
// without truncation; short enough that a pathological model (hundreds of
// loops) can't blow the grounding block past a sane fraction of the
// prompt's own token budget. Mirrors the same "don't let one caller's edge
// case dominate the whole prompt" spirit summariseResults already applies
// per-series (it truncates nothing itself today, but stays small because a
// results summary is one line per variable, not per timestep).
const MAX_LIST = 20;
const MAX_ISSUES = 5; // validator errors/warnings — a short, actionable sample, not a full audit dump

function cappedList(arr, max = MAX_LIST) {
  if (!arr) return [];
  if (arr.length <= max) return arr;
  return [...arr.slice(0, max), `…and ${arr.length - max} more`];
}

function nameIndex(model) {
  const byId = new Map();
  for (const v of [...(model.stocks || []), ...(model.flows || []), ...(model.auxiliaries || []), ...(model.constants || [])]) {
    byId.set(v.id, v.name);
  }
  return byId;
}

const SHARE_SAMPLES = 8;
const TOP_LOOPS = 5;

// Loop dominance across the WHOLE run, not just its last step (an end-of-
// run share alone left the model unable to say which loop drove which
// phase): the phases in words, each scored loop's share of the run in
// charge, its share at ~8 evenly spaced times (top 5 + "other"), its share
// at the end, and the loops that can't be scored with the reason.
function describeDominance(dom, model) {
  const timeUnit = model.experimentDefaults?.timeUnit;
  const nameOf = loopNamer(dom.loops || [], model.loopNames);
  const label = l => `${nameOf(l)} (${l.id})`;
  const ranking = rankLoops(dom);
  const { scored, unscored } = ranking;
  // The loops listed are the ones that matter (in charge at some point, or
  // MATTERS_THRESHOLD of the behaviour at some point) — the same rule as the
  // Dominance page. The rest are counted, never listed one by one. A run
  // where no loop stands out lists them all.
  const split = splitByImportance(ranking);
  const listed = split.matters.length ? split.matters : scored;
  const minorCount = split.matters.length ? split.minor.length : 0;
  const top = scored.slice(0, TOP_LOOPS).map(e => e.loop.id);
  const n = dom.intervals.length;
  const step = Math.max(1, Math.floor((n - 1) / (SHARE_SAMPLES - 1)));
  const sampleIdx = [];
  for (let i = 0; i < n; i += step) sampleIdx.push(i);
  if (sampleIdx.at(-1) !== n - 1) sampleIdx.push(n - 1);
  const last = dom.intervals.at(-1);
  return {
    method: dom.method === 'full'
      ? 'full loop analysis (loops found by following the strongest links, scored through delays)'
      : 'quick loop analysis (discovered loops within the enumeration limit, scored link by link)',
    phases: summarizeDominance(dom, label, { timeLabel: v => timeLabel(v, timeUnit), moreHint: ' (see sharesOverTime)' }),
    omittedRankedLoops: Math.max(0, listed.length - MAX_LIST),
    omittedUnscoredLoops: Math.max(0, unscored.length - MAX_LIST),
    loops: listed.slice(0, MAX_LIST).map(e => ({
      id: e.loop.id, name: nameOf(e.loop), type: e.loop.type === 'R' ? 'reinforcing' : 'balancing', polarityUncertain: !!e.loop.polarityUncertain,
      ...(e.loop.runType ? { signFromRun: e.loop.runType === 'R' ? 'reinforcing' : 'balancing' } : {}),
      ...(relatedNamedLoops(e.loop, model.loopNames).length ? { relatedNamedLoops: relatedLoopsText(relatedNamedLoops(e.loop, model.loopNames)) } : {}),
      shareOfRunInCharge: e.dominantFraction,
      shareAtEnd: last?.shares.find(s => s.loopId === e.loop.id)?.share ?? null,
    })),
    sharesOverTime: sampleIdx.map(i => {
      const iv = dom.intervals[i];
      const row = { time: timeLabel(iv.time, timeUnit) };
      let other = iv.hiddenShare || 0;
      for (const { loopId, share } of iv.shares) {
        if (share == null) continue;
        if (top.includes(loopId)) row[loopId] = share; else other += share;
      }
      if (scored.length > TOP_LOOPS || other > 0) row.other = other;
      return row;
    }),
    minorLoops: {
      count: minorCount,
      rule: `never in charge and never ${Math.round(MATTERS_THRESHOLD * 100)}% or more of the behaviour; counted under "other" in sharesOverTime`,
    },
    // Said out loud so an answer never reads as complete when it is not.
    loopCount: { total: dom.totalLoops ?? dom.loops.length, notShown: dom.loopsNotShown || 0, enumerationTruncated: !!dom.enumerationTruncated },
    unscoredLoops: unscored.slice(0, MAX_LIST).map(e => ({ id: e.loop.id, name: nameOf(e.loop), why: unscoredReason(e.loop) })),
  };
}

// buildAnalysisGrounding(model, result, extras) → a compact,
// JSON-serializable object.
//
// extras: { loopDominance?, sensitivityRanking? } — both OPTIONAL,
// pre-computed by the caller (computeLoopDominance / rankParameterSensitivity
// respectively) when available. Neither is computed here: loop dominance
// needs a specific completed result and is meaningful per-run, tornado
// ranking needs a specific Monte Carlo sweep's draws — both are call-site-
// specific enough (and expensive enough to recompute blindly on every
// prompt build) that the caller passes them in only when it already has
// them. When absent, the grounding block says so explicitly rather than
// silently omitting the field — "not computed for this run" and "no data
// attached" are different facts than "field doesn't exist", and the
// instruction wrapping this block (see groundingBlockText) tells the model
// not to invent a value for either case.
export function buildAnalysisGrounding(model, result, extras = {}) {
  const names = nameIndex(model);

  const catalogue = detectLoops(model || {});
  const structuralLoops = [...catalogue.reinforcing, ...catalogue.balancing];
  const describeLoop = l => ({
    id: l.id, stableId: l.stableId, type: l.type, polarityUncertain: !!l.polarityUncertain,
    name: loopDisplayName({ ...l, nodeNames: l.nodeNames || (l.nodeIds || []).map(id => names.get(id) || id) }, model.loopNames),
    members: l.nodeNames || (l.nodeIds || []).map(id => names.get(id) || id),
  });
  // Author names come first for explanation, never as an importance ranking.
  structuralLoops.sort((a, b) => Number(!!model.loopNames?.[b.stableId]) - Number(!!model.loopNames?.[a.stableId]));
  let loops = cappedList(structuralLoops).map(l => typeof l === 'string' ? l : describeLoop(l));
  const loopCatalogue = {
    discovered: structuralLoops.length, enumerationTruncated: !!catalogue.truncated,
    countMeaning: catalogue.truncated ? 'Lower bound: enumeration reached its limit.' : 'Structural cycles discovered; not independent mechanisms or a run importance ranking.',
    selection: 'Bounded structural sample; saved names first. Not ranked by importance.',
  };

  let loopDominance = 'Not computed for this run.';
  if (extras.loopDominance) {
    const dom = extras.loopDominance;
    if (dom.unsupported) loopDominance = `Not available (${dom.unsupported}${dom.unsupportedReason ? `: ${dom.unsupportedReason}` : ''} model).`;
    else if (dom.tooComplex) loopDominance = `Not available: ${loopAnalysisLimitWords(dom.tooComplex)}`;
    else if (dom.loops.length === 0) loopDominance = 'No feedback loops to rank.';
    else {
      loopDominance = describeDominance(dom, model);
      // The loops listed are the ones the dominance analysis scored, in its
      // ranking. Its ids are its own: a full loop analysis numbers the loops
      // it found ("R1" there is not the Loops panel's R1), and a subscripted
      // model's loops run per element — so detectLoops' first 20 would hand
      // the AI ids that don't match the shares it is told about.
      const byId = new Map(dom.loops.map(l => [l.id, l]));
      const selected = [...loopDominance.loops, ...loopDominance.unscoredLoops].map(l => byId.get(l.id));
      loops = cappedList(selected).map(l => typeof l === 'string' ? l : describeLoop(l));
    }
  }

  const { delays, ...otherTiers } = classifyModelLevers(model).tiers;
  // "delays: {count: 0}" read as "this model has no delays" even when its
  // equations are full of SMOOTH/DELAY — it only counts links drawn with a
  // delay marker. Both counts, labelled for what they are.
  const delayFunctionCount = [...(model.flows || []), ...(model.auxiliaries || [])]
    .filter(v => /\b(DELAY\w*|SMOOTH\w*)\s*\(/i.test(v.equation || '')).length;
  const leverageTiers = {
    ...otherTiers,
    delays: { causalLinksMarkedAsDelayed: delays.count, causalLinksTotal: delays.total, variablesUsingDelayOrSmoothFunctions: delayFunctionCount },
  };

  let fit = 'No simulation result to compare against empirical data.';
  if (result) {
    const cmp = compareEmpiricalData(model, result);
    fit = cmp.summary
      ? { summary: cmp.summary, perTarget: cappedList(cmp.comparisons).map(c => (typeof c === 'string' ? c : { name: c.name, rmse: c.rmse, mae: c.mae, mape: c.mape, r2: c.r2 })) }
      : 'No empirical data attached to this model.';
  }

  const validation = validateModel(model);
  const validationSummary = {
    errorCount: validation.errors.length,
    warningCount: validation.warnings.length,
    errors: cappedList(validation.errors, MAX_ISSUES),
    warnings: cappedList(validation.warnings, MAX_ISSUES),
  };

  let goals = 'No goals defined.';
  if ((model.goals || []).length > 0) {
    goals = result
      ? cappedList(evaluateGoals(model.goals, result, model)).map(g => (typeof g === 'string' ? g : {
          label: g.label, metric: g.metric, pass: g.pass, evaluated: g.evaluated, actual: g.actual,
          ...(g.violatedAt != null ? { violatedAt: g.violatedAt, violatedElement: g.violatedElement } : {}),
        }))
      : 'Goals defined but no simulation result to evaluate them against.';
  }

  let sensitivityRanking = 'Not computed for this run.';
  if (extras.sensitivityRanking) {
    sensitivityRanking = extras.sensitivityRanking.length === 0
      ? 'Ranking unavailable (too few surviving runs to correlate).'
      : cappedList(extras.sensitivityRanking).map(r => (typeof r === 'string' ? r : { name: r.name, rho: r.rho, n: r.n }));
  }

  return {
    loops, loopCatalogue, loopDominance, leverageTiers, fit, validation: validationSummary, goals, sensitivityRanking,
    // A run the model ended itself (experimentDefaults.stopWhen) has no data
    // past the stop. Stated as its own fact so an answer can say what ended
    // the run, and cannot treat the configured horizon as the run's length.
    runStopped: result?.meta?.stopped
      ? {
          time: result.meta.stopped.time,
          variable: result.meta.stopped.variable,
          operator: result.meta.stopped.operator,
          threshold: result.meta.stopped.threshold,
          value: result.meta.stopped.value,
          note: 'The run ended early under the model\'s own stop rule; nothing after this point is simulated.',
        }
      : null,
  };
}

// 3 significant figures in the JSON too — "rmse": 12.3456789 invites the
// model to quote spurious precision back.
function roundNumbers(_key, value) {
  return typeof value === 'number' && Number.isFinite(value) && !Number.isInteger(value) ? Number(value.toPrecision(3)) : value;
}

// Every analysis prompt embeds the grounding block with this SAME framing —
// the instruction that turns "here's some more data" into "explain these
// already-computed findings, don't re-derive or re-guess them".
export function groundingBlockText(grounding) {
  return `Loop context: use saved names when supplied. Structural samples are not importance rankings. Truncated counts are lower bounds; named, unscored and omitted loops must not be assumed dominant or negligible. Dominance claims require this run's computed shares and phases. A changing signed contribution alone does not invalidate structural polarity.
Deterministic analysis (already computed by the app — explain and interpret these findings; do NOT re-derive model structure, re-guess a metric already given here, or invent a value for a field that says data isn't available):
${JSON.stringify(grounding, roundNumbers, 2)}`;
}
