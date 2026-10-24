// Declared sub-model interfaces (ports) — see
// docs/decisions/ADR-042-sub-model-interfaces-testing-and-library.md.
//
// A sub-model can opt in to a declared interface (`interface: 'declared'`
// on its registry entry). Its boundary then runs through ports, flagged on
// ordinary members with `port`:
//
//   'in'   — an auxiliary inside the sub-model whose equation reads the
//            outside variable that feeds it (a pass-through). Inside
//            equations read the port, never the outside variable. Stella's
//            ghost-as-input, built from an aux the engine already knows.
//   'out'  — any member that outside equations may read.
//   'flow' — a member flow that fills or drains an outside stock, or a
//            member stock that an outside flow fills or drains. Already on
//            the boundary, so outside equations may read it too.
//
// The engine never reads `interface` or `port` (the ADR-007/024 rule):
// a declared model compiles to the same flat model, and a pass-through
// aux adds no state, so declaring an interface leaves every run
// bit-identical (tests/engine/subModelInterface.test.js).
//
// Pure: no React, no DOM, no Math.random. Ids are derived from the ids
// already in the model, so declaring the same sub-model twice from the
// same model gives the same result.

import { parseEquation, getReferencedVariables, renameIdentifierInEquation, BARE_IDENT_RE } from './equations.js';
import { getSubscripts } from './subscriptUtils.js';
import { parseUnitString, compareUnits, formatUnitFactor, unitFactorMagnitude } from './units.js';

export const PORT_KINDS = ['in', 'out', 'flow'];

const KIND_LIST = [
  ['stock', 'stocks'],
  ['flow', 'flows'],
  ['auxiliary', 'auxiliaries'],
  ['constant', 'constants'],
];

const EQUATION_FIELD = { stock: 'initialEquation', flow: 'equation', auxiliary: 'equation' };

export function isInterfaceDeclared(subModel) {
  return subModel?.interface === 'declared';
}

function subModelIdOf(v) {
  return v?.subModelId ?? v?.sectorId ?? null;
}

function allVariables(model) {
  const out = [];
  for (const [kind, key] of KIND_LIST) {
    for (const v of model[key] || []) if (v) out.push({ kind, key, variable: v });
  }
  return out;
}

// Every equation text a variable carries: its main equation and any
// per-element overrides.
function equationTexts(kind, v) {
  const field = EQUATION_FIELD[kind];
  if (!field) return [];
  const texts = [v[field]];
  if (v.exceptEquations) texts.push(...Object.values(v.exceptEquations));
  return texts.filter(t => typeof t === 'string' && t.trim() !== '');
}

// The ids of the variables a variable's equations read. A table function
// named in LOOKUP is data, not a variable, and is not in `byName`, so it
// never counts as a boundary crossing.
function referencedIds(kind, v, byName) {
  const ids = new Set();
  const names = new Set(byName.keys());
  for (const text of equationTexts(kind, v)) {
    const parsed = parseEquation(text, names);
    if (!parsed.ok) continue;
    for (const name of getReferencedVariables(parsed.ast)) {
      const hit = byName.get(name);
      if (hit && hit.variable.id !== v.id) ids.add(hit.variable.id);
    }
  }
  return ids;
}

function indexByName(model) {
  const byName = new Map();
  const byId = new Map();
  for (const entry of allVariables(model)) {
    if (!byName.has(entry.variable.name)) byName.set(entry.variable.name, entry);
    byId.set(entry.variable.id, entry);
  }
  return { byName, byId };
}

/** The declared ports of one sub-model, in model order. */
export function subModelPorts(model, subModelId) {
  return allVariables(model)
    .filter(({ variable }) => subModelIdOf(variable) === subModelId && PORT_KINDS.includes(variable.port))
    .map(({ kind, variable }) => ({
      id: variable.id,
      name: variable.name,
      kind,
      port: variable.port,
      units: variable.units || '',
      description: variable.description || '',
    }));
}

/**
 * Where a declared sub-model's boundary is crossed without going through
 * a port. Returns [] for a sub-model that has not declared its interface:
 * an open sub-model is pure grouping, as ADR-024 left it.
 *
 * Each issue is { type, variableId, message }. Types:
 *   'port-kind'       — a port flag on the wrong kind of variable
 *   'undeclared-input'  — an inside equation reads an outside variable
 *   'undeclared-output' — an outside equation reads a member that is not an output or flow port
 *   'undeclared-flow'   — a flow crosses the boundary without a flow port
 *   'port-units'        — an input port's units differ from its source's
 */
