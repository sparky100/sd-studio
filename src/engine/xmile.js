// XMILE model interchange: scalar and arrayed models, modules, groups and
// macros. See ADR-003, ADR-037 and ADR-048 (docs/decisions) for the mapping
// decisions; xmileNames.js holds XMILE's name rules.
// Pure JS — no React, no DOM, no Supabase — runs in browser, Worker, and Node.
//
// Import equation text is passed through xmileDialect.js's
// translateXmileEquation() before being stored — a Vensim/Stella-exported
// file's equations aren't Loop syntax verbatim (IF/THEN/ELSE infix,
// :AND:/:OR:/:NOT:, mixed-case function names, vendor-specific PULSE
// argument order); see that file for exactly what is and isn't translated.

import { XMLParser, XMLBuilder } from 'fast-xml-parser';
import { labelFor, NODE_LABELS } from '../shared/nodeLabels.js';
import { getSubscripts } from './subscriptUtils.js';
import { translateXmileEquation, loopEquationToXmile } from './xmileDialect.js';
import { canonicalXmileName, displayXmileName, xmileEquationName, xmileNameCollisions } from './xmileNames.js';

const XMLNS = 'http://docs.oasis-open.org/xmile/ns/XMILE/v1.0';

const PARSE_OPTS = {
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  textNodeName: '#text',
  parseTagValue: false,
  trimValues: true,
  isArray: (name) => ['stock', 'flow', 'aux', 'model', 'view', 'inflow', 'outflow', 'dim', 'elem', 'element', 'module', 'connect', 'group', 'entity', 'macro', 'parm'].includes(name),
};

const BUILD_OPTS = {
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  textNodeName: '#text',
  format: true,
  suppressEmptyNode: true,
};

// sim_specs time_units <-> experimentDefaults.timeUnit (calendarTime.js's
// unit keys). Import accepts singular/plural and any case.
const XMILE_TIME_UNIT_BY_LOOP = { seconds: 'Seconds', days: 'Days', weeks: 'Weeks', months: 'Months', quarters: 'Quarters', years: 'Years' };
function loopTimeUnit(xmileUnit) {
  if (!xmileUnit) return null;
  const u = String(xmileUnit).trim().toLowerCase().replace(/s$/, '');
  const map = { second: 'seconds', sec: 'seconds', day: 'days', week: 'weeks', month: 'months', quarter: 'quarters', year: 'years', yr: 'years' };
  return map[u] || null;
}

// ── Helpers ──────────────────────────────────────────────────────────────────

// Exported for mdlImport.js — same id-slugging convention, used there too
// (Vensim variable names have no XMILE-style @_name attribute to slug from,
// but the algorithm is identical: lowercase, non-alnum runs -> '_', dedupe).
export function slugId(name, prefix, used) {
  const base = `${prefix}_${String(name).toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '')}` || `${prefix}_v`;
  let id = base, n = 1;
  while (used.has(id)) id = `${base}_${n++}`;
  used.add(id);
  return id;
}

function isNumericLiteral(eqn) {
  if (eqn === null || eqn === undefined) return false;
  return /^-?\d+(\.\d+)?([eE][-+]?\d+)?$/.test(String(eqn).trim());
}

function text(v) {
  if (v === null || v === undefined) return undefined;
  if (typeof v === 'object' && '#text' in v) return String(v['#text']);
  return String(v);
}

function asList(v) {
  if (v === undefined || v === null) return [];
  return Array.isArray(v) ? v : [v];
}

// ── Export: modelJson → XMILE string ────────────────────────────────────────

// Kept for callers that only want the file text.
export function modelJsonToXmile(modelJson) {
  return modelJsonToXmileWithReport(modelJson).xml;
}

