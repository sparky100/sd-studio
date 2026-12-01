// The Loop MCP's review tools — analyses Loop already has, exposed so an
// agent can review a model rather than only build one:
//
//   documentModel        — the model documentation (Design → Documentation)
//   diffModels           — what changed between two versions of a model
//   extremeConditions    — the extreme-conditions test battery
//   monteCarlo           — uncertainty bands from sampled parameters
//   checkUnits           — the units findings on their own
//   evidenceCoverage     — what backs each element, and what nothing backs
//
// Each one is the app's own code (src/reports, src/engine, src/ui's pure
// helpers); this file only gathers inputs and words the answer. Plain
// functions, no MCP, so tests/mcp exercises them directly.

import { buildModelDocumentation, modelDocumentationMarkdown } from '../../src/reports/modelDocumentation.js';
import { robustnessFor } from '../../src/reports/robustnessSummary.js';
import { diffModels as structuralDiff } from '../../src/ui/ai-designer/describeHelpers.js';
import { buildExtremeConditionsRuns, buildSubModelExtremeConditionsRuns, analyzeExtremeConditionsResults } from '../../src/engine/extremeConditions.js';
import { buildMonteCarloRuns } from '../../src/engine/monteCarlo.js';
import { rankParameterSensitivity } from '../../src/engine/sensitivityRanking.js';
import { runBatch } from '../../src/engine/batchRun.js';
import { listOverridableVariables } from '../../src/engine/applyOverrides.js';
import { evaluateGoals } from '../../src/engine/goalsEvaluation.js';
import { validateModel } from '../../src/engine/validator.js';
import { parseUnitString, UNKNOWN } from '../../src/engine/units.js';
import { detectLoops } from '../../src/engine/loops.js';
import { formatNumber as fmt, timeLabel } from '../../src/llm/resultsDigest.js';
import {
  ToolError, resolveSubModel, modelFrom, normaliseModelInput, noteNewerFormat, validationReport, notRun, asJson, runConfig, runOnce,
  guardTotalSteps, pickOutputs, outputElements, MAX_ELEMENT_BLOCKS, goalLabel, table, findSettable, resolveInFolder,
} from './tools.js';
import { whatWouldBeLost } from './edit.js';
import { readFile } from 'node:fs/promises';

// ── Documentation ──────────────────────────────────────────────────────────

export async function documentModel(args, folder) {
  const model = await modelFrom(args, folder);
  return modelDocumentationMarkdown(buildModelDocumentation(model, { robustness: documentationRobustness(model) }));
}

// The documentation is written from the model alone, so its Robustness line
// comes from one run at the model's own settings. A run that cannot be made
// (too many steps, a model that blows up) leaves the line out rather than
// failing the whole document.
function documentationRobustness(model) {
  try {
    return robustnessFor(model, runOnce(model, runConfig(model, {})));
  } catch {
    return null;
  }
}

// ── What changed ───────────────────────────────────────────────────────────

// A version given as a file name in the folder, or as a model object.
async function versionFrom(value, folder, label) {
  if (value == null) throw new ToolError(`Give \`${label}\`: a model file name or a model JSON object.`);
  if (typeof value === 'string' && !value.trim().startsWith('{')) {
    const full = resolveInFolder(folder, value);
    try { return noteNewerFormat(normaliseModelInput(await readFile(full, 'utf8'))); }
    catch { throw new ToolError(`There's no model called "${value}" in ${folder}.`); }
  }
  return noteNewerFormat(normaliseModelInput(value));
}

const RUN_KEYS = ['startTime', 'stopTime', 'dt', 'savePer', 'timeUnit', 'startDate', 'integrationMethod', 'seed'];

