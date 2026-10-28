// Model explanation — the assembled answer to "how does this work?"
//
// This is the engine half of Phase 2 in the October 2026 review plan
// (docs/reviews/2026-10/README.md): "Make the model comprehensible".
//
// The two questions a modeller actually asks about their own model are
// "how does this sub-model work?" and "how is this calculated?", and
// until now Loop could answer neither in a form a human could read. The
// Inspector shows an equation; the canvas shows a diagram; the run shows
// a time series. Nothing assembles them.
//
// **The answer is derived, never generated.** Every fact in here comes
// out of the model's own machinery — the equations, the reference graph,
// the loop detection, the validator, the evidence records — so an
// explanation cannot disagree with the model it describes. That is the
// same rule the AI analysis prompts follow (ADV-12: the AI explains what
// the engine found), and it is why this module is worth having on its
// own: most of the value needs no AI at all.
//
// **This is assembly, not new analysis.** The engine already computes
// every fact an explanation needs — `getReferencedVariables` for the
// outbound direction, `findVariableReferences` for the inbound one,
// `detectLoops` for the feedback structure, the validator for the
// warnings, the backing links for the evidence. None of it was surfaced
// anywhere a person could read it.
//
// Pure module: no DOM, no Supabase, no AI, no network. The UI is
// src/ui/visual-designer/panels/ExplainPanel.jsx (or wherever it lands);
// the conversational surface narrates what this module returns.

import { parseEquation, getReferencedVariables } from './equations.js';
import { findVariableReferences } from './variableUsage.js';
import { detectLoops } from './loops.js';
import { getSubscripts, elementsOfSubscripts, constantValueText } from './subscriptUtils.js';
import { isInterfaceDeclared, subModelPorts, subModelInterfaceIssues } from './subModelInterface.js';

export const VARIABLE_KINDS = ['stock', 'flow', 'auxiliary', 'constant', 'tableFunction'];

// The field a variable's *formula* lives in. A constant and a table
// function have no formula to expand.
const EQUATION_FIELD = {
  stock: 'initialEquation',
  flow: 'equation',
  auxiliary: 'equation',
};

// What to call that formula when showing it to a person.
const SOURCE_LABEL = {
  stock: 'Initial condition',
  flow: 'Equation',
  auxiliary: 'Equation',
  constant: 'Value',
  tableFunction: 'Curve',
};

// How deep the derivation tree expands by default. Four levels is enough
// to show where a number comes from without burying the reader; the
// depth cap is what keeps a feedback model from expanding forever.
export const DEFAULT_MAX_DEPTH = 4;

function listFor(model, kind) {
  switch (kind) {
    case 'stock': return model.stocks || [];
    case 'flow': return model.flows || [];
    case 'auxiliary': return model.auxiliaries || [];
    case 'constant': return model.constants || [];
    case 'tableFunction': return model.tableFunctions || [];
    default: return [];
  }
}

/**
 * Finds a variable by id, across every kind.
 * Returns { id, kind, variable } or null.
 */
export function findVariable(model, variableId) {
  for (const kind of VARIABLE_KINDS) {
    const found = listFor(model, kind).find(v => v && v.id === variableId);
    if (found) return { id: variableId, kind, variable: found };
  }
  return null;
}

/**
 * A name → variable index. Equations reference variables by NAME, not by
 * id, so resolving a reference means looking a name up.
 *
 * A duplicate name is warned about by the validator (W21). The first
 * occurrence wins here — and the ambiguity is reported rather than
 * hidden, because silently picking one of two variables with the same
 * name is how an explanation ends up confidently wrong.
 */
export function buildVariableIndex(model) {
  const byName = new Map();
  const duplicates = new Set();
  for (const kind of VARIABLE_KINDS) {
    for (const v of listFor(model, kind)) {
      if (!v || !v.name) continue;
      if (byName.has(v.name)) {
        duplicates.add(v.name);
        continue;
      }
      byName.set(v.name, { id: v.id, kind, variable: v });
    }
  }
  return { byName, duplicates };
}

// A variable's sub-model, honouring the legacy field name (ADR-024).
function subModelIdOf(v) {
  return v?.subModelId ?? v?.sectorId ?? null;
}

function makeContext(model, options = {}) {
  const { byName, duplicates } = buildVariableIndex(model);
  return {
    model,
    index: byName,
    duplicates,
    names: new Set(byName.keys()),
    astCache: new Map(),
    refMap: null,
    loopCache: options.loopCache ?? null,
    remainingNodes: options.maxNodes ?? Infinity,
    maxDepth: options.maxDepth ?? DEFAULT_MAX_DEPTH,
    validation: options.validation ?? null,
  };
}

function nameOfId(ctx, id) {
  if (!id) return null;
  const hit = findVariable(ctx.model, id);
  return hit ? hit.variable.name : id;
}