export function subModelInterfaceIssues(model, subModelId) {
  const subModel = (model?.subModels || []).find(sm => sm && sm.id === subModelId);
  if (!isInterfaceDeclared(subModel)) return [];
  const { byName, byId } = indexByName(model);
  const issues = [];
  const label = subModel.name || 'Sub-model';
  const isMember = id => subModelIdOf(byId.get(id)?.variable) === subModelId;

  for (const { kind, variable } of allVariables(model)) {
    const inside = subModelIdOf(variable) === subModelId;
    if (inside && variable.port) {
      const wrongKind =
        !PORT_KINDS.includes(variable.port) ||
        (variable.port === 'in' && kind !== 'auxiliary') ||
        (variable.port === 'flow' && kind !== 'flow' && kind !== 'stock');
      if (wrongKind) {
        issues.push({
          type: 'port-kind',
          variableId: variable.id,
          message: `Sub-model '${label}': '${variable.name}' cannot be a '${variable.port}' port. Input ports are auxiliaries; flow ports are flows or stocks.`,
        });
      }
    }

    if (inside && variable.port === 'in' && kind === 'auxiliary') {
      const issue = portUnitsIssue(variable, byName, label);
      if (issue) issues.push(issue);
    }

    for (const refId of referencedIds(kind, variable, byName)) {
      const ref = byId.get(refId).variable;
      if (inside && !isMember(refId) && variable.port !== 'in') {
        issues.push({
          type: 'undeclared-input',
          variableId: variable.id,
          message: `Sub-model '${label}': '${variable.name}' reads '${ref.name}' from outside without an input port.`,
        });
      }
      if (!inside && isMember(refId) && ref.port !== 'out' && ref.port !== 'flow') {
        issues.push({
          type: 'undeclared-output',
          variableId: refId,
          message: `Sub-model '${label}': '${variable.name}' reads '${ref.name}', which is not an output port.`,
        });
      }
    }
  }

  for (const flow of model.flows || []) {
    if (!flow) continue;
    const flowInside = subModelIdOf(flow) === subModelId;
    for (const stockId of [flow.sourceStockId, flow.destStockId]) {
      if (!stockId || !byId.has(stockId)) continue;
      const stockInside = isMember(stockId);
      if (flowInside === stockInside) continue;
      const stock = byId.get(stockId).variable;
      const portHolder = flowInside ? flow : stock;
      if (portHolder.port === 'flow') continue;
      issues.push({
        type: 'undeclared-flow',
        variableId: portHolder.id,
        message: flowInside
          ? `Sub-model '${label}': flow '${flow.name}' moves '${stock.name}' outside the sub-model but is not a flow port.`
          : `Sub-model '${label}': stock '${stock.name}' is moved by '${flow.name}' from outside but is not a flow port.`,
      });
    }
  }

  return issues;
}

// The equation-level units check (validator W7) compares the operands
// inside an equation, not a variable's declared units against what its
// equation produces. A pass-through port is exactly where that gap
// bites, so a port's units are compared with its source's here.
function portUnitsIssue(port, byName, label) {
  const names = new Set(byName.keys());
  const parsed = parseEquation(port.equation || '', names);
  if (!parsed.ok || parsed.ast.type !== 'Var') return null;
  const source = byName.get(parsed.ast.name)?.variable;
  if (!source || !port.units || !source.units) return null;
  const portU = parseUnitString(port.units);
  const sourceU = parseUnitString(source.units);
  const cmp = compareUnits(portU, sourceU);
  if (cmp.status === 'incompatible') {
    return {
      type: 'port-units',
      variableId: port.id,
      message: `Sub-model '${label}': input port '${port.name}' is in '${port.units}' but its source '${source.name}' is in '${source.units}'.`,
    };
  }
  if (cmp.status === 'scale') {
    return {
      type: 'port-units',
      variableId: port.id,
      message: `Sub-model '${label}': input port '${port.name}' is in '${port.units}' but its source '${source.name}' is in '${source.units}' — they differ by a factor of ${formatUnitFactor(unitFactorMagnitude(cmp.factor))}, so the port needs a conversion in its equation.`,
    };
  }
  return null;
}