export function modelChanges(before, after) {
  const diff = structuralDiff(before, after);
  const lines = [];
  for (const k of diff.kinds) {
    if (!k.added.length && !k.changed.length && !k.removed.length) continue;
    lines.push(`${k.label}:`);
    if (k.added.length) lines.push(`  added: ${k.added.join(', ')}`);
    for (const c of k.changed) lines.push(`  changed: ${c.name} — ${c.what.join(', ')}`);
    if (k.removed.length) lines.push(`  removed: ${k.removed.join(', ')}`);
  }
  const ea = before.experimentDefaults || {};
  const eb = after.experimentDefaults || {};
  const runChanges = RUN_KEYS.filter(k => JSON.stringify(ea[k] ?? null) !== JSON.stringify(eb[k] ?? null))
    .map(k => `${k} ${ea[k] ?? '(unset)'} → ${eb[k] ?? '(unset)'}`);
  if (runChanges.length) lines.push(`Run settings: ${runChanges.join(', ')}`);
  const count = key => [(before[key] || []).length, (after[key] || []).length];
  for (const [key, label] of [['causalLinks', 'causal links'], ['goals', 'goals'], ['tests', 'model tests'], ['evidence', 'evidence records'], ['assumptions', 'assumptions']]) {
    const [a, b] = count(key);
    // A decrease is reported under "Lost" below; here only additions.
    if (b > a) lines.push(`${label[0].toUpperCase()}${label.slice(1)}: ${a} → ${b}`);
  }
  const lost = whatWouldBeLost(before, after);
  return { diff, lines, lost };
}

export async function diffModels(args, folder) {
  const before = await versionFrom(args.before, folder, 'before');
  const after = await versionFrom(args.after, folder, 'after');
  const { diff, lines, lost } = modelChanges(before, after);
  const t = diff.totals;
  const head = lines.length
    ? `${t.added} added, ${t.changed} changed, ${t.removed} removed (variables, table functions, subscripts and sub-models).`
    : 'No differences in the model’s structure, values or run settings.';
  const out = [head, ...(lines.length ? ['', ...lines] : [])];
  if (lost.length) out.push('', `Lost in the newer version: ${lost.join(', ')}. If that was not intended, the content is still in the older version.`);
  return out.join('\n');
}

// ── Extreme conditions ─────────────────────────────────────────────────────

const MAX_EXTREME_CONSTANTS = 15;

function constantsToTest(model, names) {
  const all = listOverridableVariables(model).filter(v => v.kind === 'constant');
  if (Array.isArray(names) && names.length) {
    return names.map(n => {
      const v = findSettable(model, n);
      if (v.kind !== 'constant') throw new ToolError(`"${v.name}" is a stock's starting value, not a constant. The extreme-conditions test pushes constants.`);
      return v;
    });
  }
  return all;
}

// The same battery on one sub-model run on its own (ADR-042): each input
// port pushed to zero and to an extreme while the others stay at their base
// drivers (a constant source at its value, else 0).
function subModelExtremeConditions(args, model) {
  const sm = resolveSubModel(model, args.subModelId);
  const built = buildSubModelExtremeConditionsRuns(model, sm.id, {}, null);
  if (!built.ok) throw new ToolError(built.message);
  if (built.runs.length === 0) return `${sm.name} has no input ports to push: it reads nothing from outside.`;
  if (built.cases.length / 2 > MAX_EXTREME_CONSTANTS) {
    throw new ToolError(`${sm.name} has ${built.cases.length / 2} input ports — test up to ${MAX_EXTREME_CONSTANTS} at a time.`);
  }
  guardTotalSteps(model, {}, built.runs.length);
  const rows = analyzeExtremeConditionsResults(built.cases, runBatch(built.runs)).map(c => {
    const verdict = c.error ? 'did not run' : c.nonFinite ? 'blew up (NaN or infinite values)' : c.nonNegativeViolation ? 'a protected stock hit zero' : 'ran cleanly';
    return { ...c, verdict, problem: !!(c.error || c.nonFinite || c.nonNegativeViolation) };
  });
  const problems = rows.filter(r => r.problem);
  if (args.format === 'json') {
    return asJson({
      ok: true,
      model: { name: model.name || 'model' },
      subModel: sm.name,
      cases: rows.map(r => ({ input: r.variableName, edge: r.edge, value: r.value, error: r.error, nonFinite: r.nonFinite, nonNegativeViolation: r.nonNegativeViolation })),
      problems: problems.length,
      unbound: built.unbound,
    });
  }
  const lines = [
    `Extreme conditions for ${sm.name} on its own: each input port pushed to zero and to an extreme (10× the value it is held at, else 1) while the others stay at their base values. A sound sub-model behaves sensibly at the edges even where the value is implausible.`,
    '',
    table(['Input', 'Pushed to', 'Result'], rows.map(r => [r.variableName, `${r.edge} (${fmt(r.value)})`, r.verdict])),
    '',
    ...rows.filter(r => r.error).map(r => `- ${r.variableName} = ${fmt(r.value)} did not run: ${r.error}`),
    ...(rows.some(r => r.error) ? [''] : []),
    ...(built.unbound.length ? [`It still reads ${built.unbound.join(', ')} from outside without an input port, so the runs above cannot be trusted until those are ports.`, ''] : []),
    problems.length
      ? `${problems.length} of ${rows.length} cases need a look. A blow-up usually means a division that can reach zero, or a stock with no limit on its outflow.`
      : `All ${rows.length} cases ran cleanly.`,
    'This does not test the whole model: feedback across the boundary is not exercised, so run loop_extreme_conditions without subModelId as well.',
  ];
  return lines.join('\n');
}