// Parses a variable's formula, once, and caches the result. Parsing is
// the expensive part of building a derivation, and the same formula is
// expanded many times over in a large model.
//
// The parser REJECTS an identifier that is not a variable in the model
// (equations.js:519), so a formula with a typo in a variable name is a
// PARSE ERROR, not a reference that resolves to nothing. That distinction
// matters here: the honest answer to "how is this calculated?" for a
// formula that cannot be parsed is to say so and quote the reason — not
// to show an empty tree, which reads as "this variable has no inputs".
function astFor(ctx, entry) {
  const field = EQUATION_FIELD[entry.kind];
  if (!field) return { ast: null, error: null };
  const expr = entry.variable[field];
  if (typeof expr !== 'string' || !expr.trim()) return { ast: null, error: null };
  if (ctx.astCache.has(entry.id)) return ctx.astCache.get(entry.id);
  const parsed = parseEquation(expr, ctx.names);
  const result = parsed.ok ? { ast: parsed.ast, error: null } : { ast: null, error: parsed.error };
  ctx.astCache.set(entry.id, result);
  return result;
}

// The variables a formula depends on, resolved to ids where possible.
// TIME and DATE are built-ins rather than variables, so they are skipped;
// anything else unresolved is reported as missing rather than dropped.
function referencesOf(ctx, entry) {
  const { ast } = astFor(ctx, entry);
  if (!ast) return [];
  const out = [];
  const seen = new Set();
  for (const name of getReferencedVariables(ast)) {
    const hit = ctx.index.get(name);
    if (!hit) {
      if (name === 'TIME' || name === 'DATE') continue;
      out.push({ name, id: null, kind: 'unknown', missing: true });
      continue;
    }
    if (seen.has(hit.id)) continue;
    seen.add(hit.id);
    out.push({ name, kind: hit.kind, id: hit.id, variable: hit.variable });
  }
  return out;
}

// Every variable's outbound references, computed once.
function referenceMap(ctx) {
  if (ctx.refMap) return ctx.refMap;
  const map = new Map();
  for (const kind of VARIABLE_KINDS) {
    for (const v of listFor(ctx.model, kind)) {
      map.set(v.id, referencesOf(ctx, { id: v.id, kind, variable: v }));
    }
  }
  ctx.refMap = map;
  return map;
}

function flowsInto(model, stockId) {
  return (model.flows || []).filter(f => f && f.destStockId === stockId);
}

function flowsOutOf(model, stockId) {
  return (model.flows || []).filter(f => f && f.sourceStockId === stockId);
}

function allLoops(ctx) {
  if (!ctx.loopCache) ctx.loopCache = detectLoops(ctx.model);
  return [...(ctx.loopCache.reinforcing || []), ...(ctx.loopCache.balancing || [])];
}

function loopsFor(ctx, variableId) {
  return allLoops(ctx)
    .filter(l => (l.nodeIds || []).includes(variableId))
    .map(l => ({
      stableId: l.stableId,
      id: l.id,
      type: l.type,
      label: l.label,
      nodeIds: l.nodeIds,
      members: (l.nodeIds || []).map(id => nameOfId(ctx, id)),
    }));
}

// The evidence and assumptions that back one element.
function backingFor(model, targetType, targetId) {
  const evidenceById = new Map((model.evidence || []).map(e => [e.id, e]));
  const assumptionById = new Map((model.assumptions || []).map(a => [a.id, a]));
  const out = [];
  for (const bl of model.backingLinks || []) {
    if (bl.targetType !== targetType || bl.targetId !== targetId) continue;
    const isEvidence = bl.recordType === 'evidence';
    const record = isEvidence ? evidenceById.get(bl.recordId) : assumptionById.get(bl.recordId);
    if (!record) continue; // a link to a deleted record is not a gap
    out.push({
      recordType: bl.recordType,
      id: record.id,
      name: record.name || record.id,
      detail: isEvidence ? (record.description || '') : (record.text || ''),
      source: record.source || '',
      strength: record.strength || '',
      contested: !!record.contested,
      dateCaptured: record.dateCaptured || '',
      pointCount: (record.dataPoints || []).length,
    });
  }
  return out;
}

// The validator's warnings that pertain to one variable. The validator
// formats every message as `Kind 'Name': …`, so the quoted name is a
// precise enough filter.
//
// **The explanation engine does not run the validator.** It reports what
// the validator already found; it never spends the caller's time
// re-deriving it. A caller that has no validation result simply gets no
// per-variable warnings — which is the right default, because an
// explanation panel that re-validates the whole model on every render
// would make the canvas slow.
function warningsFor(ctx, variable) {
  if (!ctx.validation) return [];
  const name = variable.name;
  if (!name) return [];
  return (ctx.validation.warnings || []).filter(w => w.includes(`'${name}'`));
}

function subscriptInfo(model, v) {
  const rangeIds = getSubscripts(v);
  if (rangeIds.length === 0) return null;
  const rangeById = {};
  for (const r of model.subscriptRanges || []) rangeById[r.id] = r;
  return {
    dimensions: rangeIds.map(id => ({
      id,
      name: rangeById[id]?.name || id,
      elements: (rangeById[id]?.elements || []).slice(),
    })),
    elementCount: elementsOfSubscripts(rangeIds, rangeById).length,
  };
}

function sourceOf(entry) {
  const { kind, variable } = entry;
  if (kind === 'constant') {
    return { label: SOURCE_LABEL.constant, text: constantValueText(variable.value) };
  }
  if (kind === 'tableFunction') {
    return { label: SOURCE_LABEL.tableFunction, text: `${(variable.xyData || []).length} point${(variable.xyData || []).length === 1 ? '' : 's'}` };
  }
  const field = EQUATION_FIELD[kind];
  return { label: SOURCE_LABEL[kind], text: typeof variable[field] === 'string' ? variable[field] : '' };
}

