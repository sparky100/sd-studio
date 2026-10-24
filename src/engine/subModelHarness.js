// Testing a sub-model on its own — see
// docs/decisions/ADR-042-sub-model-interfaces-testing-and-library.md,
// Phase 2.
//
// `buildSubModelHarness` lifts a sub-model with a declared interface out
// of its model as a standalone model: its members, their table functions,
// the causal links between them and the model's run settings. Each input
// port's equation is replaced by a driver, and a flow whose other end is
// an outside stock gets a cloud there instead. The harness is an ordinary
// model, so the engine, the validator and the model tests run on it
// unchanged and never read `interface` or `port` (the ADR-007/024 rule).
//
// Drivers, by input port id:
//   { kind: 'constant', value }
//   { kind: 'step', height, time }        STEP(height, time)
//   { kind: 'ramp', slope, start, end }   RAMP(slope, start, end)
//   { kind: 'pulse', height, start, width } PULSE(height, start, width)
//   { kind: 'expression', equation }
//   { kind: 'recorded', series: [{time, value}] }   replayed with LOOKUP(t, TIME)
//
// A port with no driver is held at 0 and listed in `defaulted`.
//
// An outside flow that fills or drains a member stock (a flow port) takes
// a driver too, keyed by that flow's id: the harness then carries a flow of
// that shape, with a cloud at the outside end. Without one the stock is
// left without that flow and is listed in `openFlowPorts`.
//
// A `recorded` driver replays what a port saw in a full-model run, which
// gives a built-in consistency check (`checkHarnessAgainstRun`): drive the
// harness with every input recorded from run R and the sub-model's members
// should come out as they did in R. Under Euler at the same dt that match
// is exact; under RK4 the intermediate stages read between recorded steps,
// so it holds to a tolerance. A mismatch means the interface is
// incomplete.
//
// Pure: no React, no DOM, no Math.random.

import { parseEquation, getReferencedVariables } from './equations.js';
import { isInterfaceDeclared, subModelPorts } from './subModelInterface.js';
import { getSubscripts } from './subscriptUtils.js';

const KIND_KEYS = ['stocks', 'flows', 'auxiliaries', 'constants'];
const EQUATION_FIELD = { stocks: 'initialEquation', flows: 'equation', auxiliaries: 'equation' };

export const DRIVER_KINDS = ['constant', 'step', 'ramp', 'pulse', 'expression', 'recorded'];

const subModelIdOf = v => v?.subModelId ?? v?.sectorId ?? null;
const num = (v, what) => {
  const n = Number(v);
  if (v === null || v === '' || v === undefined || !Number.isFinite(n)) throw new Error(`${what} must be a number (got ${JSON.stringify(v)}).`);
  return n;
};

// A name the equation grammar reads as a plain variable or table name,
// quoted when it has spaces or other characters.
const quoteName = name => (/^[A-Za-z_][A-Za-z0-9_]*$/.test(name) ? name : `"${name}"`);

/** The equation a driver puts in an input port. */
export function driverEquation(driver, tableName) {
  switch (driver?.kind) {
    case 'constant': return String(num(driver.value, 'A constant driver value'));
    case 'step': return `STEP(${num(driver.height, 'A step driver height')}, ${num(driver.time, 'A step driver time')})`;
    case 'ramp': return `RAMP(${num(driver.slope, 'A ramp driver slope')}, ${num(driver.start, 'A ramp driver start')}, ${num(driver.end, 'A ramp driver end')})`;
    case 'pulse': return `PULSE(${num(driver.height, 'A pulse driver height')}, ${num(driver.start, 'A pulse driver start')}, ${num(driver.width, 'A pulse driver width')})`;
    case 'expression': {
      const text = String(driver.equation ?? '').trim();
      if (!text) throw new Error('An expression driver needs an equation.');
      return text;
    }
    case 'recorded': return `LOOKUP(${quoteName(tableName)}, TIME)`;
    default:
      throw new Error(`Unknown driver kind ${JSON.stringify(driver?.kind)}. Use one of: ${DRIVER_KINDS.join(', ')}.`);
  }
}