export async function extremeConditions(args, folder) {
  const model = await modelFrom(args, folder);
  const validation = validationReport(model);
  if (validation.errors.length) return notRun(args, model, validation);
  if (args.subModelId) return subModelExtremeConditions(args, model);
  const vars = constantsToTest(model, args.constants);
  if (vars.length === 0) return 'This model has no constants to push to extremes.';
  if (vars.length > MAX_EXTREME_CONSTANTS) {
    throw new ToolError(`This model has ${vars.length} constants — test up to ${MAX_EXTREME_CONSTANTS} at a time. Pass \`constants\` to choose which (the ones you are least sure of, or that drive the key loops).`);
  }
  const config = runConfig(model, args);
  const { runs, cases } = buildExtremeConditionsRuns(model, config, vars);
  guardTotalSteps(model, config, runs.length);
  const analysed = analyzeExtremeConditionsResults(cases, runBatch(runs));
  const rows = analysed.map(c => {
    const goals = c.result ? evaluateGoals(model.goals || [], c.result, model) : [];
    const missed = goals.filter(g => g.evaluated && !g.pass).map(g => goalLabel(g));
    const verdict = c.error ? 'did not run' : c.nonFinite ? 'blew up (NaN or infinite values)' : c.nonNegativeViolation ? 'a protected stock hit zero' : 'ran cleanly';
    return { ...c, verdict, missed, problem: !!(c.error || c.nonFinite || c.nonNegativeViolation) };
  });
  if (args.format === 'json') {
    return asJson({
      ok: true,
      model: { name: model.name || 'model' },
      cases: rows.map(r => ({ constant: r.variableName, edge: r.edge, value: r.value, error: r.error, nonFinite: r.nonFinite, nonNegativeViolation: r.nonNegativeViolation, goalsMissed: r.missed })),
      problems: rows.filter(r => r.problem).length,
    });
  }
  const problems = rows.filter(r => r.problem);
  const lines = [
    `Extreme conditions for "${model.name || 'model'}": each constant pushed to zero and to an extreme (its own max, else 10× its value). A sound model behaves sensibly at the edges even where the value is implausible; a run that blows up is a finding about the structure.`,
    '',
    table(['Constant', 'Pushed to', 'Result', 'Goals missed'], rows.map(r => [r.variableName, `${r.edge} (${fmt(r.value)})`, r.verdict, r.missed.length ? r.missed.join('; ') : '—'])),
    '',
    ...rows.filter(r => r.error).map(r => `- ${r.variableName} = ${fmt(r.value)} did not run: ${r.error}`),
    ...(rows.some(r => r.error) ? [''] : []),
    problems.length
      ? `${problems.length} of ${rows.length} cases need a look. A blow-up usually means a division that can reach zero, or a stock with no limit on its outflow; a protected stock hitting zero means its outflow doesn’t slow as it empties.`
      : `All ${rows.length} cases ran cleanly.`,
  ];
  return lines.join('\n');
}

// ── Monte Carlo ────────────────────────────────────────────────────────────

