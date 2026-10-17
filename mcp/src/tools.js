// The Loop MCP server's tools, as plain functions (no MCP SDK here), so the
// repo's own test suite can exercise them directly. server.js wires them to
// MCP. Everything runs on the user's computer: models are JSON files in one
// folder, in the same format Loop exports and imports.
//
// Every answer comes from Loop's own code — the engine, validator, prompt
// pack, results digest, loop dominance, fit summary and calibration — so the
// numbers here match the app.

import { readdir, readFile, writeFile, stat, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { buildModel } from '../../src/engine/index.js';
import { validateModel } from '../../src/engine/validator.js';
import { buildPromptPackText } from '../../src/llm/prompts.js';
import { digestResults, formatNumber, timeLabel } from '../../src/llm/resultsDigest.js';
import { buildAnalysisGrounding } from '../../src/llm/analysisGrounding.js';
import { computeLoopDominance } from '../../src/engine/loopDominance.js';
import { compareEmpiricalData, gatherTargets, subscriptedTargets } from '../../src/engine/compareData.js';
import { overallFit, variableFitWords, typicalGap, formatGap } from '../../src/engine/fitSummary.js';
import { calibrateModel } from '../../src/engine/calibrate.js';
import { applyOverrides, listOverridableVariables } from '../../src/engine/applyOverrides.js';
import { evaluateGoals } from '../../src/engine/goalsEvaluation.js';
import { referenceModels } from '../../src/data/referenceModels.js';

export const VERSION = '0.1.0';
const MAX_FILE_BYTES = 5 * 1024 * 1024;
export const MAX_STEPS = 200_000;
const CALIBRATION_BUDGET_MS = 90_000;

export class ToolError extends Error {}

const fmt = formatNumber;

// ── Models and files ───────────────────────────────────────────────────────

const ARRAY_FIELDS = [
  'stocks', 'flows', 'auxiliaries', 'constants', 'tableFunctions', 'causalLinks', 'goals',
  'subscriptRanges', 'subModels', 'referenceModes', 'evidence', 'assumptions', 'backingLinks',
];

// Accepts a Loop model object (or a { model_json } envelope), or either as a
// JSON string (some assistants send arguments stringified). Missing list
// fields become [] so the validator and engine never meet undefined.
export function normaliseModelInput(input) {
  let payload = input;
  if (typeof payload === 'string') {
    try { payload = JSON.parse(payload); }
    catch (e) { throw new ToolError(`The model isn't valid JSON: ${e.message}`); }
  }
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new ToolError('The model must be a Loop model JSON object.');
  }
  const source = payload.model_json && typeof payload.model_json === 'object'
    ? { name: payload.name, description: payload.description, ...payload.model_json }
    : payload;
  // Database-only fields — never part of a portable model (Loop's own
  // Export JSON drops them too).
  const { id: _id, is_public: _p, is_locked: _l, user_id: _u, row_version: _r, ...model } = source;
  for (const f of ARRAY_FIELDS) if (!Array.isArray(model[f])) model[f] = [];
  if (!model.experimentDefaults || typeof model.experimentDefaults !== 'object') model.experimentDefaults = {};
  return model;
}

export function resolveInFolder(folder, file) {
  if (!file || typeof file !== 'string') throw new ToolError('Give the file name of a model in your Loop models folder.');
  const base = path.resolve(folder);
  const full = path.resolve(base, file.endsWith('.json') ? file : `${file}.json`);
  if (full !== base && !full.startsWith(base + path.sep)) {
    throw new ToolError('Only files inside your Loop models folder can be used.');
  }
  return full;
}

async function readModelFile(folder, file) {
  const full = resolveInFolder(folder, file);
  let info;
  try { info = await stat(full); } catch { throw new ToolError(`There's no model called "${file}" in ${folder}. Use loop_list_models to see what's there.`); }
  if (info.size > MAX_FILE_BYTES) throw new ToolError(`"${file}" is larger than 5 MB, too big to load here.`);
  return normaliseModelInput(await readFile(full, 'utf8'));
}

// A model given inline or by file name — every tool that takes a model
// accepts either.
async function modelFrom(args, folder) {
  if (args.model != null) return normaliseModelInput(args.model);
  if (args.file) return readModelFile(folder, args.file);
  throw new ToolError('Pass either `model` (the model JSON) or `file` (a model in your Loop models folder).');
}

