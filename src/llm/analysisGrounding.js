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

  const { reinforcing, balancing } = detectLoops(model || {});
  const loops = cappedList([...reinforcing, ...balancing]).map(l => (
    typeof l === 'string' ? l : { id: l.id, type: l.type, members: l.nodeIds.map(id => names.get(id) || id) }
  ));

  let loopDominance = 'Not computed for this run.';
  if (extras.loopDominance) {
    const dom = extras.loopDominance;
    if (dom.unsupported) loopDominance = `Not available (${dom.unsupported} model).`;
    else if (dom.loops.length === 0) loopDominance = 'No feedback loops to rank.';
    else {
      const last = dom.intervals.at(-1);
      loopDominance = dom.loops.map(l => ({ id: l.id, currentShare: last?.shares.find(s => s.loopId === l.id)?.share ?? null }));
    }
  }

  const leverageTiers = classifyModelLevers(model).tiers;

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

  return { loops, loopDominance, leverageTiers, fit, validation: validationSummary, goals, sensitivityRanking };
}

// Every analysis prompt embeds the grounding block with this SAME framing —
// the instruction that turns "here's some more data" into "explain these
// already-computed findings, don't re-derive or re-guess them".
export function groundingBlockText(grounding) {
  return `Deterministic analysis (already computed by the app — explain and interpret these findings; do NOT re-derive model structure, re-guess a metric already given here, or invent a value for a field that says data isn't available):
${JSON.stringify(grounding, null, 2)}`;
}