function quoteName(name) {
  return BARE_IDENT_RE.test(name) ? name : `"${name}"`;
}

function withSubscriptsOf(source) {
  const dims = getSubscripts(source);
  if (dims.length === 0) return {};
  if (dims.length === 1) return { subscript: dims[0], subscripts: [dims[0]] };
  return { subscripts: dims };
}

function uniqueName(base, taken) {
  if (!taken.has(base)) return base;
  let n = 2;
  while (taken.has(`${base} ${n}`)) n += 1;
  return `${base} ${n}`;
}

function uniqueId(base, taken) {
  if (!taken.has(base)) return base;
  let n = 2;
  while (taken.has(`${base}_${n}`)) n += 1;
  return `${base}_${n}`;
}

/**
 * Turns a sub-model's derived boundary into a declared interface.
 *
 * - One input port per outside variable that inside equations read: an
 *   auxiliary named "<sub-model> <source>" (ADR-042's naming decision),
 *   carrying the source's units and subscripts, whose equation is the
 *   source's name. Inside equations are rewritten to read the port. An
 *   existing input port that already passes a source through is reused.
 * - Members that outside equations read become output ports.
 * - Flows that cross the boundary become flow ports (the member flow, or
 *   the member stock an outside flow moves).
 * - Causal links from a source into the sub-model are re-pointed at the
 *   port, with one link from the source to its port.
 *
 * Returns { model, created, outputs, flowPorts } — the updated model and
 * the ids it added or flagged. Unchanged input in, unchanged model out:
 * an unknown sub-model returns the model as given.
 */