function recordedTable(port, driver, taken) {
  const points = (driver.series || []).map(p => ({ x: num(p.time, 'A recorded time'), y: num(p.value, 'A recorded value') }));
  if (points.length === 0) throw new Error(`The recorded driver for '${port.name}' has no points.`);
  points.sort((a, b) => a.x - b.x);
  let name = `Recorded ${port.name}`;
  for (let n = 2; taken.has(name); n += 1) name = `Recorded ${port.name} ${n}`;
  taken.add(name);
  return {
    id: `tf_recorded_${port.id}`,
    name,
    inputVariableId: null,
    outputUnits: port.units || '',
    interpolation: 'linear',
    extrapolation: 'clamp',
    description: `What '${port.name}' saw in a recorded run.`,
    xyData: points,
  };
}

/**
 * Builds the standalone harness for one sub-model.
 *
 * Returns { ok: false, reason, message } when there is nothing to build
 * (an unknown sub-model, or one that has not declared its interface), else
 * {
 *   ok: true,
 *   model,           the standalone model JSON
 *   inputs,          [{ id, name, driver, defaulted }] one per input port
 *   defaulted,       names of input ports held at 0 for want of a driver
 *   openFlowPorts,   names of member stocks an outside flow used to move,
 *                    which the harness leaves without that flow
 *   unbound,         names of outside variables a member still reads
 *                    (an interface that is not complete; the harness
 *                    model will not run until these are ports)
 * }
 * Throws on a malformed driver, naming it.
 */