// ── The derivation tree ──────────────────────────────────────────────────────

function blankNode(entry) {
  return {
    id: entry.id,
    kind: entry.kind,
    name: entry.variable ? entry.variable.name : entry.name,
    units: entry.variable ? (entry.variable.units || '') : '',
    description: entry.variable ? (entry.variable.description || '') : '',
    source: null,
    children: [],
    inflows: [],
    outflows: [],
    cycle: false,
    truncated: false,
    missing: false,
    parseError: null,
    note: '',
  };
}

/**
 * Expands one variable into a tree showing what it is made of.
 *
 * `path` is the set of variables currently being expanded. A variable
 * already on the path is a FEEDBACK LOOP — in system dynamics that is the
 * normal case, not an error, so the node is marked and the expansion
 * stops. Without this, `Capacity → Utilisation → Emissions → Capacity`
 * would recurse forever.
 */
function expandNode(ctx, entry, path, depth) {
  const node = blankNode(entry);
  if (ctx.remainingNodes-- <= 0) {
    node.truncated = true;
    return node;
  }

  if (entry.missing) {
    node.missing = true;
    node.note = 'Not found in the model — the validator will flag this.';
    return node;
  }

  if (path.has(entry.id)) {
    node.cycle = true;
    node.note = 'Already shown above — this is a feedback loop.';
    return node;
  }

  const nextPath = new Set(path);
  nextPath.add(entry.id);

  node.source = sourceOf(entry);

  // A constant and a table function are LEAVES: there is nothing under
  // them to expand. The depth cap is checked after this, not before, so a
  // constant is never reported as "expansion stopped here" — which would
  // read as "something is under this" and there is not.
  if (entry.kind === 'constant' || entry.kind === 'tableFunction') return node;

  if (depth >= ctx.maxDepth) {
    node.truncated = true;
    node.note = `Expansion stopped at depth ${ctx.maxDepth}.`;
    return node;
  }

  // A formula that cannot be parsed (a typo in a variable name, a
  // missing bracket) is reported rather than shown as an empty tree.
  const { error } = astFor(ctx, entry);
  if (error) {
    node.parseError = error;
    node.note = `This formula could not be read: ${error}`;
    return node;
  }

  for (const ref of referencesOf(ctx, entry)) {
    if (ctx.remainingNodes <= 0) { node.truncated = true; break; }
    if (ref.missing) {
      const missing = blankNode({ id: null, kind: 'unknown', name: ref.name });
      missing.missing = true;
      missing.note = 'Not found in the model — the validator will flag this.';
      node.children.push(missing);
      continue;
    }
    node.children.push(expandNode(ctx, ref, nextPath, depth + 1));
  }

  if (entry.kind === 'stock') {
    for (const flow of flowsInto(ctx.model, entry.id)) {
      if (ctx.remainingNodes <= 0) { node.truncated = true; break; }
      node.inflows.push(expandNode(ctx, { id: flow.id, kind: 'flow', variable: flow }, nextPath, depth + 1));
    }
    for (const flow of flowsOutOf(ctx.model, entry.id)) {
      if (ctx.remainingNodes <= 0) { node.truncated = true; break; }
      node.outflows.push(expandNode(ctx, { id: flow.id, kind: 'flow', variable: flow }, nextPath, depth + 1));
    }
  }

  return node;
}

/**
 * The derivation tree for one variable: its formula, and everything that
 * formula is made of, expanded to a bounded depth.
 */
export function buildDerivation(model, variableId, options = {}) {
  const ctx = makeContext(model, options);
  const target = findVariable(model, variableId);
  if (!target) return null;
  return expandNode(ctx, target, new Set(), 0);
}

// ── explainVariable ──────────────────────────────────────────────────────────

/**
 * Everything known about one variable, assembled for a person to read.
 *
 * Returns null when the id names nothing in the model.
 */
export function explainVariable(model, variableId, options = {}) {
  const ctx = makeContext(model, options);
  const entry = findVariable(model, variableId);
  if (!entry) return null;

  const v = entry.variable;
  const { id, kind } = entry;

  // The target type a backing link uses for this kind of variable.
  const targetType = kind === 'stock' ? 'stock' : kind === 'flow' ? 'flow' : 'variable';

  const references = (findVariableReferences(model, id) || []).map(r => ({
    kind: r.kind,
    id: r.id,
    name: r.name,
    via: r.via,
  }));

  const links = (model.causalLinks || [])
    .filter(l => l && (l.fromId === id || l.toId === id))
    .map(l => ({
      id: l.id,
      from: nameOfId(ctx, l.fromId),
      to: nameOfId(ctx, l.toId),
      direction: l.fromId === id ? 'outgoing' : 'incoming',
      polarity: l.polarity || '?',
      description: l.description || '',
    }));

  const goals = (model.goals || [])
    .filter(g => g && g.variableId === id)
    .map(g => ({
      id: g.id,
      label: g.label || '',
      metric: g.metric || '',
      operator: g.operator || '',
      target: g.target,
    }));

  const smId = subModelIdOf(v);
  const sm = (model.subModels || []).find(s => s && s.id === smId) || null;

  return {
    id,
    kind,
    name: v.name,
    units: v.units || '',
    description: v.description || '',
    source: sourceOf(entry),
    derivation: expandNode(ctx, entry, new Set(), 0),
    // What depends on this variable.
    references,
    // The causal links touching it.
    links,
    // The feedback loops it sits in.
    loops: loopsFor(ctx, id),
    // The goals that measure it.
    goals,
    // The evidence and assumptions behind it.
    backing: backingFor(model, targetType, id),
    // What the validator says about it.
    warnings: warningsFor(ctx, v),
    subModel: sm ? { id: sm.id, name: sm.name, color: sm.color || null } : null,
    subscripts: subscriptInfo(model, v),
    // For a stock, the flows that move it (names only — the derivation
    // above carries the full nodes).
    flows: kind === 'stock' ? {
      inflows: flowsInto(model, id).map(f => f.name),
      outflows: flowsOutOf(model, id).map(f => f.name),
    } : null,
    // Set when the model has two variables with this name — the validator
    // warns about it (W21), and an explanation that silently picked one
    // would be confidently wrong.
    ambiguous: ctx.duplicates.has(v.name) ? [v.name] : [],
  };
}