export const MAX_MONTE_CARLO_RUNS = 200;
const KINDS = {
  uniform: ['min', 'max'],
  normal: ['mean', 'stddev'],
  triangular: ['min', 'mode', 'max'],
  lognormal: ['mu', 'sigma'],
};

// A parameter as the caller gave it: { name, distribution? }. With no
// distribution, a uniform ±spread% around the current value.
function paramSpec(model, p, spread) {
  const v = findSettable(model, typeof p === 'string' ? p : p?.name);
  const given = typeof p === 'object' ? p.distribution : null;
  let distribution;
  if (given) {
    const fields = KINDS[given.kind];
    if (!fields) throw new ToolError(`Distribution kind must be one of ${Object.keys(KINDS).join(', ')} (got ${JSON.stringify(given.kind)}).`);
    distribution = { kind: given.kind };
    for (const f of fields) {
      const n = Number(given[f]);
      if (!Number.isFinite(n)) throw new ToolError(`A ${given.kind} distribution for "${v.name}" needs ${fields.join(', ')} (missing or not a number: ${f}).`);
      distribution[f] = n;
    }
  } else {
    const base = Number(v.value) || 0;
    const half = base === 0 ? 1 : Math.abs(base) * spread;
    distribution = { kind: 'uniform', min: base - half, max: base + half };
  }
  return { id: v.id, name: v.name, distribution };
}

function describeDistribution(d) {
  if (d.kind === 'uniform') return `uniform ${fmt(d.min)}–${fmt(d.max)}`;
  if (d.kind === 'normal') return `normal, mean ${fmt(d.mean)}, sd ${fmt(d.stddev)}`;
  if (d.kind === 'triangular') return `triangular ${fmt(d.min)} / ${fmt(d.mode)} / ${fmt(d.max)}`;
  return `lognormal, μ ${fmt(d.mu)}, σ ${fmt(d.sigma)}`;
}

function percentile(sorted, p) {
  if (!sorted.length) return null;
  const rank = (p / 100) * (sorted.length - 1);
  const lo = Math.floor(rank);
  const hi = Math.ceil(rank);
  return lo === hi ? sorted[lo] : sorted[lo] + (rank - lo) * (sorted[hi] - sorted[lo]);
}