// Returns { xml, report: { changed, dropped, review }, warnings }.
// Equations are written in XMILE's own vocabulary (loopEquationToXmile)
// and variable names in XMILE identifier form, so Stella and other XMILE
// tools read them with Loop's meaning. Sub-models become <group>s,
// subscripts become <dimensions> (any number per variable), and a variable
// whose elements differ gets one <element> per element.
export function modelJsonToXmileWithReport(modelJson) {
  const {
    name = 'Untitled Model', description = '',
    stocks = [], flows = [], auxiliaries = [], constants = [], tableFunctions = [],
    subscriptRanges = [], graph = {}, experimentDefaults = {}, subModels = [],
  } = modelJson;
  const report = createImportReport();

  const rangeById = Object.fromEntries(subscriptRanges.map(r => [r.id, r]));
  const allVars = [...stocks, ...flows, ...auxiliaries, ...constants];
  const varByName = new Map([...allVars, ...tableFunctions].map(v => [v.name, v]));

  for (const [a, b] of xmileNameCollisions([...allVars, ...tableFunctions].map(v => v.name))) {
    report.note('review', `clash:${a}`, `'${a}' and '${b}' are the same name to XMILE (which ignores case and treats spaces and underscores alike); rename one before using the file in another tool.`);
  }

  const ctx = {
    nameFor: (n) => xmileEquationName(n),
    elementFor: (e) => xmileEquationName(e),
    dimCount: (n) => getSubscripts(varByName.get(n) || {}).length,
    note: report.note,
  };
  const eqn = (t) => loopEquationToXmile(t ?? '0', ctx);
  // inflow/outflow/gf input references: a name, not an equation.
  const refName = (n) => xmileEquationName(n).replace(/^"(.*)"$/s, '$1');

  // Dimension declarations actually used by some variable.
  const usedRangeIds = new Set();
  for (const v of allVars) for (const rid of getSubscripts(v)) usedRangeIds.add(rid);
  const dimensionsBlock = [...usedRangeIds].map(rid => {
    const range = rangeById[rid];
    return { '@_name': range?.name || rid, elem: (range?.elements || []).map(e => ({ '@_name': e })) };
  });

  function dimTag(v) {
    const rids = getSubscripts(v);
    if (!rids.length) return {};
    return { dimensions: { dim: rids.map(rid => ({ '@_name': rangeById[rid]?.name || rid })) } };
  }
  function combosOf(v) {
    let keys = [''];
    for (const rid of getSubscripts(v)) keys = keys.flatMap(k => (rangeById[rid]?.elements || []).map(e => (k ? `${k}|${e}` : e)));
    return keys;
  }
  // One shared equation, or one <element> per element when some differ.
  function equationFields(v, base) {
    const except = v.exceptEquations || {};
    if (!getSubscripts(v).length || Object.keys(except).length === 0) return { eqn: eqn(base) };
    return {
      element: combosOf(v).map(k => ({ '@_subscript': k.split('|').join(', '), eqn: eqn(except[k] ?? base) })),
    };
  }

  const inflowsByStock = {};
  const outflowsByStock = {};
  for (const f of flows) {
    if (f.destStockId) (inflowsByStock[f.destStockId] ||= []).push(refName(f.name));
    if (f.sourceStockId) (outflowsByStock[f.sourceStockId] ||= []).push(refName(f.name));
  }

  const variables = {};
  variables.stock = stocks.map(s => ({
    '@_name': s.name,
    ...equationFields(s, s.initialEquation ?? '0'),
    ...dimTag(s),
    ...(s.units ? { units: s.units } : {}),
    ...(s.description ? { doc: s.description } : {}),
    ...(inflowsByStock[s.id]?.length ? { inflow: inflowsByStock[s.id] } : {}),
    ...(outflowsByStock[s.id]?.length ? { outflow: outflowsByStock[s.id] } : {}),
    ...(s.nonNegative ? { non_negative: '' } : {}),
  }));

  variables.flow = flows.map(f => ({
    '@_name': f.name,
    ...equationFields(f, f.equation ?? '0'),
    ...dimTag(f),
    ...(f.units ? { units: f.units } : {}),
    ...(f.description ? { doc: f.description } : {}),
    // XMILE flows are two-way unless marked <non_negative/>; Loop flows are
    // one-way unless biflow (ADR-032), so a uniflow must say so explicitly.
    ...(f.biflow ? {} : { non_negative: '' }),
  }));

  const rangeTag = (c) => ((c.min != null || c.max != null)
    ? { range: { '@_min': c.min != null ? String(c.min) : undefined, '@_max': c.max != null ? String(c.max) : undefined } }
    : {});
  const meta = (v, units) => ({ ...(units ? { units } : {}), ...(v.description ? { doc: v.description } : {}) });

  variables.aux = [
    ...constants.map(c => {
      if (!getSubscripts(c).length) return { '@_name': c.name, eqn: String(c.value ?? 0), ...meta(c, c.units), ...rangeTag(c) };
      const keys = combosOf(c);
      const values = keys.map(k => c.value?.[k] ?? 0);
      const uniform = values.every(x => x === values[0]);
      return {
        '@_name': c.name, ...dimTag(c),
        ...(uniform ? { eqn: String(values[0] ?? 0) } : { element: keys.map((k, i) => ({ '@_subscript': k.split('|').join(', '), eqn: String(values[i]) })) }),
        ...meta(c, c.units), ...rangeTag(c),
      };
    }),
    ...auxiliaries.map(a => ({ '@_name': a.name, ...equationFields(a, a.equation ?? '0'), ...dimTag(a), ...meta(a, a.units) })),
    ...tableFunctions.filter(tf => tf.inputVariableId).map(tf => {
      const inputVar = allVars.find(v => v.id === tf.inputVariableId);
      if (!inputVar) report.note('review', `tfin:${tf.name}`, `Table '${tf.name}' has no input variable, so it was written without one.`);
      return { '@_name': tf.name, eqn: inputVar ? xmileEquationName(inputVar.name) : '0', ...meta(tf, tf.outputUnits), gf: gfTag(tf) };
    }),
  ];
  // A table with no input of its own is used as table(x): XMILE's
  // standalone <gf>.
  const standalone = tableFunctions.filter(tf => !tf.inputVariableId);
  if (standalone.length) variables.gf = standalone.map(tf => ({ '@_name': tf.name, ...gfTag(tf), ...meta(tf, tf.outputUnits) }));

  // Sub-models -> <group>s (Loop's sub-models share one namespace, as
  // XMILE groups do).
  if (subModels.length) {
    const members = new Map(subModels.map(sm => [sm.id, []]));
    for (const v of [...allVars, ...tableFunctions]) if (v.subModelId && members.has(v.subModelId)) members.get(v.subModelId).push(v.name);
    variables.group = subModels.filter(sm => members.get(sm.id).length).map(sm => ({
      '@_name': sm.name,
      ...(sm.description ? { doc: sm.description } : {}),
      entity: members.get(sm.id).map(n => ({ '@_name': n })),
    }));
  }

  // Graph layout — cosmetic, best-effort round-trip.
  const positioned = [
    ...stocks.map(s => ({ tag: 'stock', name: s.name, id: s.id })),
    ...flows.map(f => ({ tag: 'flow', name: f.name, id: f.id })),
    ...auxiliaries.map(a => ({ tag: 'aux', name: a.name, id: a.id })),
    ...constants.map(c => ({ tag: 'aux', name: c.name, id: c.id })),
  ].filter(v => graph.nodes && graph.nodes[v.id]);
  const viewObj = {};
  for (const p of positioned) {
    (viewObj[p.tag] ||= []).push({ '@_name': p.name, '@_x': String(graph.nodes[p.id].x ?? 0), '@_y': String(graph.nodes[p.id].y ?? 0) });
  }

  const doc = {
    '?xml': { '@_version': '1.0', '@_encoding': 'utf-8' },
    xmile: {
      '@_version': '1.0',
      '@_xmlns': XMLNS,
      header: {
        name,
        vendor: 'Loop',
        product: { '#text': 'Loop', '@_version': '1.0' },
        ...(description ? { doc: description } : {}),
      },
      sim_specs: {
        '@_method': (experimentDefaults.integrationMethod || 'rk4').toUpperCase(),
        ...(XMILE_TIME_UNIT_BY_LOOP[experimentDefaults.timeUnit] ? { '@_time_units': XMILE_TIME_UNIT_BY_LOOP[experimentDefaults.timeUnit] } : {}),
        start: String(experimentDefaults.startTime ?? 0),
        stop: String(experimentDefaults.stopTime ?? 100),
        dt: String(experimentDefaults.dt ?? 0.25),
        ...(experimentDefaults.savePer != null ? { savestep: String(experimentDefaults.savePer) } : {}),
      },
      ...(dimensionsBlock.length > 0 ? { dimensions: { dim: dimensionsBlock } } : {}),
      model: {
        variables,
        ...(positioned.length > 0 ? { views: { view: viewObj } } : {}),
      },
    },
  };

  const builder = new XMLBuilder(BUILD_OPTS);
  const changed = report.list('changed');
  const dropped = report.list('dropped');
  const review = report.list('review');
  return { xml: builder.build(doc), report: { changed, dropped, review }, warnings: [...dropped, ...review] };
}