// ── peekVariable ─────────────────────────────────────────────────────────────

// The one-line answer behind a hover: what is this name in the formula?
//
// Read from the same index the explanation uses, cached per model object.
// A hover must not rebuild a 300-variable index, and the codebase's contract
// (a model is replaced, never mutated) makes identity a sound key — a canvas
// drag replaces `model.graph` but keeps these arrays, so a drag does not
// invalidate the cache.
//
// Deliberately NOT explainVariable: this runs on every hover, so it skips
// loop detection, evidence assembly and the derivation tree — all of which
// the "How this works" panel already has, once, for the selected node.
const INDEX_CACHE = new WeakMap();

function indexFor(model) {
  let cached = INDEX_CACHE.get(model);
  if (!cached) {
    const { byName, duplicates } = buildVariableIndex(model);
    const byId = new Map();
    for (const entry of byName.values()) byId.set(entry.id, entry);
    cached = { byName, byId, duplicates };
    INDEX_CACHE.set(model, cached);
  }
  return cached;
}

/**
 * What a name refers to, for a hover. `ref` is an id, a name, or
 * `{ id?, name }`. Returns null for a built-in (TIME/DATE): there is nothing
 * to describe, and the reading view shows it as plain text.
 */
export function peekVariable(model, ref, options = {}) {
  if (!model || !ref) return null;
  const name = typeof ref === 'string' ? ref : ref.name;
  if (!name) return null;
  if (name === 'TIME' || name === 'DATE') return null;

  const { byName, byId, duplicates } = indexFor(model);
  const byIdHit = (typeof ref === 'object' && ref.id) ? byId.get(ref.id) : null;
  const entry = byIdHit || byName.get(name) || null;

  if (!entry) {
    // A name a formula uses that resolves to nothing is a validator error,
    // not a gap in the peek — say so rather than showing an empty card.
    return {
      id: null,
      name,
      kind: 'unknown',
      units: '',
      description: '',
      documented: false,
      source: null,
      subModel: null,
      missing: true,
      ambiguous: false,
      element: options.element || null,
    };
  }

  const v = entry.variable;
  const smId = subModelIdOf(v);
  const sm = (model.subModels || []).find(s => s && s.id === smId) || null;
  return {
    id: entry.id,
    name: v.name,
    kind: entry.kind,
    units: v.units || '',
    description: v.description || '',
    documented: !!String(v.description || '').trim(),
    source: sourceOf(entry),
    subModel: sm ? { id: sm.id, name: sm.name, color: sm.color || null } : null,
    missing: false,
    ambiguous: duplicates.has(v.name),
    element: options.element || null,
  };
}

// ── explainSubModel ──────────────────────────────────────────────────────────

/**
 * Everything known about one sub-model — including, most importantly,
 * its BOUNDARY: what it takes in from outside, and what it feeds to the
 * outside. That boundary is what "how does this sub-model work?" really
 * means, and no tool in the field surfaces it.
 */