export async function listModels(folder) {
  await mkdir(folder, { recursive: true });
  const entries = (await readdir(folder)).filter(f => f.toLowerCase().endsWith('.json')).sort();
  if (entries.length === 0) return `No models yet in ${folder}. Models saved with loop_save_model, or exported from Loop (Access & Sharing → Export JSON) into this folder, will appear here.`;
  const rows = [];
  for (const file of entries) {
    const info = await stat(path.join(folder, file));
    let name = '';
    if (info.size <= MAX_FILE_BYTES) {
      try { name = normaliseModelInput(await readFile(path.join(folder, file), 'utf8')).name || ''; } catch { name = '(not a readable Loop model)'; }
    }
    rows.push(`- ${file}${name ? ` — "${name}"` : ''} (modified ${info.mtime.toISOString().slice(0, 16).replace('T', ' ')})`);
  }
  return `Models in ${folder}:\n${rows.join('\n')}`;
}

export async function readModel(folder, file) {
  const model = await readModelFile(folder, file);
  const counts = ['stocks', 'flows', 'auxiliaries', 'constants', 'tableFunctions', 'goals', 'evidence']
    .map(k => `${model[k].length} ${k}`).join(', ');
  const { graph: _g, ...body } = model;
  return `"${model.name || file}"\n${counts}\n\n${JSON.stringify(body, null, 2)}`;
}

// ── The model format ───────────────────────────────────────────────────────

// The prompt pack's schema, equation grammar and rules — the same text Loop's
// own AI Designer uses — without its copy-and-paste instructions and the
// chat response format, which don't apply when building through tools.
export function formatGuide(example = 'basic') {
  const pack = buildPromptPackText();
  const start = pack.indexOf('Required schema:');
  const end = pack.indexOf('RESPONSE FORMAT:');
  const rules = start >= 0 && end > start ? pack.slice(start, end).trim() : pack;
  const parts = [
    'Loop model format. Build the model as one JSON object following the schema and rules below, then check it with loop_validate_model and loop_run_model before saving. Ids are referenced across the model (flows\' sourceStockId/destStockId, causalLinks, backingLinks); equations refer to variables by NAME.',
    '',
    rules,
    '',
    'ATTACHING DATA (so loop_check_fit and loop_calibrate can use it): add an "evidence" record with type "data" and "dataPoints": [{ "time": <model time>, "value": <observed value> }, …], and a "backingLinks" entry { "recordType": "evidence", "recordId": <evidence id>, "targetType": "stock" | "flow" | "variable", "targetId": <variable id> } pointing at the variable the data measures.',
  ];
  const exampleModel = example === 'with-data'
    ? referenceModels.find(m => m.id === 'ref-fit-to-data-walkthrough')
    : example === 'none' ? null : referenceModels.find(m => m.id === 'ref-bass-diffusion');
  if (exampleModel) {
    const { notes: _n, id: _i, graph: _g, ...ex } = exampleModel;
    parts.push('', `EXAMPLE — a complete, valid model ("${ex.name}"):`, JSON.stringify(ex, null, 2));
  }
  return parts.join('\n');
}

// ── Validation ─────────────────────────────────────────────────────────────

export function validationReport(model) {
  const { errors, warnings } = validateModel(model);
  const head = errors.length
    ? `${errors.length} error${errors.length === 1 ? '' : 's'} — Loop won't run this model until they're fixed.`
    : `No errors.${warnings.length ? '' : ' No warnings.'}`;
  const parts = [head];
  if (errors.length) parts.push('Errors:', ...errors.map(e => `- ${e}`));
  if (warnings.length) parts.push(`Warnings (${warnings.length}) — worth checking, but the model will run:`, ...warnings.slice(0, 30).map(w => `- ${w}`));
  if (warnings.length > 30) parts.push(`…and ${warnings.length - 30} more warnings`);
  return { errors, warnings, text: parts.join('\n') };
}

export async function validate(args, folder) {
  return validationReport(await modelFrom(args, folder)).text;
}

// ── Running ────────────────────────────────────────────────────────────────

function num(v, fallback) {
  const n = Number(v);
  return v != null && v !== '' && Number.isFinite(n) ? n : fallback;
}