function gfTag(tf) {
  return {
    // XMILE's gf type natively expresses linear extrapolation as
    // "extrapolate" (continuous + projected ends).
    '@_type': tf.interpolation === 'discrete' ? 'discrete' : (tf.extrapolation === 'linear' ? 'extrapolate' : 'continuous'),
    xpts: (tf.xyData || []).map(p => p.x).join(','),
    ypts: (tf.xyData || []).map(p => p.y).join(','),
  };
}

// ── Import: XMILE string → modelJson ────────────────────────────────────────
//
// Returns { model, warnings, report }.
//  - report.changed: what was rewritten to fit Loop, with the same meaning
//    (a function renamed, a name matched the XMILE way, a PULSE converted).
//  - report.dropped: what the file contains that Loop did not keep.
//  - report.review:  what imported but needs a person to look at it (an
//    equation that could not be translated, a reference that names nothing).
//  - warnings: dropped + review, as plain strings (the shape older callers
//    read).
//
// Names follow XMILE's rules (xmileNames.js): case-insensitive, spaces and
// underscores alike. Modules are flattened into one model, each instance
// becoming a sub-model; <group>s become sub-models too. Expression macros
// are expanded where they are called. 1-D and multi-dimensional arrays
// import onto Loop's subscripts. Conveyors, queues and leakage flows have
// no Loop equivalent and stop the import with a clear message.

const AI_ROUTE_HINT = 'To bring this model into Loop anyway, use the AI route: download the prompt pack from the Library, or connect Loop to an AI assistant through MCP, and have it rebuild the model in Loop JSON.';

// Element children of a variable that the importer reads or that only
// affect another tool's display. Anything else is reported as dropped.
const READ_VAR_CHILDREN = new Set(['eqn', 'units', 'doc', 'inflow', 'outflow', 'non_negative', 'gf', 'dimensions', 'element', 'range', 'scale', 'format', 'display', 'connect']);

function createImportReport() {
  const buckets = { changed: new Map(), dropped: new Map(), review: new Map() };
  function note(kind, key, message, example) {
    const bucket = buckets[kind];
    const entry = bucket.get(key);
    if (entry) {
      entry.count++;
      if (example && entry.examples.length < 3 && !entry.examples.includes(example)) entry.examples.push(example);
    } else {
      bucket.set(key, { message, count: 1, examples: example ? [example] : [] });
    }
  }
  function list(kind) {
    return [...buckets[kind].values()].map(e => {
      const ex = e.examples.length ? ` For example: ${e.examples.join('; ')}.` : '';
      const times = e.count > 1 && !e.examples.length ? ` (${e.count} places)` : '';
      return `${e.message}${times}${ex}`;
    });
  }
  return { note, list };
}

// A plain number, allowing XMILE's unary plus, a leading '.', an exponent
// and {comments}. Returns the value, or null when it is not a literal.
function numericLiteral(raw) {
  if (raw === null || raw === undefined) return null;
  const s = String(raw).replace(/\{[^}]*\}/g, '').trim();
  if (!/^[+-]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/.test(s)) return null;
  const v = Number(s);
  return Number.isFinite(v) ? v : null;
}

const DIM_MARK = '\u0000dim:';

// A model's variables: inside <variables>, or (pre-1.0 Stella files)
// straight under <model>.
function variablesOf(modelEl) {
  if (modelEl?.variables) return modelEl.variables;
  return modelEl && (modelEl.stock || modelEl.flow || modelEl.aux || modelEl.module) ? modelEl : {};
}

// <non_negative/> is a flag; some tools write <non_negative>false</non_negative>.
function flagSet(node) {
  if (node === undefined || node === null) return false;
  const t = text(node);
  return !(t !== undefined && /^\s*false\s*$/i.test(t));
}

