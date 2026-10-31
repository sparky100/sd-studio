// XMILE model interchange — scalar and 1-D arrayed models.
// See docs/decisions/ADR-003-xmile-interchange.md for the mapping decisions.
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
import { translateXmileEquation } from './xmileDialect.js';

const XMLNS = 'http://docs.oasis-open.org/xmile/ns/XMILE/v1.0';

const PARSE_OPTS = {
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  textNodeName: '#text',
  parseTagValue: false,
  trimValues: true,
  isArray: (name) => ['stock', 'flow', 'aux', 'model', 'view', 'inflow', 'outflow', 'dim', 'elem', 'element'].includes(name),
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

export function modelJsonToXmile(modelJson) {
  const {
    name = 'Untitled Model', description = '',
    stocks = [], flows = [], auxiliaries = [], constants = [], tableFunctions = [],
    subscriptRanges = [], graph = {}, experimentDefaults = {},
  } = modelJson;

  // Multi-dimensional (2+ subscripts) still has no XMILE representation
  // here — fail loudly rather than silently drop a real dimension.
  // Per-element equation OVERRIDES (`exceptEquations`) are a narrower,
  // still-open gap too (4H/FN-20 closed the single-dimension VALUE case —
  // a subscripted constant's `.value` map, and a stock/flow/aux's single
  // shared equation broadcasting across its dimension — but a genuine
  // per-element FORMULA divergence has no XMILE shape this exporter
  // produces yet; import (below) is deliberately more permissive and CAN
  // populate exceptEquations from a richer external file, so this guard
  // stays asymmetric on purpose rather than being lifted to match).
  const rangeById = Object.fromEntries(subscriptRanges.map(r => [r.id, r]));
  for (const v of [...stocks, ...flows, ...auxiliaries, ...constants]) {
    if (getSubscripts(v).length > 1) {
      throw new Error(`Cannot export to XMILE: '${v.name}' has ${getSubscripts(v).length} subscript dimensions — multi-dimensional export is not supported yet.`);
    }
    if (v.exceptEquations && Object.keys(v.exceptEquations).length > 0) {
      throw new Error(`Cannot export to XMILE: '${v.name}' has per-element equation overrides — export of these is not supported yet.`);
    }
  }

  // 1-D dimension declarations actually referenced by some variable — a
  // <dimensions> block per dim, each listing its elements by name, at
  // <xmile> document level (sibling of <model>), per the XMILE v1.0 array
  // convention. Ranges declared in the model but unused by any variable
  // that made it past the guard above are simply omitted.
  const usedRangeIds = new Set();
  for (const v of [...stocks, ...flows, ...auxiliaries, ...constants]) {
    for (const rid of getSubscripts(v)) usedRangeIds.add(rid);
  }
  const dimensionsBlock = [...usedRangeIds].map(rid => {
    const range = rangeById[rid];
    return { '@_name': range?.name || rid, elem: (range?.elements || []).map(e => ({ '@_name': e })) };
  });

  // A 1-D variable's <dimensions><dim name="…"/></dimensions> child,
  // shared by every variable kind below.
  function dimTag(v) {
    const rid = getSubscripts(v)[0];
    if (!rid) return {};
    return { dimensions: { dim: { '@_name': rangeById[rid]?.name || rid } } };
  }

  const inflowsByStock = {};   // stockId → [flowName]
  const outflowsByStock = {};  // stockId → [flowName]
  for (const f of flows) {
    if (f.destStockId) (inflowsByStock[f.destStockId] ||= []).push(f.name);
    if (f.sourceStockId) (outflowsByStock[f.sourceStockId] ||= []).push(f.name);
  }

  const variables = {};

  variables.stock = stocks.map(s => ({
    '@_name': s.name,
    eqn: s.initialEquation ?? '0',
    ...dimTag(s),
    ...(s.units ? { units: s.units } : {}),
    ...(s.description ? { doc: s.description } : {}),
    ...(inflowsByStock[s.id]?.length ? { inflow: inflowsByStock[s.id] } : {}),
    ...(outflowsByStock[s.id]?.length ? { outflow: outflowsByStock[s.id] } : {}),
    ...(s.nonNegative ? { non_negative: '' } : {}),
  }));

  variables.flow = flows.map(f => ({
    '@_name': f.name,
    eqn: f.equation ?? '0',
    ...dimTag(f),
    ...(f.units ? { units: f.units } : {}),
    ...(f.description ? { doc: f.description } : {}),
    // XMILE flows are two-way unless marked <non_negative/>; Loop flows are
    // one-way unless biflow (ADR-032), so a uniflow must say so explicitly.
    ...(f.biflow ? {} : { non_negative: '' }),
  }));

  // A subscripted CONSTANT's per-element values have no single shared
  // <eqn> to broadcast (unlike a stock/flow/aux's equation TEXT, which is
  // already one string for every element) — each element genuinely
  // differs, so it's represented as XMILE's own per-element <element>
  // children instead, with no top-level <eqn> at all.
  const auxEntries = [
    ...constants.map(c => {
      const range = (c.min != null || c.max != null)
        ? { '@_min': c.min != null ? String(c.min) : undefined, '@_max': c.max != null ? String(c.max) : undefined }
        : undefined;
      if (!getSubscripts(c).length) return { '@_name': c.name, eqn: String(c.value ?? 0), units: c.units, doc: c.description, range };
      const rid = getSubscripts(c)[0];
      const elements = (rangeById[rid]?.elements || []).length
        ? rangeById[rid].elements
        : Object.keys(c.value || {});
      return {
        '@_name': c.name, units: c.units, doc: c.description, range, ...dimTag(c),
        element: elements.map(e => ({ '@_subscript': e, eqn: String(c.value?.[e] ?? 0) })),
      };
    }),
    ...auxiliaries.map(a => ({ '@_name': a.name, eqn: a.equation ?? '0', ...dimTag(a), units: a.units, doc: a.description })),
    ...tableFunctions.map(tf => {
      const inputVar = [...stocks, ...flows, ...auxiliaries, ...constants].find(v => v.id === tf.inputVariableId);
      return {
        '@_name': tf.name,
        eqn: inputVar?.name ?? '',
        units: tf.outputUnits,
        doc: tf.description,
        gf: {
          // 3F (FN-07): XMILE's gf type natively expresses linear
          // extrapolation as "extrapolate" (continuous + projected ends).
          '@_type': tf.interpolation === 'discrete' ? 'discrete' : (tf.extrapolation === 'linear' ? 'extrapolate' : 'continuous'),
          xpts: (tf.xyData || []).map(p => p.x).join(','),
          ypts: (tf.xyData || []).map(p => p.y).join(','),
        },
      };
    }),
  ];
  variables.aux = auxEntries.map(a => ({
    '@_name': a['@_name'],
    ...(a.eqn !== undefined ? { eqn: a.eqn } : {}),
    ...(a.dimensions ? { dimensions: a.dimensions } : {}),
    ...(a.element ? { element: a.element } : {}),
    ...(a.units ? { units: a.units } : {}),
    ...(a.doc ? { doc: a.doc } : {}),
    ...(a.gf ? { gf: a.gf } : {}),
    ...(a.range ? { range: a.range } : {}),
  }));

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
        // 3D (FN-23/FN-01): start was hardcoded '0' and the save interval
        // absent — a calendar-year model exported here lost its time axis.
        // savestep is XMILE's sim_specs child for the save interval; the
        // importer below accepts savestep or saveper spellings.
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
  return builder.build(doc);
}

// ── Import: XMILE string → modelJson ────────────────────────────────────────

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

  const models = asList(xmile.model);
  if (models.length === 0) throw new Error('No <model> element found.');
  if (models.length > 1) throw new Error('Multi-module models are not supported — only a single top-level <model> can be imported.');
  const modelEl = models[0];

  if (xmile.macro) throw new Error('Macros are not supported.');

  const variables = modelEl.variables || {};
  const rawStocks = asList(variables.stock);
  const rawFlows = asList(variables.flow);
  const rawAuxs = asList(variables.aux);

  // 4H (FN-20): 1-D arrayed XMILE import. A variable's dimension is named
  // either via a <dimensions><dim name="…"/></dimensions> child (the
  // standard XMILE v1.0 array shape, and what this module's own exporter
  // now emits) or a `dims="…"` attribute shorthand some tools use — both
  // accepted here. Two dimensions on one variable, or a name that doesn't
  // resolve against the file's own top-level <dimensions> declarations,
  // still gets today's clear rejection — the increment that would unlock
  // 2+ dims (real cross-dimension mapping) is the ADR-033 deferral, not
  // this PR.
  const rawDimDecls = asList(xmile.dimensions?.dim);
  const dimRangeByName = {};
  const dimUsedIds = new Set();
  for (const d of rawDimDecls) {
    const dimName = d['@_name'];
    if (!dimName) continue;
    const elements = asList(d.elem).map(e => e['@_name']).filter(Boolean);
    dimRangeByName[dimName] = { id: slugId(dimName, 'dim', dimUsedIds), name: dimName, elements };
  }

  // v['@_dims'] is a comma-free single-name shorthand in this codebase's
  // acceptance (multi-dim shorthand strings are ambiguous across vendors —
  // treated as unsupported, same as an explicit 2-dim <dimensions> block).
  function varDimName(v) {
    if (v['@_dims']) return String(v['@_dims']).includes(',') ? { multi: true } : v['@_dims'];
    const dims = asList(v.dimensions?.dim);
    if (dims.length > 1) return { multi: true };
    return dims[0]?.['@_name'] || null;
  }

  for (const v of [...rawStocks, ...rawFlows, ...rawAuxs]) {
    const dimName = varDimName(v);
    if (dimName === null) continue;
    if (dimName?.multi) {
      throw new Error(`'${v['@_name']}' uses 2+ subscript dimensions — multi-dimensional import is not supported yet.`);
    }
    if (!dimRangeByName[dimName]) {
      throw new Error(`'${v['@_name']}' references dimension '${dimName}', which isn't declared in this file's <dimensions> block.`);
    }
  }
  for (const s of rawStocks) {
    if (s.conveyor !== undefined) throw new Error(`Conveyor stocks are not supported — found on stock '${s['@_name']}'.`);
    if (s.queue !== undefined) throw new Error(`Queue stocks are not supported — found on stock '${s['@_name']}'.`);
  }
  for (const f of rawFlows) {
    if (f.leak !== undefined) throw new Error(`Leakage flows are not supported — found on flow '${f['@_name']}'.`);
  }

  const subscriptRanges = Object.values(dimRangeByName);

  const warnings = [];
  const usedIds = new Set();
  const nameToId = {};
  const nameToKind = {};

  // Every equation-bearing field read below is dialect-translated with the
  // SAME warnings array — a Vensim/Stella construct this importer can
  // confidently rewrite (IF/THEN/ELSE, :AND:/:OR:/:NOT:, mixed-case
  // built-ins, a well-documented vendor's PULSE shape) is transformed
  // in place; anything it can't parse is left as-is with a warning, not
  // dropped or guessed at. A no-dialect-markers file (including this app's
  // own XMILE exports) round-trips byte-identical — see
  // xmileDialect.js's translateXmileEquation for how that's guaranteed.
  const vendor = text(xmile.header?.vendor);
  function xeqn(raw) { return translateXmileEquation(raw, warnings, vendor); }

  // 4H (FN-20): decomposes a subscripted variable's XML into this app's own
  // { subscripts, base equation, exceptEquations } shape (3I's own
  // accessors — matches exactly what the editor itself produces for a
  // "everyone shares this equation, except these few elements" variable).
  //  - no <dimensions> at all → not subscripted; caller uses the plain
  //    scalar path unchanged.
  //  - <dimensions> with no <element> children → one shared equation
  //    broadcasting across every element (XMILE's own array-broadcast
  //    semantics) — base = that text, no exceptions.
  //  - <dimensions> WITH <element> children → each element's own <eqn>,
  //    dialect-translated individually; the MOST COMMON text becomes the
  //    base (minimising exceptEquations, matching how a human editing the
  //    array would naturally set "everyone except a few" rather than
  //    listing every element as an exception), every element whose text
  //    differs from that becomes an exceptEquations entry.
  function resolveSubscriptedVar(v) {
    const dimName = varDimName(v);
    if (dimName === null) return null;
    const range = dimRangeByName[dimName];
    const elementNodes = asList(v.element);
    if (elementNodes.length === 0) {
      return { rangeId: range.id, base: xeqn(text(v.eqn) ?? '0'), exceptEquations: {}, perElement: null };
    }
    const perElement = {};
    for (const el of elementNodes) {
      const key = el['@_subscript'];
      if (!key) continue;
      perElement[key] = xeqn(text(el.eqn) ?? '0');
    }
    const counts = {};
    for (const eqText of Object.values(perElement)) counts[eqText] = (counts[eqText] || 0) + 1;
    let base = null, bestCount = -1;
    for (const [eqText, count] of Object.entries(counts)) if (count > bestCount) { base = eqText; bestCount = count; }
    const exceptEquations = {};
    for (const [key, eqText] of Object.entries(perElement)) if (eqText !== base) exceptEquations[key] = eqText;
    return { rangeId: range.id, base: base ?? '0', exceptEquations, perElement };
  }

  const stocks = rawStocks.map(s => {
    const id = slugId(s['@_name'], 's', usedIds);
    nameToId[s['@_name']] = id; nameToKind[s['@_name']] = 'stock';
    const arr = resolveSubscriptedVar(s);
    return {
      id, name: s['@_name'], units: text(s.units) || '',
      initialEquation: arr ? arr.base : xeqn(text(s.eqn) ?? '0'),
      nonNegative: s.non_negative !== undefined,
      description: text(s.doc) || '',
      ...(arr ? { subscript: arr.rangeId, subscripts: [arr.rangeId] } : {}),
      ...(arr && Object.keys(arr.exceptEquations).length > 0 ? { exceptEquations: arr.exceptEquations } : {}),
    };
  });

  // Table functions: any variable element with a <gf> child.
  const tableFunctions = [];
  const gfNames = new Set();
  for (const a of rawAuxs) {
    if (!a.gf) continue;
    gfNames.add(a['@_name']);
    const xpts = (text(a.gf.xpts) || '').split(',').map(Number).filter(n => !Number.isNaN(n));
    const ypts = (text(a.gf.ypts) || '').split(',').map(Number).filter(n => !Number.isNaN(n));
    const xyData = xpts.map((x, i) => ({ x, y: ypts[i] ?? 0 }));
    const id = slugId(a['@_name'], 'tf', usedIds);
    nameToId[a['@_name']] = id; nameToKind[a['@_name']] = 'tableFunction';
    tableFunctions.push({
      id, name: a['@_name'], inputVariableId: null, // resolved below
      outputUnits: text(a.units) || '',
      description: text(a.doc) || '',
      xyData,
      interpolation: a.gf['@_type'] === 'discrete' ? 'discrete' : 'linear',
      ...(a.gf['@_type'] === 'extrapolate' ? { extrapolation: 'linear' } : {}), // 3F (FN-07)
      _inputName: text(a.eqn) || '',
    });
  }

  // <range min max/> (a slider range) -> a constant's min/max.
  function rangeOf(a) {
    const num = (x) => (x === undefined || x === '' || Number.isNaN(Number(x)) ? null : Number(x));
    return { min: num(a.range?.['@_min']), max: num(a.range?.['@_max']) };
  }

  const constants = [];
  const auxiliaries = [];
  for (const a of rawAuxs) {
    if (gfNames.has(a['@_name'])) continue;
    const arr = resolveSubscriptedVar(a);

    if (!arr) {
      // Scalar path, unchanged from before 4H.
      const eqn = xeqn(text(a.eqn) ?? '0');
      if (isNumericLiteral(eqn)) {
        const id = slugId(a['@_name'], 'c', usedIds);
        nameToId[a['@_name']] = id; nameToKind[a['@_name']] = 'constant';
        constants.push({ id, name: a['@_name'], units: text(a.units) || '', value: Number(eqn), ...rangeOf(a), description: text(a.doc) || '' });
      } else {
        const id = slugId(a['@_name'], 'a', usedIds);
        nameToId[a['@_name']] = id; nameToKind[a['@_name']] = 'auxiliary';
        auxiliaries.push({ id, name: a['@_name'], units: text(a.units) || '', equation: eqn, description: text(a.doc) || '' });
      }
      continue;
    }

    // Subscripted: a genuine per-element <element> value map where EVERY
    // element is a plain numeric literal becomes a subscripted CONSTANT
    // (mirrors the scalar isNumericLiteral test, generalised — a
    // constant's own internal shape IS its full per-element value map,
    // there's no "base" concept for it the way there is for an equation).
    // A shared broadcasting <eqn> with no <element> children that happens
    // to be numeric expands uniformly to every element, same reasoning.
    // Anything else (a real formula, or genuinely differing per-element
    // formulas) is a subscripted AUXILIARY, base + exceptEquations.
    const range = subscriptRanges.find(r => r.id === arr.rangeId);
    const elementNames = range?.elements?.length ? range.elements : Object.keys(arr.perElement || {});
    const allNumeric = arr.perElement
      ? Object.values(arr.perElement).every(isNumericLiteral)
      : isNumericLiteral(arr.base);

    if (allNumeric) {
      const id = slugId(a['@_name'], 'c', usedIds);
      nameToId[a['@_name']] = id; nameToKind[a['@_name']] = 'constant';
      const value = {};
      for (const el of elementNames) value[el] = Number(arr.perElement ? arr.perElement[el] : arr.base);
      constants.push({
        id, name: a['@_name'], units: text(a.units) || '', value, ...rangeOf(a), description: text(a.doc) || '',
        subscript: arr.rangeId, subscripts: [arr.rangeId],
      });
    } else {
      const id = slugId(a['@_name'], 'a', usedIds);
      nameToId[a['@_name']] = id; nameToKind[a['@_name']] = 'auxiliary';
      auxiliaries.push({
        id, name: a['@_name'], units: text(a.units) || '', equation: arr.base, description: text(a.doc) || '',
        subscript: arr.rangeId, subscripts: [arr.rangeId],
        ...(Object.keys(arr.exceptEquations).length > 0 ? { exceptEquations: arr.exceptEquations } : {}),
      });
    }
  }

  // Resolve table-function input variable names now that all variables have ids.
  for (const tf of tableFunctions) {
    const id = nameToId[tf._inputName];
    if (!id) warnings.push(`Table function '${tf.name}': could not resolve input variable '${tf._inputName}'.`);
    tf.inputVariableId = id || null;
    delete tf._inputName;
  }

  // XMILE flows are two-way unless marked <non_negative/> (per flow, or as
  // the model default in <behavior>). Loop flows are one-way unless biflow.
  // ('flow' is parsed as a list everywhere, so <behavior><flow> is too.)
  const flowsNonNegByDefault = [xmile.behavior, modelEl.behavior].some(beh => beh
    && (beh.non_negative !== undefined || asList(beh.flow).some(fl => fl?.non_negative !== undefined)));
  const flows = rawFlows.map(f => {
    const id = slugId(f['@_name'], 'f', usedIds);
    nameToId[f['@_name']] = id; nameToKind[f['@_name']] = 'flow';
    const arr = resolveSubscriptedVar(f);
    return {
      id, name: f['@_name'], units: text(f.units) || '',
      equation: arr ? arr.base : xeqn(text(f.eqn) ?? '0'),
      sourceStockId: null, destStockId: null,
      biflow: !(f.non_negative !== undefined || flowsNonNegByDefault),
      description: text(f.doc) || '',
      ...(arr ? { subscript: arr.rangeId, subscripts: [arr.rangeId] } : {}),
      ...(arr && Object.keys(arr.exceptEquations).length > 0 ? { exceptEquations: arr.exceptEquations } : {}),
    };
  });
  const flowByName = Object.fromEntries(flows.map(f => [f.name, f]));

  for (const s of rawStocks) {
    const stockId = nameToId[s['@_name']];
    for (const inName of asList(s.inflow)) { const fl = flowByName[inName]; if (fl) fl.destStockId = stockId; else warnings.push(`${labelFor('stock')} '${s['@_name']}': inflow '${inName}' not found among ${NODE_LABELS.flow.plural.toLowerCase()}.`); }
    for (const outName of asList(s.outflow)) { const fl = flowByName[outName]; if (fl) fl.sourceStockId = stockId; else warnings.push(`${labelFor('stock')} '${s['@_name']}': outflow '${outName}' not found among ${NODE_LABELS.flow.plural.toLowerCase()}.`); }
  }

  // Graph layout from <views><view>.
  const graphNodes = {};
  const viewsList = asList(modelEl.views?.view);
  for (const view of viewsList) {
    for (const tag of ['stock', 'flow', 'aux']) {
      for (const v of asList(view[tag])) {
        const id = nameToId[v['@_name']];
        if (id && v['@_x'] !== undefined && v['@_y'] !== undefined) {
          graphNodes[id] = { x: Number(v['@_x']), y: Number(v['@_y']) };
        }
      }
    }
  }

  const simSpecs = xmile.sim_specs || {};
  const method = (simSpecs['@_method'] || 'RK4').toLowerCase();
  if (!['rk4', 'euler'].includes(method)) warnings.push(`Unrecognised integration method '${simSpecs['@_method']}' — defaulting to RK4.`);

  const model = {
    name: text(xmile.header?.name) || 'Imported Model',
    description: text(xmile.header?.doc) || '',
    stocks, flows, auxiliaries, constants,
    subscriptRanges: subscriptRanges.map(({ id, name, elements }) => ({ id, name, elements })),
    tableFunctions: tableFunctions.map(({ id, name, inputVariableId, outputUnits, xyData, interpolation, extrapolation, description }) => ({ id, name, inputVariableId, outputUnits, xyData, interpolation, ...(extrapolation ? { extrapolation } : {}), description })),
    causalLinks: [], goals: [],
    graph: { nodes: graphNodes, edges: [] },
    experimentDefaults: {
      stopTime: Number(text(simSpecs.stop)) || 100,
      dt: Number(text(simSpecs.dt)) || 0.25,
      // 3D (FN-23/FN-01): sim_specs start/savestep were previously
      // discarded — a model starting at year 2020 silently shifted to 0.
      startTime: Number(text(simSpecs.start)) || 0,
      ...(Number(text(simSpecs.savestep ?? simSpecs.saveper)) > 0
        ? { savePer: Number(text(simSpecs.savestep ?? simSpecs.saveper)) } : {}),
      integrationMethod: ['rk4', 'euler'].includes(method) ? method : 'rk4',
      ...(loopTimeUnit(simSpecs['@_time_units']) ? { timeUnit: loopTimeUnit(simSpecs['@_time_units']) } : {}),
      warmupPeriod: 0, seed: null, stochasticTerms: false,
      outputVariables: stocks.map(s => s.id),
    },
  };

  return { model, warnings };
}