export function declareSubModelInterface(model, subModelId) {
  const subModel = (model?.subModels || []).find(sm => sm && sm.id === subModelId);
  if (!subModel) return { model, created: [], outputs: [], flowPorts: [] };

  const { byName, byId } = indexByName(model);
  const isMember = id => subModelIdOf(byId.get(id)?.variable) === subModelId;
  const takenNames = new Set(allVariables(model).map(e => e.variable.name));
  const takenIds = new Set([
    ...allVariables(model).map(e => e.variable.id),
    ...(model.tableFunctions || []).map(t => t?.id),
    ...(model.causalLinks || []).map(l => l?.id),
  ]);

  // Existing pass-through input ports: source id -> port aux.
  const portForSource = new Map();
  for (const aux of model.auxiliaries || []) {
    if (!aux || subModelIdOf(aux) !== subModelId || aux.port !== 'in') continue;
    const parsed = parseEquation(aux.equation || '', new Set(byName.keys()));
    if (!parsed.ok || parsed.ast.type !== 'Var') continue;
    const hit = byName.get(parsed.ast.name);
    if (hit && !isMember(hit.variable.id)) portForSource.set(hit.variable.id, aux);
  }

  // Outside variables read by inside (non-port) equations, in model order.
  const sources = [];
  const seenSource = new Set();
  const outputIds = new Set();
  for (const { kind, variable } of allVariables(model)) {
    const inside = subModelIdOf(variable) === subModelId;
    for (const refId of referencedIds(kind, variable, byName)) {
      if (inside && variable.port !== 'in' && !isMember(refId) && !seenSource.has(refId)) {
        seenSource.add(refId);
        sources.push(byId.get(refId).variable);
      }
      if (!inside && isMember(refId)) outputIds.add(refId);
    }
  }

  const created = [];
  const newPorts = [];
  for (const source of sources) {
    if (portForSource.has(source.id)) continue;
    const name = uniqueName(`${subModel.name} ${source.name}`, takenNames);
    takenNames.add(name);
    const id = uniqueId(`port_${subModelId}_${source.id}`, takenIds);
    takenIds.add(id);
    const port = {
      id,
      name,
      units: source.units || '',
      equation: quoteName(source.name),
      description: `Input port: '${source.name}' from outside '${subModel.name}'.`,
      subModelId,
      port: 'in',
      ...withSubscriptsOf(source),
    };
    portForSource.set(source.id, port);
    newPorts.push(port);
    created.push(id);
  }

  const renames = sources.map(s => [s.name, portForSource.get(s.id).name]);
  const rewrite = text => renames.reduce((t, [from, to]) => renameIdentifierInEquation(t, from, to), text);
  const rewriteMember = (kind, v) => {
    if (subModelIdOf(v) !== subModelId || v.port === 'in' || renames.length === 0) return v;
    const field = EQUATION_FIELD[kind];
    if (!field) return v;
    const next = { ...v };
    if (typeof v[field] === 'string') next[field] = rewrite(v[field]);
    if (v.exceptEquations) {
      next.exceptEquations = Object.fromEntries(Object.entries(v.exceptEquations).map(([el, t]) => [el, rewrite(t)]));
    }
    return next;
  };

  // Flow crossings.
  const flowPortIds = new Set();
  for (const flow of model.flows || []) {
    if (!flow) continue;
    const flowInside = subModelIdOf(flow) === subModelId;
    for (const stockId of [flow.sourceStockId, flow.destStockId]) {
      if (!stockId || !byId.has(stockId)) continue;
      if (flowInside === isMember(stockId)) continue;
      flowPortIds.add(flowInside ? flow.id : stockId);
    }
  }

  const flag = v => {
    if (v.port) return v;
    if (flowPortIds.has(v.id)) return { ...v, port: 'flow' };
    if (outputIds.has(v.id)) return { ...v, port: 'out' };
    return v;
  };

  const updated = { ...model };
  for (const [kind, key] of KIND_LIST) {
    if (!model[key]) continue;
    updated[key] = model[key].map(v => (v ? flag(rewriteMember(kind, v)) : v));
  }
  updated.auxiliaries = [...(updated.auxiliaries || []), ...newPorts];
  updated.subModels = model.subModels.map(sm => (sm && sm.id === subModelId ? { ...sm, interface: 'declared' } : sm));

  // Causal links: source -> member becomes port -> member, plus source -> port.
  if (Array.isArray(model.causalLinks)) {
    const links = model.causalLinks.map(l => {
      if (!l || !portForSource.has(l.fromId) || !isMember(l.toId)) return l;
      const port = portForSource.get(l.fromId);
      return l.toId === port.id ? l : { ...l, fromId: port.id };
    });
    for (const [sourceId, port] of portForSource) {
      if (links.some(l => l && l.fromId === sourceId && l.toId === port.id)) continue;
      const id = uniqueId(`cl_${port.id}`, takenIds);
      takenIds.add(id);
      links.push({ id, fromId: sourceId, toId: port.id, polarity: '+', delay: 'none', confidence: 1 });
    }
    updated.causalLinks = links;
  }

  // Layout: new ports sit in a column just left of the sub-model's members.
  const nodes = model.graph?.nodes;
  if (nodes && newPorts.length > 0) {
    const memberPositions = allVariables(model)
      .filter(({ variable }) => subModelIdOf(variable) === subModelId && nodes[variable.id])
      .map(({ variable }) => nodes[variable.id]);
    if (memberPositions.length > 0) {
      const x = Math.min(...memberPositions.map(p => p.x)) - 160;
      const y0 = Math.min(...memberPositions.map(p => p.y));
      const patch = {};
      newPorts.forEach((p, i) => { patch[p.id] = { x, y: y0 + i * 70 }; });
      updated.graph = { ...model.graph, nodes: { ...nodes, ...patch } };
    }
  }

  return {
    model: updated,
    created,
    outputs: [...outputIds].filter(id => !flowPortIds.has(id) && !byId.get(id).variable.port),
    flowPorts: [...flowPortIds].filter(id => !byId.get(id).variable.port),
  };
}

// Clears the interface and every member's port flag. Input-port
// auxiliaries stay, as ordinary auxiliaries: deleting them would break the
// inside equations that read them, and the run is the same either way.
export function removeSubModelInterface(model, subModelId) {
  const strip = v => {
    if (!v || (v.subModelId ?? v.sectorId) !== subModelId || v.port === undefined) return v;
    const { port, ...rest } = v; // eslint-disable-line no-unused-vars
    return rest;
  };
  const updated = { ...model };
  for (const key of ['stocks', 'flows', 'auxiliaries', 'constants']) {
    if (model[key]) updated[key] = model[key].map(strip);
  }
  updated.subModels = (model.subModels || []).map(sm => {
    if (!sm || sm.id !== subModelId) return sm;
    const { interface: _iface, ...rest } = sm; // eslint-disable-line no-unused-vars
    return rest;
  });
  return updated;
}