// The settings a run uses: the call's overrides, else the model's own
// experiment defaults (which the engine falls back to anyway).
export function runConfig(model, args = {}) {
  const ed = model.experimentDefaults || {};
  const config = {};
  if (args.stopTime != null) config.stopTime = num(args.stopTime, undefined);
  if (args.dt != null) config.dt = num(args.dt, undefined);
  const start = num(config.startTime ?? ed.startTime, 0);
  const stop = num(config.stopTime ?? ed.stopTime, 100);
  const dt = num(config.dt ?? ed.dt, 0.25);
  if (!(dt > 0)) throw new ToolError('The time step (dt) must be greater than 0.');
  const steps = (stop - start) / dt;
  if (steps > MAX_STEPS) throw new ToolError(`That run is ${Math.round(steps).toLocaleString('en-US')} steps (from ${start} to ${stop} with dt ${dt}) — over the ${MAX_STEPS.toLocaleString('en-US')}-step limit here. Use a larger dt or a shorter run.`);
  return config;
}

// Runs the model once; a model that blows up (division by zero, NaN) is a
// readable tool error, not a crash.
export function runOnce(model, config = {}) {
  try {
    return buildModel(model, config).run();
  } catch (e) {
    throw new ToolError(`The model didn't run: ${e?.message || e}`);
  }
}

function goalLines(model, result) {
  const goals = evaluateGoals(model.goals, result, model);
  if (!goals.length) return [];
  return ['', 'Goals:', ...goals.map(g => {
    const label = g.label || `${g.metric} ${g.operator} ${g.target}`;
    if (!g.evaluated) return `- ? ${label}: not evaluated${g.subscripted ? ' (subscripted variable)' : ''}`;
    const actual = typeof g.actual === 'number' ? ` — actual ${fmt(g.actual)}` : '';
    const when = g.violatedAt != null ? ` (first broken at ${timeLabel(g.violatedAt, model.experimentDefaults?.timeUnit)})` : '';
    return `- ${g.pass ? '✓' : '✗'} ${label}${actual}${when}`;
  })];
}

// Stocks that go negative: often a real modelling error (an outflow that
// doesn't stop when the stock is empty).
function negativeStockLines(model, result) {
  const unit = model.experimentDefaults?.timeUnit;
  const out = [];
  for (const s of model.stocks) {
    const series = result.timeSeries?.[s.id];
    if (!Array.isArray(series)) continue;
    const i = series.findIndex(v => typeof v === 'number' && v < -1e-9);
    if (i > 0) out.push(`- ${s.name} goes negative at ${timeLabel(result.timeAxis[i], unit)}. If it can't be negative in reality, the outflow needs to stop when it's empty (or set "nonNegative": true).`);
  }
  return out;
}

export async function run(args, folder) {
  const model = await modelFrom(args, folder);
  const { errors, text } = validationReport(model);
  if (errors.length) return `Not run — fix these first.\n${text}`;
  const result = runOnce(model, runConfig(model, args));
  const checks = negativeStockLines(model, result);
  return [
    `Ran "${model.name || 'model'}".`,
    digestResults(result, model),
    ...goalLines(model, result),
    ...(checks.length ? ['', 'Things to check:', ...checks] : []),
  ].join('\n');
}

// ── Loop dominance ─────────────────────────────────────────────────────────

function table(header, rows) {
  const all = [header, ...rows];
  const widths = header.map((_, c) => Math.max(...all.map(r => String(r[c] ?? '').length)));
  return all.map(r => r.map((cell, c) => (c === 0 ? String(cell).padEnd(widths[c]) : String(cell ?? '—').padStart(widths[c]))).join('  ')).join('\n');
}