export async function monteCarlo(args, folder) {
  const model = await modelFrom(args, folder);
  const validation = validationReport(model);
  if (validation.errors.length) return notRun(args, model, validation);
  if (!Array.isArray(args.parameters) || !args.parameters.length) {
    throw new ToolError('Give `parameters`: the constants you are unsure of, by name — e.g. ["word_of_mouth"] or [{ "name": "word_of_mouth", "distribution": { "kind": "triangular", "min": 0.05, "mode": 0.1, "max": 0.2 } }].');
  }
  const nRuns = Math.max(10, Math.min(MAX_MONTE_CARLO_RUNS, Math.round(Number(args.runs) || 100)));
  const spread = args.spread != null ? Math.max(0.01, Math.min(1, Number(args.spread) / 100)) : 0.2;
  const specs = args.parameters.map(p => paramSpec(model, p, spread));
  const config = runConfig(model, args);
  guardTotalSteps(model, config, nRuns);
  const seed = Number.isFinite(Number(args.seed)) ? Number(args.seed) : 1;
  // ADR-049: with stochastic terms on, each run's noise differs by default.
  const stochastic = !!(config.stochasticTerms ?? model.experimentDefaults?.stochasticTerms);
  const noise = stochastic ? (args.noise === 'same' ? 'same' : 'per-run') : null;
  const { runs, draws } = buildMonteCarloRuns(specs, model, config, nRuns, seed, { sampling: args.sampling === 'independent' ? 'independent' : 'lhs', noise: noise || 'same' });
  const results = runBatch(runs);
  const ok = results.filter(r => r.result);
  const outputs = pickOutputs(model, args.outputs);
  const unit = model.experimentDefaults?.timeUnit;

  const summary = outputs.map(o => {
    const blocks = outputElements(model, ok, o.id);
    const shown = blocks.length
      ? blocks.slice(0, MAX_ELEMENT_BLOCKS)
      : [{ element: null, label: o.name, units: o.units, series: [], stats: [] }];
    const bands = shown.map(el => {
      const ends = el.series.map(vals => vals?.at(-1)).filter(Number.isFinite).sort((a, b) => a - b);
      const peaks = el.series.map(vals => (vals ? vals.reduce((a, b) => Math.max(a, b), -Infinity) : NaN)).filter(Number.isFinite).sort((a, b) => a - b);
      // Each element's own rank: a driver of one segment's end value need not
      // drive another's, and a subscripted output has no single end value.
      const drivers = rankParameterSensitivity(specs, draws, results, o.id, 'final', el.element).filter(d => Number.isFinite(d.rho)).slice(0, 3);
      return {
        element: el.element, label: el.label, units: el.units,
        end: { p5: percentile(ends, 5), p50: percentile(ends, 50), p95: percentile(ends, 95) },
        peak: { p5: percentile(peaks, 5), p50: percentile(peaks, 50), p95: percentile(peaks, 95) },
        drivers: drivers.map(d => ({ name: d.name, rho: d.rho })),
      };
    });
    if (blocks.length === 0 || bands[0]?.element === null) {
      // A scalar (or a variable the run did not record) keeps the old shape.
      const b = bands[0];
      return { bands, json: { id: o.id, name: o.name, units: o.units || null, end: b.end, peak: b.peak, drivers: b.drivers } };
    }
    return {
      bands,
      json: {
        id: o.id, name: o.name, units: o.units || null, subscripted: true,
        // No single end value exists across elements, so the whole-variable
        // fields are null and the numbers live under `elements`.
        end: null, peak: null, drivers: [],
        elements: bands.map(b => ({ element: b.element, label: b.label, end: b.end, peak: b.peak, drivers: b.drivers })),
        elementsNotShown: blocks.length - shown.length,
      },
    };
  });
  const evals = ok.map(r => evaluateGoals(model.goals || [], r.result, model));
  const goals = (model.goals || []).map((g, i) => ({
    label: goalLabel(g),
    met: evals.filter(e => e[i]?.evaluated && e[i].pass).length,
    of: ok.length,
  }));

  if (args.format === 'json') {
    return asJson({
      ok: true, model: { name: model.name || 'model' }, runs: nRuns, succeeded: ok.length, seed,
      sampling: args.sampling === 'independent' ? 'independent' : 'lhs',
      noise,
      parameters: specs.map(s => ({ name: s.name, distribution: s.distribution })),
      outputs: summary.map(s => s.json), goals,
    });
  }
  const lines = [
    `Monte Carlo: ${nRuns} runs of "${model.name || 'model'}" to ${timeLabel(ok[0]?.result.timeAxis.at(-1) ?? 0, unit)}, ${args.sampling === 'independent' ? 'independent' : 'Latin hypercube'} sampling, seed ${seed}${noise === 'per-run' ? ', random noise varied between runs' : noise === 'same' ? ', the same random noise in every run' : ''}${ok.length < nRuns ? ` — ${nRuns - ok.length} runs failed and are left out` : ''}.`,
    'Parameters:', ...specs.map(s => `- ${s.name}: ${describeDistribution(s.distribution)}`),
  ];
  for (const o of summary) {
    for (const b of o.bands) {
      lines.push('', `${b.label}${b.units ? ` (${b.units})` : ''}: end value ${fmt(b.end.p50)} (90% of runs between ${fmt(b.end.p5)} and ${fmt(b.end.p95)}); peak ${fmt(b.peak.p50)} (${fmt(b.peak.p5)}–${fmt(b.peak.p95)}).`);
      if (b.drivers.length) lines.push(`  Most influential on the end value: ${b.drivers.map(d => `${d.name} (ρ ${d.rho.toFixed(2)})`).join(', ')}.`);
    }
    const notShown = o.json.elementsNotShown || 0;
    if (notShown) lines.push(`(${notShown} more element${notShown === 1 ? '' : 's'} of ${o.json.name} not shown.)`);
  }
  if (goals.length) lines.push('', 'Goals met:', ...goals.map(g => `- ${g.label}: ${g.met} of ${g.of} runs (${Math.round((100 * g.met) / Math.max(1, g.of))}%)`));
  lines.push('', 'The bands show what the stated uncertainty implies, not what is likely: they are only as good as the distributions given.');
  return lines.join('\n');
}