export function explainSubModel(model, subModelId, options = {}) {
  const ctx = makeContext(model, options);
  const subModel = (model.subModels || []).find(sm => sm && sm.id === subModelId);
  if (!subModel) return null;

  const members = [];
  for (const kind of ['stock', 'flow', 'auxiliary', 'constant']) {
    for (const v of listFor(model, kind)) {
      if (subModelIdOf(v) !== subModelId) continue;
      members.push({
        id: v.id,
        kind,
        name: v.name,
        units: v.units || '',
        description: v.description || '',
      });
    }
  }
  const memberIds = new Set(members.map(m => m.id));
  const refMap = referenceMap(ctx);

  // The boundary, by equation: what an inside formula reads from
  // outside, and what an outside formula reads from inside.
  const inputs = [];
  const outputs = [];
  const seenInput = new Set();
  const seenOutput = new Set();

  for (const member of members) {
    for (const ref of refMap.get(member.id) || []) {
      if (ref.missing || ref.id === null) continue;
      if (memberIds.has(ref.id)) continue;
      const key = `${ref.id}::equation`;
      if (seenInput.has(key)) continue;
      seenInput.add(key);
      inputs.push({ id: ref.id, name: ref.name, kind: ref.kind, via: 'equation', from: member.name });
    }
  }

  for (const [variableId, refs] of refMap.entries()) {
    if (memberIds.has(variableId)) continue;
    const outside = findVariable(ctx.model, variableId);
    for (const ref of refs) {
      if (ref.missing || ref.id === null) continue;
      if (!memberIds.has(ref.id)) continue;
      const key = `${ref.id}::equation`;
      if (seenOutput.has(key)) continue;
      seenOutput.add(key);
      outputs.push({ id: ref.id, name: ref.name, kind: ref.kind, via: 'equation', to: outside ? outside.variable.name : variableId });
    }
  }

  // The boundary, by accumulation: a flow inside the sub-model that
  // moves an outside stock, or an outside flow that moves an inside one.
  // The equation boundary cannot see these — they are structural, not
  // algebraic.
  for (const flow of model.flows || []) {
    if (!flow) continue;
    const flowInside = memberIds.has(flow.id);
    const destInside = flow.destStockId && memberIds.has(flow.destStockId);
    const sourceInside = flow.sourceStockId && memberIds.has(flow.sourceStockId);
    if (flowInside && flow.destStockId && !destInside) {
      const key = `${flow.destStockId}::flow`;
      if (!seenOutput.has(key)) {
        seenOutput.add(key);
        outputs.push({ id: flow.destStockId, name: nameOfId(ctx, flow.destStockId), kind: 'stock', via: 'flow', to: flow.name });
      }
    }
    if (flowInside && flow.sourceStockId && !sourceInside) {
      const key = `${flow.sourceStockId}::flow`;
      if (!seenInput.has(key)) {
        seenInput.add(key);
        inputs.push({ id: flow.sourceStockId, name: nameOfId(ctx, flow.sourceStockId), kind: 'stock', via: 'flow', from: flow.name });
      }
    }
    if (!flowInside && destInside) {
      const key = `${flow.id}::flow`;
      if (!seenInput.has(key)) {
        seenInput.add(key);
        inputs.push({ id: flow.id, name: flow.name, kind: 'flow', via: 'flow', from: nameOfId(ctx, flow.sourceStockId) });
      }
    }
    if (!flowInside && sourceInside) {
      const key = `${flow.id}::flow`;
      if (!seenOutput.has(key)) {
        seenOutput.add(key);
        outputs.push({ id: flow.id, name: flow.name, kind: 'flow', via: 'flow', to: nameOfId(ctx, flow.destStockId) });
      }
    }
  }

  // The internal accumulation structure: which flow moves which stock.
  const internalFlows = (model.flows || [])
    .filter(f => f && memberIds.has(f.id))
    .map(f => ({
      id: f.id,
      name: f.name,
      from: f.sourceStockId ? nameOfId(ctx, f.sourceStockId) : null,
      to: f.destStockId ? nameOfId(ctx, f.destStockId) : null,
      fromInside: f.sourceStockId ? memberIds.has(f.sourceStockId) : null,
      toInside: f.destStockId ? memberIds.has(f.destStockId) : null,
      description: f.description || '',
    }));

  const stocks = members
    .filter(m => m.kind === 'stock')
    .map(m => ({
      id: m.id,
      name: m.name,
      units: m.units,
      inflows: flowsInto(model, m.id).map(f => ({ id: f.id, name: f.name, inside: memberIds.has(f.id) })),
      outflows: flowsOutOf(model, m.id).map(f => ({ id: f.id, name: f.name, inside: memberIds.has(f.id) })),
    }));

  const backedTargets = members.filter(m => backingFor(model, m.kind === 'stock' ? 'stock' : m.kind === 'flow' ? 'flow' : 'variable', m.id).length > 0).length;

  return {
    id: subModel.id,
    name: subModel.name,
    color: subModel.color || null,
    description: subModel.description || '',
    members,
    memberCount: members.length,
    stocks,
    internalFlows,
    boundary: { inputs, outputs },
    // ADR-042: 'declared' when the sub-model keeps its boundary through
    // ports; 'open' (pure grouping) otherwise.
    interface: isInterfaceDeclared(subModel) ? 'declared' : 'open',
    ports: subModelPorts(model, subModelId),
    interfaceIssues: subModelInterfaceIssues(model, subModelId),
    // `loops: false` skips the feedback-loop search. That search runs over
    // the WHOLE model, so each sub-model costs a full pass; the Explorer
    // leaves loops out of a sub-model's card for that reason. The MCP keeps
    // them, since its answer is about the structure.
    loops: options.loops === false
      ? []
      : allLoops(ctx)
        .filter(l => (l.nodeIds || []).some(id => memberIds.has(id)))
        .map(l => ({
          stableId: l.stableId,
          type: l.type,
          label: l.label,
          members: (l.nodeIds || []).map(id => nameOfId(ctx, id)),
        })),
    goals: (model.goals || [])
      .filter(g => g && members.some(m => m.id === g.variableId))
      .map(g => ({ id: g.id, label: g.label || '', metric: g.metric || '', operator: g.operator || '', target: g.target })),
    evidenceCoverage: { backed: backedTargets, total: members.length },
  };
}

// ── explainModel ─────────────────────────────────────────────────────────────

/**
 * A compact structural summary of the whole model.
 *
 * Deliberately a summary and not a per-variable dump: on a 500-variable
 * model the full explanation of every element is far too much to put in
 * front of a person or a language model. This is the map; the focused
 * explanations are the detail.
 */