// Which feedback loop drives the behaviour, and when — the same analysis as
// Run → Dominance, through the same grounding the in-app AI gets.
export async function loopDominance(args, folder) {
  const model = await modelFrom(args, folder);
  const { errors, text } = validationReport(model);
  if (errors.length) return `Not run — fix these first.\n${text}`;
  const result = runOnce(model, runConfig(model, args));
  const dom = buildAnalysisGrounding(model, result, { loopDominance: computeLoopDominance(model, result) }).loopDominance;
  if (typeof dom === 'string') {
    return dom.startsWith('Not available')
      ? 'Loop dominance can’t be worked out for models with subscripts yet. Use loop_run_model to see the behaviour, or test a loop by changing a constant on it and comparing runs.'
      : `Loop dominance: ${dom}`;
  }
  const lines = ['Which loop drives the behaviour, and when:', ...dom.phases.map(p => `- ${p}`)];
  if (dom.loops.length) {
    lines.push('', 'Loops, most influential first:');
    for (const l of dom.loops) {
      lines.push(`- ${l.name} (${l.id}, ${l.type}): in charge ${Math.round(l.shareOfRunInCharge * 100)}% of the run; share of behaviour at the end ${l.shareAtEnd == null ? '—' : `${Math.round(l.shareAtEnd * 100)}%`}`);
    }
  }
  if (dom.sharesOverTime?.length) {
    const ids = Object.keys(dom.sharesOverTime[0]).filter(k => k !== 'time');
    lines.push('', 'Share of the behaviour each loop explains, over time:', table(['', ...ids], dom.sharesOverTime.map(row => [row.time, ...ids.map(id => (row[id] == null ? '—' : `${Math.round(row[id] * 100)}%`))])));
  }
  if (dom.unscoredLoops?.length) {
    lines.push('', 'Loops that can’t be scored:', ...dom.unscoredLoops.map(u => `- ${u.name} (${u.id}): ${u.why}`));
  }
  return lines.join('\n');
}

// ── Fit to data ────────────────────────────────────────────────────────────

const NO_DATA = 'No data is attached to any variable. To compare the model with real data, add an "evidence" record with type "data" and "dataPoints": [{ "time", "value" }, …], plus a "backingLinks" entry { "recordType": "evidence", "recordId": <evidence id>, "targetType": "stock" | "flow" | "variable", "targetId": <variable id> }.';

function skippedLine(model) {
  const skipped = subscriptedTargets(model);
  return skipped.length ? [`Not compared: ${skipped.map(s => s.name).join(', ')} (subscripted — fitting handles single values only).`] : [];
}

export function fitReport(model, result) {
  const fit = compareEmpiricalData(model, result);
  if (!fit.comparisons.length) return [gatherTargets(model).length ? 'None of the attached data could be compared.' : NO_DATA, ...skippedLine(model)].join('\n');
  const overall = overallFit(fit.comparisons);
  return [
    overall.sentence,
    ...fit.comparisons.map(c => `- ${c.name}: ${variableFitWords(c)} (RMSE ${fmt(c.rmse)}, R² ${c.r2 == null ? '—' : c.r2.toFixed(2)}, ${c.count} points)`),
    ...skippedLine(model),
  ].join('\n');
}

export async function checkFit(args, folder) {
  const model = await modelFrom(args, folder);
  const { errors, text } = validationReport(model);
  if (errors.length) return `Not run — fix these first.\n${text}`;
  return fitReport(model, runOnce(model, runConfig(model, args)));
}

// Default search range for a constant with no min/max of its own: 10× its
// value either way (Run → Fit to data uses the same rule).
function defaultBounds(value) {
  const v = Number(value) || 0;
  if (v === 0) return { min: -1, max: 1 };
  const span = Math.abs(v) * 10;
  const tidy = x => Number(x.toPrecision(6));
  return v > 0 ? { min: 0, max: tidy(v + span) } : { min: tidy(v - span), max: 0 };
}