// ── Units ──────────────────────────────────────────────────────────────────

const UNITS_WARNING = /unit|dimension|scale|per time/i;

export async function checkUnits(args, folder) {
  const model = await modelFrom(args, folder);
  const { warnings } = validateModel(model);
  const findings = warnings.filter(w => UNITS_WARNING.test(w));
  const vars = ['stocks', 'flows', 'auxiliaries', 'constants'].flatMap(k => model[k] || []);
  const missing = vars.filter(v => !String(v.units || '').trim()).map(v => v.name);
  const unreadable = vars.filter(v => String(v.units || '').trim() && parseUnitString(v.units) === UNKNOWN).map(v => `${v.name} ("${v.units}")`);
  if (args.format === 'json') return asJson({ ok: true, findings, missingUnits: missing, unreadableUnits: unreadable });
  const lines = [];
  lines.push(findings.length ? `${findings.length} units finding${findings.length === 1 ? '' : 's'}:` : 'No units mismatches found.');
  lines.push(...findings.map(f => `- ${f}`));
  if (missing.length) lines.push('', `No units set (${missing.length}): ${missing.slice(0, 30).join(', ')}${missing.length > 30 ? ', …' : ''}. These cannot be checked.`);
  if (unreadable.length) lines.push('', `Units that could not be read (${unreadable.length}): ${unreadable.slice(0, 20).join(', ')}. Write them as symbols joined by * and /, e.g. people/year.`);
  lines.push('', 'Units are checked by dimension and scale for registered units (people/month vs people/year is a factor of 12); unregistered units are compared by exact symbol.');
  return lines.join('\n');
}

// ── Evidence coverage ──────────────────────────────────────────────────────

const SINGULAR = { Stocks: 'stock', Flows: 'flow', Auxiliaries: 'auxiliary', Constants: 'constant', 'Causal links': 'causal link', 'Reference modes': 'reference mode' };

// An assumption is weak backing when it is contested or held with less than
// this confidence (0–1).
const WEAK_CONFIDENCE = 0.5;

const COVERAGE_KINDS = [
  ['stocks', 'stock', 'Stocks'],
  ['flows', 'flow', 'Flows'],
  ['auxiliaries', 'variable', 'Auxiliaries'],
  ['constants', 'variable', 'Constants'],
];