export function buildSubModelHarness(model, subModelId, drivers = {}) {
  const subModel = (model?.subModels || []).find(sm => sm && sm.id === subModelId);
  if (!subModel) return { ok: false, reason: 'unknown-sub-model', message: `There is no sub-model with id '${subModelId}'.` };
  if (!isInterfaceDeclared(subModel)) {
    return { ok: false, reason: 'not-declared', message: `${subModel.name} has not declared its interface, so there are no input ports to drive. Declare it first.` };
  }

  const members = {};
  const memberIds = new Set();
  const memberNames = new Set();
  const outsideNames = new Set();
  for (const key of KIND_KEYS) {
    members[key] = [];
    for (const v of model[key] || []) {
      if (!v) continue;
      if (subModelIdOf(v) === subModelId) {
        members[key].push(v);
        memberIds.add(v.id);
        memberNames.add(v.name);
      } else {
        outsideNames.add(v.name);
      }
    }
  }
  const memberStockIds = new Set(members.stocks.map(s => s.id));

  const ports = subModelPorts(model, subModelId);
  const inputPorts = ports.filter(p => p.port === 'in');
  const tableNames = new Set((model.tableFunctions || []).map(t => t.name));
  const newTables = [];
  const inputs = [];
  const defaulted = [];
  const portEquation = new Map();

  for (const port of inputPorts) {
    const driver = drivers[port.id] ?? drivers[port.name];
    if (!driver) {
      defaulted.push(port.name);
      inputs.push({ id: port.id, name: port.name, driver: { kind: 'constant', value: 0 }, defaulted: true });
      portEquation.set(port.id, '0');
      continue;
    }
    if (driver.kind === 'recorded') {
      if (getSubscripts(model.auxiliaries.find(a => a.id === port.id)).length) {
        throw new Error(`'${port.name}' is arrayed, which a recorded driver cannot replay. Use an expression driver.`);
      }
      const table = recordedTable(port, driver, tableNames);
      newTables.push(table);
      portEquation.set(port.id, driverEquation(driver, table.name));
    } else {
      portEquation.set(port.id, driverEquation(driver));
    }
    inputs.push({ id: port.id, name: port.name, driver, defaulted: false });
  }

  // Member flows keep their ends where they are members; an outside stock
  // becomes a cloud.
  members.flows = members.flows.map(f => ({
    ...f,
    sourceStockId: memberStockIds.has(f.sourceStockId) ? f.sourceStockId : null,
    destStockId: memberStockIds.has(f.destStockId) ? f.destStockId : null,
  }));
  // A port is now driven rather than reading its source.
  members.auxiliaries = members.auxiliaries.map(a => (portEquation.has(a.id) ? { ...a, equation: portEquation.get(a.id) } : a));

  // Outside flows that move a member stock: driven when asked to be, else
  // the stock is left open.
  const openFlowPorts = [];
  const boundaryFlows = [];
  for (const f of model.flows || []) {
    if (!f || memberIds.has(f.id)) continue;
    const touchesSource = memberStockIds.has(f.sourceStockId);
    const touchesDest = memberStockIds.has(f.destStockId);
    if (!touchesSource && !touchesDest) continue;
    const driver = drivers[f.id] ?? drivers[f.name];
    if (!driver) {
      for (const end of [touchesSource && f.sourceStockId, touchesDest && f.destStockId]) {
        if (!end) continue;
        const name = members.stocks.find(s => s.id === end).name;
        if (!openFlowPorts.includes(name)) openFlowPorts.push(name);
      }
      continue;
    }
    let equation;
    if (driver.kind === 'recorded') {
      const table = recordedTable({ id: f.id, name: f.name, units: f.units }, driver, tableNames);
      newTables.push(table);
      equation = driverEquation(driver, table.name);
    } else {
      equation = driverEquation(driver);
    }
    boundaryFlows.push({
      ...f,
      equation,
      exceptEquations: undefined,
      sourceStockId: touchesSource ? f.sourceStockId : null,
      destStockId: touchesDest ? f.destStockId : null,
      subModelId: subModelId,
    });
    inputs.push({ id: f.id, name: f.name, driver, defaulted: false, boundaryFlow: true });
  }
  members.flows = [...members.flows, ...boundaryFlows];
  for (const f of boundaryFlows) memberNames.add(f.name);

  // Anything a member still reads from outside the sub-model.
  const unbound = new Set();
  const names = new Set([...memberNames, ...outsideNames]);
  for (const key of Object.keys(EQUATION_FIELD)) {
    for (const v of members[key]) {
      const texts = [v[EQUATION_FIELD[key]], ...Object.values(v.exceptEquations || {})].filter(t => typeof t === 'string' && t.trim());
      for (const text of texts) {
        const parsed = parseEquation(text, names);
        if (!parsed.ok) continue;
        for (const name of getReferencedVariables(parsed.ast)) {
          if (outsideNames.has(name) && !memberNames.has(name)) unbound.add(name);
        }
      }
    }
  }

  // Table functions the members use: named in an equation, or fed by a member.
  const equationText = [];
  for (const key of Object.keys(EQUATION_FIELD)) {
    for (const v of members[key]) {
      equationText.push(v[EQUATION_FIELD[key]], ...Object.values(v.exceptEquations || {}));
    }
  }
  const joined = equationText.filter(t => typeof t === 'string').join('\n');
  const memberTableNames = new Set(
    (model.tableFunctions || [])
      .filter(t => memberIds.has(t.inputVariableId) || joined.includes(t.name))
      .map(t => t.name),
  );

  const inside = id => memberIds.has(id) || boundaryFlows.some(f => f.id === id);
  const harness = {
    name: `${model.name || 'Model'} — ${subModel.name} on its own`,
    description: `${subModel.name} lifted out of ${model.name || 'its model'} with its input ports driven. Built for testing; changes here do not change the original.`,
    stocks: members.stocks,
    flows: members.flows,
    auxiliaries: members.auxiliaries,
    constants: members.constants,
    subscriptRanges: model.subscriptRanges || [],
    tableFunctions: [
      ...(model.tableFunctions || []).filter(t => memberTableNames.has(t.name)),
      ...newTables,
    ],
    causalLinks: (model.causalLinks || []).filter(l => inside(l.fromId) && inside(l.toId)),
    goals: [],
    subModels: [],
    graph: { nodes: {} },
    experimentDefaults: { ...(model.experimentDefaults || {}) },
  };
  if (model.units) harness.units = model.units;

  return { ok: true, model: harness, inputs, defaulted, openFlowPorts, unbound: [...unbound] };
}