export function xmileToModelJson(xmlString) {
  const parser = new XMLParser(PARSE_OPTS);
  let parsed;
  try {
    parsed = parser.parse(xmlString);
  } catch (e) {
    throw new Error(`Could not parse XML: ${e.message}`);
  }

  const xmile = parsed.xmile;
  if (!xmile) throw new Error('Not a valid XMILE file — missing <xmile> root element.');

  const allModels = asList(xmile.model);
  if (allModels.length === 0) throw new Error('No <model> element found.');

  const report = createImportReport();
  const warnings = [];
  const vendor = text(xmile.header?.vendor);
  const vendorKind = /^loop$/i.test(String(vendor || '').trim()) ? 'loop' : (/vensim|ventana/i.test(String(vendor || '')) ? 'vensim' : 'other');

  // ── sim_specs ────────────────────────────────────────────────────────────
  const simSpecs = xmile.sim_specs || {};
  const rawMethod = simSpecs['@_method'];
  // XMILE's default integration method is Euler (spec 4.1.1).
  let method = String(rawMethod || 'euler').toLowerCase();
  if (method === 'rk2' || method === 'rk45') {
    report.note('changed', 'method', `Integration method ${rawMethod} isn't available in Loop, so the model uses RK4.`);
    method = 'rk4';
  } else if (!['rk4', 'euler'].includes(method)) {
    warnings.push(`Unrecognised integration method '${rawMethod}' — defaulting to RK4.`);
    method = 'rk4';
  }
  const dtNode = simSpecs.dt;
  let dt = Number(text(dtNode));
  if (dtNode && typeof dtNode === 'object' && String(dtNode['@_reciprocal']).toLowerCase() === 'true' && dt > 0) dt = 1 / dt;
  if (!(dt > 0)) dt = 0.25;
  const start = Number(text(simSpecs.start)) || 0;
  const stop = Number(text(simSpecs.stop));
  const specsForEquations = { dt, start, stop: Number.isFinite(stop) ? stop : 100, method };

  // ── Dimensions ───────────────────────────────────────────────────────────
  const dimUsedIds = new Set();
  const dimByCanon = new Map();      // canonical dim name -> range
  const elementByCanon = new Map();  // canonical element name -> element name as declared
  for (const d of asList(xmile.dimensions?.dim)) {
    const dimName = d['@_name'];
    if (!dimName) continue;
    let elements = asList(d.elem).map(e => e['@_name']).filter(Boolean).map(String);
    const size = Number(d['@_size']);
    if (elements.length === 0 && size > 0) elements = Array.from({ length: size }, (_, i) => String(i + 1));
    const range = { id: slugId(dimName, 'dim', dimUsedIds), name: displayXmileName(dimName), elements };
    dimByCanon.set(canonicalXmileName(dimName), range);
    for (const el of elements) if (!elementByCanon.has(canonicalXmileName(el))) elementByCanon.set(canonicalXmileName(el), el);
  }
  const subscriptRanges = [...dimByCanon.values()];
  const elementOf = (raw) => elementByCanon.get(canonicalXmileName(raw)) ?? String(raw).trim();

  function varDims(v) {
    let names;
    if (v['@_dims']) names = String(v['@_dims']).split(',').map(x => x.trim()).filter(Boolean);
    else names = asList(v.dimensions?.dim).map(d => d['@_name']).filter(Boolean);
    return names.map(n => {
      const range = dimByCanon.get(canonicalXmileName(n));
      if (!range) throw new Error(`'${v['@_name']}' references dimension '${n}', which isn't declared in this file's <dimensions> block.`);
      return range;
    });
  }

  // ── Macros ───────────────────────────────────────────────────────────────
  // Expression macros (parameters plus one <eqn>) are expanded inline where
  // they are called. A macro with its own <variables> (stocks inside a
  // macro) has no Loop equivalent; calls to it are reported.
  const macros = new Map();
  for (const m of asList(xmile.macro)) {
    const name = m['@_name'];
    if (!name) continue;
    const params = asList(m.parm).map(p => canonicalXmileName(text(p)));
    if (m.variables && Object.keys(m.variables).length > 0) {
      report.note('review', `macro:${name}`, `Macro '${name}' defines its own stocks or variables, which Loop can't expand; equations that call it were imported unchanged and need rewriting.`);
      continue;
    }
    macros.set(canonicalXmileName(name), { name, params, body: text(m.eqn) ?? '0' });
  }

  // ── Modules: one instance per <module>, flattened into the model ────────
  const rootModel = allModels.find(m => !m['@_name']) || allModels[0];
  const modelsByName = new Map(allModels.filter(m => m !== rootModel && m['@_name']).map(m => [canonicalXmileName(m['@_name']), m]));
  const instances = [];
  function instantiate(modelEl, path, label, depth) {
    if (depth > 25) throw new Error('Modules nest more than 25 deep, or a model contains itself.');
    const inst = { key: path.join('.'), path, label, modelEl, connects: new Map(), modules: new Map(), vars: new Map() };
    instances.push(inst);
    for (const mod of asList(variablesOf(modelEl).module)) {
      const modName = mod['@_name'];
      const target = modelsByName.get(canonicalXmileName(mod['@_model'] || modName));
      if (!target) {
        report.note('dropped', `module:${modName}`, `Module '${modName}' refers to a model that isn't in this file, so it was left out.`);
        continue;
      }
      const childPath = [...path, canonicalXmileName(modName)];
      const childLabel = label ? `${label} / ${displayXmileName(modName)}` : displayXmileName(modName);
      const child = instantiate(target, childPath, childLabel, depth + 1);
      inst.modules.set(canonicalXmileName(modName), child);
      for (const c of asList(mod.connect)) {
        if (!c['@_to'] || !c['@_from']) continue;
        // Some tools write to="module.variable"; the module prefix is ours.
        let to = String(c['@_to']);
        const prefix = `${canonicalXmileName(modName)}.`;
        if (canonicalXmileName(to).startsWith(prefix)) to = to.slice(to.indexOf('.') + 1);
        child.connects.set(canonicalXmileName(to), { scope: inst, ref: c['@_from'] });
      }
    }
    return inst;
  }
  const rootInst = instantiate(rootModel, [], '', 0);
  const usedModels = new Set(instances.map(i => i.modelEl));
  for (const m of allModels) {
    if (!usedModels.has(m)) report.note('dropped', `model:${m['@_name']}`, `Model '${m['@_name']}' isn't used by any module, so it was left out.`);
  }
  if (instances.length > 1) {
    report.note('changed', 'modules', `Modules were flattened into one Loop model, each module becoming a sub-model, and module inputs were connected straight to their sources.`, instances.slice(1).map(i => i.label).join(', '));
  }

  // Resolves a reference written in `scope` (an equation, an inflow name,
  // a connection) to a variable record. Leading '.' means the top-level
  // model; "module.name" steps into a module.
  function lookupRef(scope, ref, depth = 0) {
    if (depth > 50) return null;
    let s = String(ref ?? '').trim().replace(/^"(.*)"$/s, '$1');
    if (s.startsWith('.')) { scope = rootInst; s = s.slice(1); }
    for (;;) {
      const dot = s.indexOf('.');
      if (dot <= 0) break;
      const child = scope.modules.get(canonicalXmileName(s.slice(0, dot)));
      if (!child) break;
      scope = child;
      s = s.slice(dot + 1);
    }
    const canon = canonicalXmileName(s);
    const conn = scope.connects.get(canon);
    if (conn) return lookupRef(conn.scope, conn.ref, depth + 1);
    return scope.vars.get(canon) || null;
  }

  // ── Pass 1: register every variable (names, kinds, ids) ─────────────────
  const records = [];
  const usedIds = new Set();
  for (const inst of instances) {
    const vars = variablesOf(inst.modelEl);
    for (const tag of Object.keys(vars)) {
      if (['stock', 'flow', 'aux', 'gf', 'module', 'group', 'views', 'behavior', 'variables', 'doc'].includes(tag)) continue;
      if (tag.startsWith('@_') || tag.startsWith('isee:')) continue;
      report.note('dropped', `vartag:${tag}`, `<${tag}> elements aren't supported and were left out.`);
    }
    const add = (kind, el) => {
      const rawName = el['@_name'];
      if (!rawName) return;
      const canon = canonicalXmileName(rawName);
      if (inst.connects.has(canon)) {
        report.note('changed', 'module-inputs', 'Module input placeholders were replaced by the variables they are connected to.', `${inst.label}: ${displayXmileName(rawName)}`);
        return;
      }
      if (inst.vars.has(canon)) {
        report.note('review', `dup:${inst.key}:${canon}`, `'${rawName}' appears twice under XMILE's name rules (which ignore case and treat spaces and underscores alike); the second copy was ignored.`);
        return;
      }
      for (const child of Object.keys(el)) {
        if (child.startsWith('@_') || child.startsWith('isee:') || READ_VAR_CHILDREN.has(child)) continue;
        if (child === 'conveyor' || child === 'queue' || child === 'leak' || child === 'leak_integers' || child === 'overflow') continue;
        report.note('dropped', `child:${child}`, `<${child}> settings on variables aren't supported and were left out.`, displayXmileName(rawName));
      }
      const rec = { kind, el, inst, canon, rawName, dims: varDims(el) };
      inst.vars.set(canon, rec);
      records.push(rec);
    };
    for (const s of asList(vars.stock)) {
      if (s.conveyor !== undefined) throw new Error(`Conveyor stocks are not supported — found on stock '${s['@_name']}'. ${AI_ROUTE_HINT}`);
      if (s.queue !== undefined) throw new Error(`Queue stocks are not supported — found on stock '${s['@_name']}'. ${AI_ROUTE_HINT}`);
      add('stock', s);
    }
    for (const f of asList(vars.flow)) {
      if (f.leak !== undefined) throw new Error(`Leakage flows are not supported — found on flow '${f['@_name']}'. ${AI_ROUTE_HINT}`);
      add('flow', f);
    }
    for (const a of asList(vars.aux)) add(a.gf ? 'table' : 'aux', a);
    for (const g of asList(vars.gf)) add('gf', g);
  }

  // Display names: a module's variable keeps its own name when that is
  // unique in the flattened model, and gets "(module)" added when not.
  const canonCount = new Map();
  for (const r of records) canonCount.set(r.canon, (canonCount.get(r.canon) || 0) + 1);
  const takenNames = new Set();
  for (const r of records) {
    let name = displayXmileName(r.rawName);
    if (r.inst !== rootInst && canonCount.get(r.canon) > 1) name = `${name} (${r.inst.label})`;
    let candidate = name, n = 2;
    while (takenNames.has(canonicalXmileName(candidate))) candidate = `${name} ${n++}`;
    takenNames.add(canonicalXmileName(candidate));
    r.name = candidate;
    if (candidate !== String(r.rawName).trim() && r.inst === rootInst) {
      report.note('changed', 'display-names', 'Line breaks in variable names were replaced by spaces.', `${r.rawName} → ${candidate}`);
    }
    // Constants are decided from the raw text, before translation, so the
    // id prefix is known in this pass.
    if (r.kind === 'aux') {
      const elementNodes = asList(r.el.element);
      const literal = numericLiteral(text(r.el.eqn));
      const list = r.dims.length ? arrayLiteral(text(r.el.eqn)) : null;
      r.isConstant = r.dims.length
        ? (elementNodes.length ? elementNodes.every(e => numericLiteral(text(e.eqn)) !== null) : (literal !== null || list !== null))
        : literal !== null;
    }
    const prefix = { stock: 's', flow: 'f', table: 'tf', gf: 'tf', aux: r.isConstant ? 'c' : 'a' }[r.kind];
    r.id = slugId(r.name, prefix, usedIds);
  }

  // "1, 2, 3" as an arrayed variable's whole equation: one value per element.
  function arrayLiteral(raw) {
    if (raw == null || !/[,;]/.test(String(raw))) return null;
    const parts = String(raw).replace(/;\s*$/, '').split(/[,;]/).map(numericLiteral);
    return parts.every(v => v !== null) ? parts : null;
  }

  // ── Pass 2: equations ────────────────────────────────────────────────────
  const recordByName = new Map(records.map(r => [r.name, r]));
  let flags = {};
  function optionsFor(inst, hostDims) {
    return {
      simSpecs: specsForEquations,
      vendorKind,
      note: report.note,
      resolveName(raw) {
        const r = lookupRef(inst, raw);
        if (!r) return null;
        if (r.name !== String(raw).trim().replace(/^"(.*)"$/s, '$1')) {
          report.note('changed', 'name-match', 'References were matched to variables the XMILE way, ignoring case and treating spaces and underscores alike.', `${raw} → ${r.name}`);
        }
        return r.name;
      },
      resolveTable(raw) {
        const r = lookupRef(inst, raw);
        return r && (r.kind === 'table' || r.kind === 'gf') ? r.name : null;
      },
      resolveElement(raw) {
        const canon = canonicalXmileName(raw);
        if (elementByCanon.has(canon)) return elementByCanon.get(canon);
        if (dimByCanon.has(canon)) return `${DIM_MARK}${dimByCanon.get(canon).id}`;
        return String(raw);
      },
      // x[Dim] and x[1] are settled once the parse is done (see
      // finalizeXmileAst): a dimension name means "the element this
      // equation is being evaluated for", which Loop writes as a bare
      // reference when the dimensions line up, and as one equation per
      // element when they don't (subranges, extra dimensions).
      finalizeIndexed(node, inAggregate) {
        const ref = recordByName.get(node.name);
        const refDims = ref?.dims || [];
        let changed = false;
        let indices = node.indices.map((idx, k) => {
          if (/^\d+$/.test(idx) && refDims[k]) {
            const el = refDims[k].elements[Number(idx) - 1];
            if (el !== undefined) { changed = true; return el; }
          }
          return idx;
        });
        const isMark = (i) => typeof i === 'string' && i.startsWith(DIM_MARK);
        if (!indices.some(isMark) && !indices.includes('*')) return changed ? { ...node, indices } : null;
        const hostIds = hostDims.map(d => d.id);
        const markIds = indices.map(i => (isMark(i) ? i.slice(DIM_MARK.length) : null));
        const sameAsHost = indices.every(isMark) && markIds.length === hostIds.length && markIds.every((id, k) => id === hostIds[k])
          && refDims.length === hostIds.length && refDims.every((d, k) => d.id === hostIds[k]);
        if (sameAsHost && !inAggregate) return { type: 'Var', name: node.name };
        const current = flags.currentElement;
        indices = indices.map((idx, k) => {
          const dimId = isMark(idx) ? idx.slice(DIM_MARK.length) : (idx === '*' ? '*' : null);
          if (dimId === null) return idx;
          if (dimId !== '*' && current) {
            // The host's own element on that dimension, or, for a subrange
            // or a dimension sharing elements, the host element that is in it.
            if (current.has(dimId)) return current.get(dimId);
            const range = subscriptRanges.find(r => r.id === dimId);
            for (const el of current.values()) if (range?.elements.includes(el)) return el;
          }
          if (inAggregate) return `${(refDims[k] || subscriptRanges.find(r => r.id === dimId))?.name || dimId}!`;
          if (!current && hostDims.length) { flags.needsPerElement = true; return idx; }
          report.note('review', `dimref:${node.name}`, `A subscript in a reference to '${node.name}' couldn't be matched to an element; that equation needs rewriting.`, node.name);
          return dimId === '*' ? '*' : (subscriptRanges.find(r => r.id === dimId)?.name || dimId);
        });
        if (inAggregate && indices.every(i => typeof i === 'string' && i.endsWith('!'))) return { type: 'Var', name: node.name };
        return { ...node, indices };
      },
      finalizeVar(node) {
        if (!flags.inlineStocks) return null;
        const ref = recordByName.get(node.name);
        if (!ref || ref.kind !== 'stock') return null;
        report.note('changed', 'stock-initial', "Loop doesn't let a stock's initial value read another stock, so the other stock's initial value was written in its place (the same number at the start of the run).", node.name);
        return { type: 'Raw', text: stockInitial(ref) };
      },
      macro(raw) { return macros.get(canonicalXmileName(raw)) || null; },
      unresolved(raw) {
        report.note('review', `unresolved:${canonicalXmileName(raw)}`, `'${raw}' is used in an equation but isn't a variable in this file; those equations need fixing.`);
      },
      placeholder(raw) {
        report.note('review', 'placeholder', 'Some equations were empty placeholders (a {comment} or ???); they were imported as 0.', String(raw).trim().slice(0, 60));
      },
    };
  }

  function xeqn(raw, inst, hostDims = [], f = {}) {
    const saved = flags;
    flags = f;
    try {
      return translateXmileEquation(raw, warnings, vendor, optionsFor(inst, hostDims));
    } finally {
      flags = saved;
    }
  }

  // A stock's initial value, translated, with any other stock it reads
  // replaced by that stock's own initial value.
  const initialMemo = new Map();
  function stockInitial(rec, depth = 0) {
    if (initialMemo.has(rec.id)) return initialMemo.get(rec.id);
    if (depth > 50) throw new Error(`Stock '${rec.name}' has initial values that refer to each other in a circle.`);
    initialMemo.set(rec.id, '0');
    const out = xeqn(text(rec.el.eqn) ?? '0', rec.inst, [], { inlineStocks: true, depth });
    initialMemo.set(rec.id, out);
    return out;
  }

  // Every element of a list of dimensions, as Map(dimId -> element) plus
  // Loop's composite key.
  function elementCombos(dims) {
    let combos = [{ key: '', map: new Map() }];
    for (const d of dims) {
      combos = combos.flatMap(c => d.elements.map(e => ({ key: c.key ? `${c.key}|${e}` : e, map: new Map([...c.map, [d.id, e]]) })));
    }
    return combos;
  }

  // A subscripted variable's equation(s) in Loop's shape: one base
  // equation, plus exceptEquations where elements differ.
  function arrayed(r, translate = true) {
    const elementNodes = asList(r.el.element);
    const rangeIds = r.dims.map(d => d.id);
    const initial = r.kind === 'stock';
    let perElement = {};
    if (elementNodes.length === 0 && Array.isArray(r.el.eqn)) {
      // One <eqn> per element, in element order (a Vensim-converted form).
      const combos = elementCombos(r.dims);
      r.el.eqn.forEach((e, k) => {
        if (!combos[k]) return;
        perElement[combos[k].key] = translate ? xeqn(text(e) ?? '0', r.inst, r.dims, { currentElement: combos[k].map, inlineStocks: initial }) : (text(e) ?? '0');
      });
    } else if (elementNodes.length === 0) {
      const raw = text(r.el.eqn) ?? '0';
      if (!translate) return { rangeIds, base: raw, exceptEquations: {}, perElement: null };
      const f = { inlineStocks: initial };
      const base = xeqn(raw, r.inst, r.dims, f);
      if (!f.needsPerElement) return { rangeIds, base, exceptEquations: {}, perElement: null };
      for (const combo of elementCombos(r.dims)) perElement[combo.key] = xeqn(raw, r.inst, r.dims, { currentElement: combo.map, inlineStocks: initial });
    }
    for (const el of elementNodes) {
      const sub = el['@_subscript'];
      if (!sub) continue;
      const elements = String(sub).split(',').map(x => elementOf(x));
      const key = elements.join('|');
      const current = new Map(r.dims.map((d, k) => [d.id, elements[k]]));
      perElement[key] = translate ? xeqn(text(el.eqn) ?? '0', r.inst, r.dims, { currentElement: current, inlineStocks: initial }) : (text(el.eqn) ?? '0');
      if (el.gf) report.note('review', `elgf:${r.name}`, `'${r.name}' has a different graphical function per element, which Loop can't hold; only the equation was imported.`);
    }
    const counts = {};
    for (const t of Object.values(perElement)) counts[t] = (counts[t] || 0) + 1;
    let base = null, best = -1;
    for (const [t, c] of Object.entries(counts)) if (c > best) { base = t; best = c; }
    const exceptEquations = {};
    for (const [k, t] of Object.entries(perElement)) if (t !== base) exceptEquations[k] = t;
    return { rangeIds, base: base ?? '0', exceptEquations, perElement };
  }
  const subFields = (arr) => (arr ? {
    subscript: arr.rangeIds[0], subscripts: arr.rangeIds,
    ...(Object.keys(arr.exceptEquations).length > 0 ? { exceptEquations: arr.exceptEquations } : {}),
  } : {});

  const rangeOf = (a) => {
    const n = (x) => (x === undefined || x === '' || Number.isNaN(Number(x)) ? null : Number(x));
    return { min: n(a.range?.['@_min']), max: n(a.range?.['@_max']) };
  };

  function behaviorDefault(inst, kind) {
    return [xmile.behavior, inst.modelEl.behavior].some(beh => beh
      && (beh.non_negative !== undefined || asList(beh[kind]).some(x => x?.non_negative !== undefined)));
  }

  const stocks = [], flows = [], auxiliaries = [], constants = [], tableFunctions = [];
  const byId = new Map();
  for (const r of records) {
    const el = r.el;
    const common = { id: r.id, name: r.name, description: text(el.doc)?.trim() || '' };
    const units = text(el.units) || '';
    if (r.kind === 'stock') {
      const arr = r.dims.length ? arrayed(r) : null;
      const stock = {
        ...common, units,
        initialEquation: arr ? arr.base : stockInitial(r),
        nonNegative: el.non_negative !== undefined ? flagSet(el.non_negative) : behaviorDefault(r.inst, 'stock'),
        ...subFields(arr),
      };
      // Keep the documented key order: id, name, units, initialEquation…
      const { description, ...rest } = stock;
      stocks.push({ ...rest, description });
    } else if (r.kind === 'flow') {
      const arr = r.dims.length ? arrayed(r) : null;
      flows.push({
        id: r.id, name: r.name, units,
        equation: arr ? arr.base : xeqn(text(el.eqn) ?? '0', r.inst),
        sourceStockId: null, destStockId: null,
        biflow: !(el.non_negative !== undefined ? flagSet(el.non_negative) : behaviorDefault(r.inst, 'flow')),
        description: common.description,
        ...subFields(arr),
      });
    } else if (r.kind === 'aux') {
      if (!r.dims.length) {
        const eqn = xeqn(text(el.eqn) ?? '0', r.inst);
        if (r.isConstant) constants.push({ id: r.id, name: r.name, units, value: numericLiteral(text(el.eqn)), ...rangeOf(el), description: common.description });
        else auxiliaries.push({ id: r.id, name: r.name, units, equation: eqn, description: common.description });
      } else if (r.isConstant) {
        const elements = elementsOfDims(r.dims);
        const value = {};
        const elementNodes = asList(el.element);
        const list = arrayLiteral(text(el.eqn));
        if (elementNodes.length) {
          for (const node of elementNodes) value[String(node['@_subscript']).split(',').map(x => elementOf(x)).join('|')] = numericLiteral(text(node.eqn));
        } else if (list && list.length === elements.length) {
          elements.forEach((k, i) => { value[k] = list[i]; });
        } else {
          const v = numericLiteral(text(el.eqn)) ?? (list ? list[0] : 0);
          for (const k of elements) value[k] = v;
          if (list && list.length !== elements.length) report.note('review', `listlen:${r.name}`, `'${r.name}' lists ${list.length} values for ${elements.length} elements; please check its values.`);
        }
        constants.push({ id: r.id, name: r.name, units, value, ...rangeOf(el), description: common.description, subscript: r.dims[0].id, subscripts: r.dims.map(d => d.id) });
      } else {
        const arr = arrayed(r);
        auxiliaries.push({ id: r.id, name: r.name, units, equation: arr.base, description: common.description, ...subFields(arr) });
      }
    } else {
      // Graphical function: an aux with a <gf> (input = its equation) or a
      // standalone <gf> (called like a function, effect(x)).
      const gf = r.kind === 'gf' ? el : el.gf;
      const tf = {
        id: r.id, name: r.name, inputVariableId: null,
        outputUnits: units, description: common.description,
        ...readGraphicalFunction(gf, r.name, report),
      };
      if (r.dims.length) report.note('review', `arrgf:${r.name}`, `'${r.name}' is an arrayed graphical function; Loop's table functions are scalar, so it was imported as one table.`);
      if (r.kind === 'table') tf._input = { raw: text(el.eqn) ?? '', inst: r.inst };
      tableFunctions.push(tf);
    }
  }
  for (const v of [...stocks, ...flows, ...auxiliaries, ...constants, ...tableFunctions]) byId.set(v.id, v);
  const recordById = new Map(records.map(r => [r.id, r]));

  function elementsOfDims(dims) {
    let keys = [''];
    for (const d of dims) keys = keys.flatMap(k => d.elements.map(e => (k ? `${k}|${e}` : e)));
    return keys;
  }

  // Table inputs: a variable name points straight at it; any other
  // expression (or a constant) gets its own auxiliary, "<table> input".
  for (const tf of tableFunctions) {
    const input = tf._input;
    delete tf._input;
    if (!input) continue;
    const raw = String(input.raw).replace(/\{[^}]*\}/g, '').trim();
    const direct = raw ? lookupRef(input.inst, raw) : null;
    if (direct && direct.kind !== 'table' && direct.kind !== 'gf') {
      tf.inputVariableId = direct.id;
      continue;
    }
    if (!raw) {
      warnings.push(`Table function '${tf.name}': could not resolve input variable '${input.raw}'.`);
      continue;
    }
    let inputName = `${tf.name} input`, n = 2;
    while (takenNames.has(canonicalXmileName(inputName))) inputName = `${tf.name} input ${n++}`;
    takenNames.add(canonicalXmileName(inputName));
    const literal = numericLiteral(raw);
    const id = slugId(inputName, literal !== null ? 'c' : 'a', usedIds);
    if (literal !== null) constants.push({ id, name: inputName, units: '', value: literal, min: null, max: null, description: `Input to the table '${tf.name}'.` });
    else auxiliaries.push({ id, name: inputName, units: '', equation: xeqn(input.raw, input.inst), description: `Input to the table '${tf.name}'.` });
    recordById.set(id, { inst: input.inst });
    tf.inputVariableId = id;
    report.note('changed', 'table-input', "A graphical function's input was an expression, not a variable, so a separate input variable was added for it.", `${inputName} = ${raw}`);
  }

  // Stock inflows/outflows, resolved by XMILE name rules.
  for (const r of records) {
    if (r.kind !== 'stock') continue;
    const link = (names, field, label) => {
      for (const fname of asList(names)) {
        const fl = lookupRef(r.inst, text(fname));
        const flow = fl && fl.kind === 'flow' ? byId.get(fl.id) : null;
        if (flow) flow[field] = r.id;
        else warnings.push(`${labelFor('stock')} '${r.name}': ${label} '${text(fname)}' not found among ${NODE_LABELS.flow.plural.toLowerCase()}.`);
      }
    };
    link(r.el.inflow, 'destStockId', 'inflow');
    link(r.el.outflow, 'sourceStockId', 'outflow');
  }

  // ── Sub-models: one per module instance, plus one per <group> ──────────
  const subModels = [];
  const subModelIdsUsed = new Set();
  const memberOf = new Map();
  for (const inst of instances) {
    if (inst === rootInst) continue;
    const sm = { id: slugId(inst.label, 'sm', subModelIdsUsed), name: inst.label };
    subModels.push(sm);
    for (const r of records) if (r.inst === inst) memberOf.set(r.id, sm.id);
    for (const [id, rec] of recordById) if (rec.inst === inst && !memberOf.has(id)) memberOf.set(id, sm.id);
  }
  for (const inst of instances) {
    for (const g of asList(variablesOf(inst.modelEl).group)) {
      const gName = displayXmileName(g['@_name'] || 'Group');
      const sm = { id: slugId(gName, 'sm', subModelIdsUsed), name: inst === rootInst ? gName : `${inst.label} / ${gName}`, ...(text(g.doc) ? { description: text(g.doc) } : {}) };
      let members = 0;
      for (const ent of asList(g.entity)) {
        const r = lookupRef(inst, ent['@_name']);
        if (r) { memberOf.set(r.id, sm.id); members++; }
      }
      if (members > 0) subModels.push(sm);
    }
  }
  for (const v of [...stocks, ...flows, ...auxiliaries, ...constants, ...tableFunctions]) {
    if (memberOf.has(v.id)) v.subModelId = memberOf.get(v.id);
  }

  // ── Layout from <views> (each model's own view, for its own variables) ──
  const graphNodes = {};
  for (const inst of instances) {
    const offset = inst === rootInst ? 0 : 2000 * instances.indexOf(inst);
    for (const view of asList(inst.modelEl.views?.view)) {
      for (const tag of ['stock', 'flow', 'aux']) {
        for (const v of asList(view[tag])) {
          const rec = inst.vars.get(canonicalXmileName(v['@_name']));
          if (rec && v['@_x'] !== undefined && v['@_y'] !== undefined && !graphNodes[rec.id]) {
            graphNodes[rec.id] = { x: Number(v['@_x']) + offset, y: Number(v['@_y']) };
          }
        }
      }
    }
  }

  if (xmile.model_units && Object.keys(xmile.model_units).length > 0) {
    report.note('dropped', 'model_units', 'Unit definitions in <model_units> were not imported; each variable keeps its own units text.');
  }

  const changed = report.list('changed');
  const dropped = report.list('dropped');
  const review = [...warnings, ...report.list('review')];

  const model = {
    name: text(xmile.header?.name) || 'Imported Model',
    description: text(xmile.header?.doc) || '',
    stocks, flows, auxiliaries, constants,
    subscriptRanges: subscriptRanges.map(({ id, name, elements }) => ({ id, name, elements })),
    tableFunctions: tableFunctions.map(({ id, name, inputVariableId, outputUnits, xyData, interpolation, extrapolation, description, subModelId }) => ({ id, name, inputVariableId, outputUnits, xyData, interpolation, ...(extrapolation ? { extrapolation } : {}), description, ...(subModelId ? { subModelId } : {}) })),
    ...(subModels.length ? { subModels } : {}),
    causalLinks: [], goals: [],
    graph: { nodes: graphNodes, edges: [] },
    experimentDefaults: {
      stopTime: Number.isFinite(stop) ? stop : 100,
      dt,
      startTime: start,
      ...(Number(text(simSpecs.savestep ?? simSpecs.saveper)) > 0
        ? { savePer: Number(text(simSpecs.savestep ?? simSpecs.saveper)) } : {}),
      integrationMethod: method,
      ...(loopTimeUnit(simSpecs['@_time_units']) ? { timeUnit: loopTimeUnit(simSpecs['@_time_units']) } : {}),
      warmupPeriod: 0, seed: null, stochasticTerms: false,
      outputVariables: stocks.map(s => s.id),
    },
  };

  return { model, warnings: [...dropped, ...review], report: { changed, dropped, review } };
}