// Every element that evidence or an assumption can back — the variables,
// the causal links and the reference modes — with the records that back it
// (model.backingLinks, ADR-017): "evidenced" if any is evidence, "assumed"
// if only assumptions, "unbacked" if none. Assumption-only backing that is
// contested or low-confidence is "weak". Plain function over the model, so
// tests/mcp checks it directly.
export function evidenceCoverageData(model) {
  const evidence = new Map((model.evidence || []).map(r => [r.id, r]));
  const assumptions = new Map((model.assumptions || []).map(r => [r.id, r]));
  const links = model.backingLinks || [];
  const nameOf = new Map(COVERAGE_KINDS.flatMap(([list]) => (model[list] || []).map(v => [v.id, v.name])));
  const usedRecords = new Set();

  const { reinforcing = [], balancing = [] } = detectLoops(model);
  const loopsPerLink = {};
  for (const loop of [...reinforcing, ...balancing]) for (const id of loop.linkIds || []) loopsPerLink[id] = (loopsPerLink[id] || 0) + 1;

  const entry = (kind, label, targetType, target, extra = {}) => {
    const backing = links.filter(b => b.targetType === targetType && b.targetId === target.id);
    const records = [];
    for (const b of backing) {
      const rec = b.recordType === 'evidence' ? evidence.get(b.recordId) : assumptions.get(b.recordId);
      if (!rec) continue;
      usedRecords.add(`${b.recordType}|${rec.id}`);
      records.push(b.recordType === 'evidence'
        ? { type: 'evidence', id: rec.id, kind: rec.type || '', text: rec.description || '', source: rec.source || '', strength: rec.strength ?? null }
        : { type: 'assumption', id: rec.id, text: rec.text || '', contested: !!rec.contested, confidence: rec.confidence ?? null });
    }
    const evidenced = records.some(r => r.type === 'evidence');
    const status = evidenced ? 'evidenced' : records.length ? 'assumed' : 'unbacked';
    const weak = status === 'assumed' && records.every(r => r.contested || (r.confidence != null && r.confidence < WEAK_CONFIDENCE));
    return { kind, name: label, id: target.id, status, weak, records, ...extra };
  };

  const elements = [];
  for (const [list, targetType, kind] of COVERAGE_KINDS) {
    for (const v of model[list] || []) elements.push(entry(kind, v.name, targetType, v));
  }
  for (const l of model.causalLinks || []) {
    const label = `${nameOf.get(l.fromId) ?? l.fromId} -> ${nameOf.get(l.toId) ?? l.toId}`;
    elements.push(entry('Causal links', label, 'causal_link', l, { loops: loopsPerLink[l.id] || 0 }));
  }
  for (const r of model.referenceModes || []) {
    elements.push(entry('Reference modes', r.description || r.id, 'reference_mode', r));
  }

  const count = status => elements.filter(e => e.status === status).length;
  const unlinked = [
    ...[...evidence.values()].filter(r => !usedRecords.has(`evidence|${r.id}`)).map(r => ({ type: 'evidence', id: r.id, text: r.description || '' })),
    ...[...assumptions.values()].filter(r => !usedRecords.has(`assumption|${r.id}`)).map(r => ({ type: 'assumption', id: r.id, text: r.text || '' })),
  ];
  return {
    ok: true,
    total: elements.length,
    evidenced: count('evidenced'),
    assumed: count('assumed'),
    unbacked: count('unbacked'),
    weak: elements.filter(e => e.weak).length,
    elements,
    unlinkedRecords: unlinked,
  };
}

export async function evidenceCoverage(args, folder) {
  const model = await modelFrom(args, folder);
  const data = evidenceCoverageData(model);
  if (args.format === 'json') return asJson(data);
  if (data.total === 0) return 'The model has nothing to back yet: no stocks, flows, variables, causal links or reference modes.';
  const backed = data.evidenced + data.assumed;
  const lines = [`${backed} of ${data.total} backed: ${data.evidenced} by evidence, ${data.assumed} by assumptions only. ${data.unbacked} unbacked.`];
  const byKind = [...new Set(data.elements.map(e => e.kind))].map(kind => {
    const es = data.elements.filter(e => e.kind === kind);
    const n = st => es.filter(e => e.status === st).length;
    return [kind, es.length, n('evidenced'), n('assumed'), n('unbacked')];
  });
  lines.push('', table(['', 'Total', 'Evidence', 'Assumed', 'Unbacked'], byKind));
  const unbacked = data.elements.filter(e => e.status === 'unbacked');
  if (unbacked.length) {
    lines.push('', 'Unbacked:');
    for (const e of unbacked) lines.push(`- ${SINGULAR[e.kind]} ${e.name}${e.loops >= 2 ? ` (in ${e.loops} feedback loops: back this one first)` : ''}`);
  }
  const weak = data.elements.filter(e => e.weak);
  if (weak.length) {
    lines.push('', `Resting only on contested or low-confidence (< ${WEAK_CONFIDENCE}) assumptions — worth testing with loop_sensitivity or loop_monte_carlo, and worth finding evidence for:`);
    for (const e of weak) lines.push(`- ${e.name}: ${e.records.map(r => `"${r.text}"${r.contested ? ' (contested)' : ''}${r.confidence != null ? ` (confidence ${r.confidence})` : ''}`).join('; ')}`);
  }
  if (data.unlinkedRecords.length) {
    lines.push('', 'Records not linked to anything (attach them with loop_edit_model "attach", or remove them):');
    for (const r of data.unlinkedRecords) lines.push(`- ${r.type} ${r.id}: ${r.text}`);
  }
  if (!unbacked.length && !weak.length) lines.push('', 'Everything is backed.');
  return lines.join('\n');
}