export function explainModel(model, options = {}) {
  const ctx = makeContext(model, options);
  const validation = ctx.validation || { errors: [], warnings: [] };

  const variables = [];
  for (const kind of VARIABLE_KINDS) {
    for (const v of listFor(ctx.model, kind)) {
      variables.push({
        id: v.id,
        name: v.name,
        kind,
        units: v.units || '',
        subModelId: subModelIdOf(v),
      });
    }
  }

  const loopCache = options.loopCache ?? detectLoops(ctx.model);
  const allLoops = [...(loopCache.reinforcing || []), ...(loopCache.balancing || [])];

  return {
    name: ctx.model.name || 'Untitled model',
    description: ctx.model.description || '',
    notes: ctx.model.notes || '',
    counts: {
      stocks: (ctx.model.stocks || []).length,
      flows: (ctx.model.flows || []).length,
      auxiliaries: (ctx.model.auxiliaries || []).length,
      constants: (ctx.model.constants || []).length,
      tableFunctions: (ctx.model.tableFunctions || []).length,
      subModels: (ctx.model.subModels || []).length,
      causalLinks: (ctx.model.causalLinks || []).length,
      goals: (ctx.model.goals || []).length,
      evidence: (ctx.model.evidence || []).length,
      assumptions: (ctx.model.assumptions || []).length,
    },
    subModels: (ctx.model.subModels || []).map(sm => ({
      id: sm.id,
      name: sm.name,
      color: sm.color || null,
      memberCount: variables.filter(v => v.subModelId === sm.id).length,
    })),
    variables,
    loops: allLoops.map(l => ({
      stableId: l.stableId,
      type: l.type,
      label: l.label,
      members: (l.nodeIds || []).map(id => nameOfId(ctx, id)),
    })),
    goals: (ctx.model.goals || []).map(g => ({
      id: g.id,
      label: g.label || '',
      variable: nameOfId(ctx, g.variableId),
      metric: g.metric || '',
      operator: g.operator || '',
      target: g.target,
    })),
    evidence: (ctx.model.evidence || []).map(e => ({
      id: e.id,
      type: e.type || 'data',
      description: e.description || '',
      source: e.source || '',
      strength: e.strength || '',
      pointCount: (e.dataPoints || []).length,
    })),
    assumptions: (ctx.model.assumptions || []).map(a => ({
      id: a.id,
      text: a.text || '',
      contested: !!a.contested,
      confidence: a.confidence || '',
    })),
    warnings: validation.warnings || [],
    errors: validation.errors || [],
    // Names that appear on more than one variable — the validator warns
    // about these (W21) and they make any name-based resolution
    // ambiguous.
    ambiguousNames: [...ctx.duplicates],
  };
}

// ── Finding the element a question is about ──────────────────────────────────

// A word character, for the boundary check below.
function isWordChar(ch) {
  return /[a-z0-9_]/i.test(ch);
}

// Where does `name` appear in `text` as a whole word? -1 if it does not.
//
// The boundary matters: without it, a model with "Rate" and "Base rate"
// would match the question "how does base rate work" on BOTH, and a
// question about "Capacity" would match a variable called "Capacity
// factor".
function indexOfName(text, name) {
  if (!name) return -1;
  let from = 0;
  while (from <= text.length - name.length) {
    const at = text.indexOf(name, from);
    if (at < 0) return -1;
    const before = at > 0 ? text[at - 1] : ' ';
    const after = at + name.length < text.length ? text[at + name.length] : ' ';
    if (!isWordChar(before) && !isWordChar(after)) return at;
    from = at + 1;
  }
  return -1;
}

/**
 * Works out which element a question is about, DETERMINISTICALLY.
 *
 * This is the retrieval problem, and it is the one that decides whether
 * the conversational surface is trustworthy. An assistant asked "how is
 * Capacity calculated?" over a 500-variable model cannot be handed the
 * whole model and left to work it out — and if it is, it will sometimes
 * pick the wrong variable and answer confidently about it.
 *
 * So the app resolves the question against the model's own element names
 * first, and only asks the AI to *narrate* what that resolution found.
 *
 * The rules:
 *  1. An element named in the question wins, earliest mention first;
 *     on a tie, the LONGER name wins — so "Supply chain" beats "Supply",
 *     and "Capacity factor" beats "Capacity" when the question says
 *     "Capacity factor".
 *  2. If the question names nothing, there is no focus, and the model
 *     summary is given instead — the question is a general one.
 *  3. A name that is on TWO DIFFERENT elements is ambiguous, and is
 *     reported rather than guessed at. (Two elements sharing a name is
 *     what the validator warns about, W21.)
 *
 * Returns { kind, variableKind, id, name, ambiguous, candidates } where
 * kind is 'variable' | 'subModel' — the same distinction the context
 * bundle uses — and variableKind is the specific kind of a variable
 * ('stock', 'flow', 'auxiliary', 'constant', 'tableFunction').
 */
