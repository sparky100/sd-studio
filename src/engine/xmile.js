// XMILE model interchange — scalar models only (no arrays/subscripts yet).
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
  isArray: (name) => ['stock', 'flow', 'aux', 'model', 'view', 'inflow', 'outflow'].includes(name),
};

const BUILD_OPTS = {
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  textNodeName: '#text',
  format: true,
  suppressEmptyNode: true,
};

// ── Helpers ──────────────────────────────────────────────────────────────────

function slugId(name, prefix, used) {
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
    graph = {}, experimentDefaults = {},
  } = modelJson;

  // Multi-dimensional (2+ subscripts) or per-element equation overrides
  // (exceptEquations) have no XMILE representation in this exporter — it
  // never handled arrays/dimensions at all (see the file header), so this
  // guard exists to fail loudly instead of silently emitting something that
  // LOOKS like a scalar model but drops real structure (a subscripted
  // constant's `.value` object would otherwise stringify to the literally
  // useless "[object Object]"). Single-dimension (`subscripts.length === 1`
  // / legacy `.subscript`) models are unaffected by this guard — that gap
  // predates this check and stays open (a separate, pre-existing issue).
  for (const v of [...stocks, ...flows, ...auxiliaries, ...constants]) {
    if (getSubscripts(v).length > 1) {
      throw new Error(`Cannot export to XMILE: '${v.name}' has ${getSubscripts(v).length} subscript dimensions — multi-dimensional export is not supported yet.`);
    }
    if (v.exceptEquations && Object.keys(v.exceptEquations).length > 0) {
      throw new Error(`Cannot export to XMILE: '${v.name}' has per-element equation overrides — export of these is not supported yet.`);
    }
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
    ...(s.units ? { units: s.units } : {}),
    ...(s.description ? { doc: s.description } : {}),
    ...(inflowsByStock[s.id]?.length ? { inflow: inflowsByStock[s.id] } : {}),
    ...(outflowsByStock[s.id]?.length ? { outflow: outflowsByStock[s.id] } : {}),
    ...(s.nonNegative ? { non_negative: '' } : {}),
  }));

  variables.flow = flows.map(f => ({
    '@_name': f.name,
    eqn: f.equation ?? '0',
    ...(f.units ? { units: f.units } : {}),
  }));

  const auxEntries = [
    ...constants.map(c => ({ '@_name': c.name, eqn: String(c.value ?? 0), units: c.units })),
    ...auxiliaries.map(a => ({ '@_name': a.name, eqn: a.equation ?? '0', units: a.units, doc: a.description })),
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
    '@_name': a['@_name'], eqn: a.eqn,
    ...(a.units ? { units: a.units } : {}),
    ...(a.doc ? { doc: a.doc } : {}),
    ...(a.gf ? { gf: a.gf } : {}),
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
        // 3D (FN-23/FN-01): start was hardcoded '0' and the save interval
        // absent — a calendar-year model exported here lost its time axis.
        // savestep is XMILE's sim_specs child for the save interval; the
        // importer below accepts savestep or saveper spellings.
        start: String(experimentDefaults.startTime ?? 0),
        stop: String(experimentDefaults.stopTime ?? 100),
        dt: String(experimentDefaults.dt ?? 0.25),
        ...(experimentDefaults.savePer != null ? { savestep: String(experimentDefaults.savePer) } : {}),
      },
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

  for (const v of [...rawStocks, ...rawFlows, ...rawAuxs]) {
    if (v['@_dims'] || v.dimensions) {
      throw new Error(`Arrays/subscripts are not supported (Loop v1.0) — found subscripted variable '${v['@_name']}'.`);
    }
  }
  for (const s of rawStocks) {
    if (s.conveyor !== undefined) throw new Error(`Conveyor stocks are not supported — found on stock '${s['@_name']}'.`);
  }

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

  const stocks = rawStocks.map(s => {
    const id = slugId(s['@_name'], 's', usedIds);
    nameToId[s['@_name']] = id; nameToKind[s['@_name']] = 'stock';
    return {
      id, name: s['@_name'], units: text(s.units) || '',
      initialEquation: xeqn(text(s.eqn) ?? '0'),
      nonNegative: s.non_negative !== undefined,
      description: text(s.doc) || '',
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

  const constants = [];
  const auxiliaries = [];
  for (const a of rawAuxs) {
    if (gfNames.has(a['@_name'])) continue;
    const eqn = xeqn(text(a.eqn) ?? '0');
    if (isNumericLiteral(eqn)) {
      const id = slugId(a['@_name'], 'c', usedIds);
      nameToId[a['@_name']] = id; nameToKind[a['@_name']] = 'constant';
      constants.push({ id, name: a['@_name'], units: text(a.units) || '', value: Number(eqn), min: null, max: null, description: text(a.doc) || '' });
    } else {
      const id = slugId(a['@_name'], 'a', usedIds);
      nameToId[a['@_name']] = id; nameToKind[a['@_name']] = 'auxiliary';
      auxiliaries.push({ id, name: a['@_name'], units: text(a.units) || '', equation: eqn, description: text(a.doc) || '' });
    }
  }

  // Resolve table-function input variable names now that all variables have ids.
  for (const tf of tableFunctions) {
    const id = nameToId[tf._inputName];
    if (!id) warnings.push(`Table function '${tf.name}': could not resolve input variable '${tf._inputName}'.`);
    tf.inputVariableId = id || null;
    delete tf._inputName;
  }

  const flows = rawFlows.map(f => {
    const id = slugId(f['@_name'], 'f', usedIds);
    nameToId[f['@_name']] = id; nameToKind[f['@_name']] = 'flow';
    return { id, name: f['@_name'], units: text(f.units) || '', equation: xeqn(text(f.eqn) ?? '0'), sourceStockId: null, destStockId: null, biflow: false };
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
      warmupPeriod: 0, seed: null, stochasticTerms: false,
      outputVariables: stocks.map(s => s.id),
    },
  };

  return { model, warnings };
}