export async function calibrate(args, folder) {
  const model = await modelFrom(args, folder);
  const { errors, text } = validationReport(model);
  if (errors.length) return `Not run — fix these first.\n${text}`;
  if (!gatherTargets(model).length) return NO_DATA;
  const wanted = Array.isArray(args.constants) ? args.constants : [];
  if (!wanted.length) throw new ToolError('Name the constants to adjust in `constants`, e.g. ["advertising_effect", "word_of_mouth"]. Only adjust values you are genuinely unsure of.');
  const overridable = listOverridableVariables(model).filter(v => v.kind === 'constant');
  const specs = [];
  for (const w of wanted) {
    const v = overridable.find(o => o.name === w || o.id === w);
    if (!v) throw new ToolError(`No constant called "${w}". Constants: ${overridable.map(o => o.name).join(', ')}.`);
    const own = model.constants.find(c => c.id === v.baseId);
    const range = args.ranges?.[w];
    const b = Array.isArray(range) && range.length === 2 ? { min: Number(range[0]), max: Number(range[1]) }
      : own?.min != null && own?.max != null ? { min: Number(own.min), max: Number(own.max) }
      : defaultBounds(v.value);
    specs.push({ id: v.id, name: v.name, was: v.value, ...b });
  }
  const config = { ...model.experimentDefaults, ...runConfig(model, args) };
  const before = compareEmpiricalData(model, runOnce(model, config));
  const deadline = Date.now() + CALIBRATION_BUDGET_MS;
  const outcome = await calibrateModel(model, specs.map(({ id, min, max }) => ({ id, min, max })), config, {
    maxEvaluations: 500, restarts: 3, seed: 42, isCancelled: () => Date.now() > deadline,
  });
  if (!outcome?.bestParams || !Object.keys(outcome.bestParams).length) return 'The search found no usable values (every run failed). Check the model runs, and that the ranges make sense.';
  const lines = ['Best values found:', ...specs.map(s => `- ${s.name}: ${fmt(Number(s.was))} → ${fmt(Number(outcome.bestParams[s.id]))} (searched ${fmt(s.min)} to ${fmt(s.max)})`)];
  if (!outcome.converged) lines.push('The search ran out of runs before settling, so these are the best found, not necessarily the best possible.');
  lines.push('', 'Typical gap from the data:');
  for (const c of outcome.comparisons) {
    const b = before.comparisons.find(x => x.variableId === c.variableId);
    lines.push(`- ${c.name}: ${b ? formatGap(typicalGap(b)) : '—'} → ${formatGap(typicalGap(c))}`);
  }
  if (outcome.subscriptedTargetsSkipped?.length) lines.push(`Not matched (subscripted): ${outcome.subscriptedTargetsSkipped.join(', ')}.`);
  lines.push('', 'A close fit shows these values are consistent with the data, not that they are right — check they are believable before relying on them.');
  const { model: fitted } = applyOverrides(model, outcome.bestParams);
  if (args.saveAs) {
    lines.push('', await save({ name: args.saveAs, model: fitted }, folder));
  } else {
    lines.push('', 'The model has not been changed. To keep these values, call loop_calibrate again with saveAs, or set them in the model and save it.');
  }
  return lines.join('\n');
}

// ── Saving ─────────────────────────────────────────────────────────────────

export function safeFileName(name) {
  const cleaned = String(name || '').replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);
  return cleaned || 'Untitled model';
}

// JSON.stringify silently turns NaN/Infinity into null — find them first
// (Loop's own Export JSON refuses them for the same reason).
export function nonFinitePaths(value, at = '') {
  if (typeof value === 'number') return Number.isFinite(value) ? [] : [at || '(root)'];
  if (Array.isArray(value)) return value.flatMap((v, i) => nonFinitePaths(v, `${at}[${i}]`));
  if (value && typeof value === 'object') return Object.entries(value).flatMap(([k, v]) => nonFinitePaths(v, at ? `${at}.${k}` : k));
  return [];
}

export async function save(args, folder) {
  const model = normaliseModelInput(args.model);
  const name = String(args.name || model.name || '').trim();
  if (!name) throw new ToolError('Give the model a name.');
  model.name = name;
  if (args.description != null) model.description = String(args.description);
  const bad = nonFinitePaths(model);
  if (bad.length) return `Not saved — these values aren't real numbers (NaN or infinite): ${bad.slice(0, 8).join(', ')}.`;
  const { errors, warnings, text } = validationReport(model);
  if (errors.length && !args.allowErrors) {
    return `Not saved — the model has errors. Fix them (or pass allowErrors: true to save a work in progress).\n${text}`;
  }
  await mkdir(folder, { recursive: true });
  const base = safeFileName(name);
  let file = `${base}.json`;
  if (!args.overwrite) {
    for (let k = 2; ; k++) {
      try { await stat(path.join(folder, file)); file = `${base} (${k}).json`; } catch { break; }
    }
  }
  const full = resolveInFolder(folder, file);
  await writeFile(full, `${JSON.stringify(model, null, 2)}\n`, 'utf8');
  const status = errors.length
    ? `with ${errors.length} error${errors.length === 1 ? '' : 's'} (Loop will offer to import it anyway, but it won't run until they're fixed)`
    : warnings.length ? `with ${warnings.length} warning${warnings.length === 1 ? '' : 's'}` : 'with no errors or warnings';
  return `Saved "${name}" as ${full} ${status}.\nTo open it in Loop: Model Library → + New Model → Import JSON → choose "${file}".`;
}