export function resolveExplanationFocus(model, question) {
  const text = String(question || '').toLowerCase();

  const candidates = [];
  for (const [variableKind, list] of [
    ['stock', model.stocks], ['flow', model.flows], ['auxiliary', model.auxiliaries],
    ['constant', model.constants], ['tableFunction', model.tableFunctions],
  ]) {
    for (const v of list || []) {
      if (v && v.name) candidates.push({ kind: 'variable', variableKind, id: v.id, name: v.name });
    }
  }
  for (const sm of model.subModels || []) {
    if (sm && sm.name) candidates.push({ kind: 'subModel', variableKind: 'subModel', id: sm.id, name: sm.name });
  }

  if (!text.trim()) {
    return { kind: null, variableKind: null, id: null, name: null, ambiguous: false, candidates };
  }

  // Every element whose name appears in the question, with where.
  const hits = [];
  for (const c of candidates) {
    const at = indexOfName(text, String(c.name).toLowerCase());
    if (at >= 0) hits.push({ ...c, at, nameLength: String(c.name).length });
  }

  if (hits.length === 0) {
    return { kind: null, variableKind: null, id: null, name: null, ambiguous: false, candidates };
  }

  // Earliest mention first.
  const earliestAt = hits.reduce((min, h) => (h.at < min ? h.at : min), hits[0].at);
  const atEarliest = hits.filter(h => h.at === earliestAt);

  // Then the most specific name: "Capacity factor" rather than "Capacity"
  // when the question says "Capacity factor". Both start at the same
  // place, so length is what separates them.
  const longest = atEarliest.reduce((max, h) => (h.nameLength > max.nameLength ? h : max), atEarliest[0]);
  const sameName = atEarliest.filter(h => h.nameLength === longest.nameLength);

  // Two DIFFERENT elements with the SAME name: genuinely ambiguous, and
  // guessing is how an explanation ends up confidently wrong.
  const distinctIds = new Set(sameName.map(h => `${h.kind}:${h.id}`));
  if (distinctIds.size > 1) {
    return { kind: null, variableKind: null, id: null, name: null, ambiguous: true, candidates: sameName };
  }

  return {
    kind: longest.kind,
    variableKind: longest.variableKind,
    id: longest.id,
    name: longest.name,
    ambiguous: false,
    candidates,
  };
}

// ── Rendering the context for a language model ───────────────────────────────

// How many element names to list when there is no focus. A 500-variable
// model would blow the prompt, and a list that long helps nobody.
const MAX_LISTED_ELEMENTS = 40;

function treeToText(node, indent = 0, lines = []) {
  const pad = ' '.repeat(indent);
  const units = node.units ? `, ${node.units}` : '';
  let line = `${pad}${node.name} (${node.kind}${units})`;
  if (node.cycle) line += ' — already shown above, this is a feedback loop';
  else if (node.truncated) line += ' — expansion stopped here';
  else if (node.parseError) line += ` — could not be read: ${node.parseError}`;
  lines.push(line);
  if (node.source) {
    lines.push(node.source.label === 'Value' ? `${pad}  = ${node.source.text}` : `${pad}  ${node.source.label}: ${node.source.text}`);
  }
  for (const child of node.children || []) treeToText(child, indent + 2, lines);
  for (const f of node.inflows || []) { lines.push(`${pad}  + inflow`); treeToText(f, indent + 2, lines); }
  for (const f of node.outflows || []) { lines.push(`${pad}  - outflow`); treeToText(f, indent + 2, lines); }
  return lines;
}

/**
 * Renders an explanation context as text, for a prompt.
 *
 * The point of going through the explanation engine rather than dumping
 * the model JSON into the prompt is that the AI is handed FACTS, not raw
 * structure to interpret. It cannot misread a relationship, because it
 * is never given one to misread — it is given the relationship the engine
 * derived.
 */