/**
 * The recorded drivers for every input port, taken from a full-model run
 * ({ timeSeries, timeAxis }): one per input port, and one per outside
 * flow that moves a member stock. Series that are not plain numbers
 * (arrayed) are skipped and named in `skipped`.
 */
export function recordedDrivers(model, subModelId, runResult) {
  const drivers = {};
  const skipped = [];
  const wanted = subModelPorts(model, subModelId).filter(p => p.port === 'in').map(p => ({ id: p.id, name: p.name }));
  // Outside flows that move a member stock, recorded too.
  const memberStockIds = new Set((model.stocks || []).filter(s => s && subModelIdOf(s) === subModelId).map(s => s.id));
  for (const f of model.flows || []) {
    if (f && subModelIdOf(f) !== subModelId && (memberStockIds.has(f.sourceStockId) || memberStockIds.has(f.destStockId))) {
      wanted.push({ id: f.id, name: f.name });
    }
  }
  for (const w of wanted) {
    const values = runResult.timeSeries?.[w.id];
    if (!Array.isArray(values) || values.some(v => typeof v !== 'number')) {
      skipped.push(w.name);
      continue;
    }
    drivers[w.id] = { kind: 'recorded', series: runResult.timeAxis.map((time, i) => ({ time, value: values[i] })) };
  }
  return { drivers, skipped };
}

/**
 * The consistency check: do the sub-model's members, driven by what its
 * input ports saw in a full-model run, reproduce that run?
 *
 * `runModel(model)` runs a model and returns { timeSeries, timeAxis }
 * (the caller owns running, so this module stays free of the engine's
 * entry points). Compares every member except the input ports, and
 * returns { ok, mismatches: [{id, name, maxError, atTime}], skipped,
 * openFlowPorts, unbound, tolerance }.
 * `tolerance` is relative (default 1e-9 for a method that reads on the
 * step, 1e-3 otherwise).
 */
export function checkHarnessAgainstRun(model, subModelId, runModel, { tolerance } = {}) {
  const full = runModel(model);
  const { drivers, skipped } = recordedDrivers(model, subModelId, full);
  const built = buildSubModelHarness(model, subModelId, drivers);
  if (!built.ok) return { ok: false, reason: built.reason, message: built.message, mismatches: [], skipped };
  const alone = runModel(built.model);

  const exact = (model.experimentDefaults?.integrationMethod || 'euler') === 'euler';
  const tol = tolerance ?? (exact ? 1e-9 : 1e-3);
  const portIds = new Set(subModelPorts(model, subModelId).filter(p => p.port === 'in').map(p => p.id));
  const mismatches = [];
  for (const key of KIND_KEYS) {
    for (const v of built.model[key]) {
      if (portIds.has(v.id)) continue;
      const a = full.timeSeries?.[v.id];
      const b = alone.timeSeries?.[v.id];
      if (!Array.isArray(a) || !Array.isArray(b) || a.some(x => typeof x !== 'number')) continue;
      const scale = Math.max(1, ...a.map(Math.abs));
      let worst = 0;
      let at = null;
      for (let i = 0; i < a.length; i += 1) {
        const err = Math.abs(a[i] - b[i]) / scale;
        if (!(err <= worst)) { worst = err; at = full.timeAxis[i]; }
      }
      if (!(worst <= tol)) mismatches.push({ id: v.id, name: v.name, maxError: worst, atTime: at });
    }
  }
  return {
    ok: mismatches.length === 0 && built.unbound.length === 0,
    mismatches,
    skipped,
    openFlowPorts: built.openFlowPorts,
    unbound: built.unbound,
    tolerance: tol,
  };
}