// <gf> → { xyData, interpolation, extrapolation? }. Reads <xpts>, or
// spreads the y points evenly across <xscale> when there are no x points
// (Stella's usual form), and honours a sep="…" separator.
function readGraphicalFunction(gf, name, report) {
  const points = (node) => {
    const t = text(node);
    if (t === undefined) return null;
    const sep = (node && typeof node === 'object' && node['@_sep']) || ',';
    return t.split(sep).map(x => x.trim()).filter(x => x !== '').map(Number).filter(n => !Number.isNaN(n));
  };
  const ys = points(gf?.ypts) || [];
  let xs = points(gf?.xpts);
  if (!xs || xs.length === 0) {
    const min = Number(gf?.xscale?.['@_min']);
    const max = Number(gf?.xscale?.['@_max']);
    if (Number.isFinite(min) && Number.isFinite(max) && ys.length > 1) {
      xs = ys.map((_, i) => min + ((max - min) * i) / (ys.length - 1));
    } else if (Number.isFinite(min) && ys.length === 1) {
      xs = [min];
    } else {
      xs = ys.map((_, i) => i);
      if (ys.length) report.note('review', `gfx:${name}`, `Graphical function '${name}' has no x points and no <xscale>, so its x values were numbered 0, 1, 2…; please check them.`);
    }
  }
  const type = String(gf?.['@_type'] || (String(gf?.['@_discrete']).toLowerCase() === 'true' ? 'discrete' : 'continuous')).toLowerCase();
  return {
    xyData: xs.map((x, i) => ({ x, y: ys[i] ?? 0 })),
    interpolation: type === 'discrete' ? 'discrete' : 'linear',
    ...(type === 'extrapolate' ? { extrapolation: 'linear' } : {}),
  };
}