export function renderExplanationContext(context) {
  if (!context) return '';
  const { model: summary, focus, focusKind } = context;
  const lines = [];

  lines.push(`Model: ${summary.name}`);
  if (summary.description) lines.push(`Purpose: ${summary.description}`);
  lines.push(`Structure: ${summary.counts.stocks} stocks, ${summary.counts.flows} flows, ${summary.counts.auxiliaries} auxiliaries, ${summary.counts.constants} constants, ${summary.counts.tableFunctions} table functions, ${summary.counts.subModels} sub-models, ${summary.counts.causalLinks} causal links, ${summary.counts.goals} goals.`);
  if (summary.counts.evidence) lines.push(`Evidence records: ${summary.counts.evidence}. Assumptions: ${summary.counts.assumptions}.`);

  if (summary.subModels.length) {
    lines.push(`Sub-models: ${summary.subModels.map(sm => `${sm.name} (${sm.memberCount} members)`).join('; ')}`);
  }
  if (summary.loops.length) {
    lines.push(`Feedback loops in the model: ${summary.loops.map(l => `${l.type === 'R' ? 'reinforcing' : 'balancing'} ${l.label} (${l.members.join(' → ')})`).join('; ')}`);
  }
  if (summary.goals.length) {
    lines.push(`Goals: ${summary.goals.map(g => `${g.label || g.variable} — ${g.metric} ${g.operator} ${g.target}`).join('; ')}`);
  }
  if (summary.evidence.length) {
    lines.push(`Evidence: ${summary.evidence.map(e => `${e.description}${e.source ? ` (${e.source})` : ''}`).join('; ')}`);
  }
  if (summary.assumptions.length) {
    lines.push(`Assumptions: ${summary.assumptions.map(a => `${a.text}${a.contested ? ' (contested)' : ''}`).join('; ')}`);
  }

  const listed = summary.variables.slice(0, MAX_LISTED_ELEMENTS);
  lines.push(`Elements: ${listed.map(v => `${v.name} (${v.kind}${v.units ? `, ${v.units}` : ''})`).join('; ')}${summary.variables.length > listed.length ? `; … and ${summary.variables.length - listed.length} more` : ''}`);

  if (focusKind === 'variable' && focus) {
    lines.push('');
    lines.push(`The question is about: ${focus.name} (${focus.kind}${focus.units ? `, ${focus.units}` : ''})`);
    if (focus.description) lines.push(`Its description: ${focus.description}`);
    if (focus.source) {
      lines.push(focus.source.label === 'Value' ? `Its value: ${focus.source.text}` : `Its ${focus.source.label.toLowerCase()}: ${focus.source.text}`);
    }
    if (focus.derivation) {
      lines.push('How it is calculated:');
      lines.push(...treeToText(focus.derivation, 2));
    }
    const usedBy = (focus.references || []).filter(r => r.via !== 'goal' && r.via !== 'referenceMode');
    if (usedBy.length) lines.push(`Used by: ${usedBy.map(r => `${r.name} (via ${r.via})`).join('; ')}`);
    if (focus.goals?.length) lines.push(`Goals on it: ${focus.goals.map(g => `${g.label || g.variable} — ${g.metric} ${g.operator} ${g.target}`).join('; ')}`);
    if (focus.loops?.length) lines.push(`Feedback loops it sits in: ${focus.loops.map(l => `${l.type === 'R' ? 'reinforcing' : 'balancing'}: ${l.members.join(' → ')}`).join('; ')}`);
    if (focus.backing?.length) lines.push(`Evidence behind it: ${focus.backing.map(b => `${b.recordType}: ${b.detail}${b.contested ? ' (contested)' : ''}${b.source ? ` — ${b.source}` : ''}`).join('; ')}`);
    if (focus.warnings?.length) lines.push(`What the validator says about it: ${focus.warnings.join(' | ')}`);
  }

  if (focusKind === 'subModel' && focus) {
    lines.push('');
    lines.push(`The question is about the sub-model: ${focus.name} (${focus.memberCount} members)`);
    lines.push(`It holds: ${focus.members.map(m => `${m.name} (${m.kind})`).join('; ')}`);
    for (const s of focus.stocks || []) {
      lines.push(`  ${s.name}: in ${s.inflows.map(f => f.name).join(', ') || '—'}, out ${s.outflows.map(f => f.name).join(', ') || '—'}`);
    }
    const into = focus.boundary?.inputs || [];
    const out = focus.boundary?.outputs || [];
    lines.push(`It takes in from outside: ${into.length ? into.map(i => `${i.name} (${i.kind}, via ${i.via})`).join('; ') : 'nothing — it is self-contained'}`);
    lines.push(`It feeds to the outside: ${out.length ? out.map(o => `${o.name} (${o.kind}, via ${o.via})`).join('; ') : 'nothing — nothing outside uses it'}`);
    if (focus.loops?.length) lines.push(`Feedback loops it sits in: ${focus.loops.map(l => `${l.type === 'R' ? 'reinforcing' : 'balancing'}: ${l.members.join(' → ')}`).join('; ')}`);
    if (focus.goals?.length) lines.push(`Goals on its members: ${focus.goals.map(g => `${g.label || g.variable} — ${g.metric} ${g.operator} ${g.target}`).join('; ')}`);
    lines.push(`Evidence: ${focus.evidenceCoverage.backed} of ${focus.evidenceCoverage.total} members backed.`);
  }

  return lines.join('\n');
}

// ── The bundle a language model would be given ──────────────────────────────

/**
 * The context bundle for the conversational surface.
 *
 * The AI narrates what this returns; it is never asked to work out a
 * mechanism. That is the whole discipline (ADV-12) applied to structure
 * instead of results.
 */
export function buildExplanationContext(model, options = {}) {
  options = { ...options, loopCache: options.loopCache ?? detectLoops(model) };
  const summary = explainModel(model, options);
  const focus = options.variableId
    ? explainVariable(model, options.variableId, options)
    : options.subModelId
      ? explainSubModel(model, options.subModelId, options)
      : null;
  return {
    model: summary,
    focus,
    focusKind: options.variableId ? 'variable' : options.subModelId ? 'subModel' : null,
    question: options.question || null,
  };
}

/**
 * Builds the context bundle for a QUESTION, resolving which element the
 * question is about first.
 *
 * This is the seam the conversational surface uses: the app decides what
 * the question is about, and the AI is handed the facts about that
 * element. An assistant that was handed the whole model and asked to
 * work it out would sometimes pick the wrong variable and answer
 * confidently about it.
 */
export function buildQuestionContext(model, question, options = {}) {
  const resolved = resolveExplanationFocus(model, question);
  const context = buildExplanationContext(model, {
    ...options,
    variableId: resolved.kind === 'variable' ? resolved.id : null,
    subModelId: resolved.kind === 'subModel' ? resolved.id : null,
    question,
  });
  // `focus` stays the EXPLANATION (as it is everywhere else);
  // `resolved` is the retrieval result that chose it. Spreading `focus:
  // resolved` over the top would quietly replace the explanation with the
  // name-only resolution — and the renderer would then have no derivation
  // to show, which is the whole answer.
  return { ...context, resolved, ambiguous: resolved.ambiguous };
}
