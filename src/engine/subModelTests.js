// A sub-model's own tests — ADR-042 Phase 2.
//
// A test whose entry carries a `subModelId` (and the `drivers` that feed
// the sub-model's input ports) is about that sub-model run on its own: the
// harness (subModelHarness.js) is built, run, and the test is checked
// against the harness's run with `checkModelTests`, unchanged. The
// whole-model checks skip these tests (modelTests.js).
//
// Status is computed, never claimed. A sub-model that passes all its tests
// on its own stores a structural hash of what it was tested as (its
// members, their equations, units, flows and ports, the run settings, and
// the tests themselves) on its registry entry. From then on:
//
//   hash matches the stored one  → "Tested in isolation: n/n passing"
//   hash differs                 → "Changed since last passing"
//   never passed                 → "Not yet tested in isolation"
//
// The word "validated" is not used. A sub-model that passes alone says
// nothing about the composed model: feedback across boundaries is where
// system dynamics models go wrong, so the whole-model tests and loop
// dominance still decide whether the model is fit for purpose.
//
// The engine never reads the stored fields (the ADR-007/024 rule): they
// are metadata, like `interface`.
//
// Pure: no React, no DOM, no Math.random. The caller supplies how to run a
// model (`runModel(model) -> { timeSeries, timeAxis }`) and the timestamp.

import { checkModelTests, testSummary, captureTest, isScopedTest } from './modelTests.js';
import { buildSubModelHarness, checkHarnessAgainstRun } from './subModelHarness.js';
import { isInterfaceDeclared, subModelPorts } from './subModelInterface.js';

/** The tests scoped to one sub-model, in the model's order. */
export function scopedTests(model, subModelId) {
  return (model?.tests || []).filter(t => isScopedTest(t) && t.subModelId === subModelId);
}

// FNV-1a over a string: small, deterministic, and enough to tell "same
// structure" from "changed". It is a fingerprint, not a security measure.
function fingerprint(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

function withoutProse(v) {
  const { description, ...rest } = v; // eslint-disable-line no-unused-vars
  return rest;
}

/**
 * A fingerprint of what a sub-model's tests depend on: its members and
 * ports, the table functions they use, the run settings, and the tests
 * (what they check, the expected value, the drivers). Layout and prose
 * are left out, so moving a node or rewording a description does not
 * count as a change. null when the sub-model has no declared interface.
 */
export function subModelStructureHash(model, subModelId) {
  const built = buildSubModelHarness(model, subModelId, {});
  if (!built.ok) return null;
  const h = built.model;
  const tests = scopedTests(model, subModelId).map(t => [
    t.variableId, t.metric || 'final', t.time ?? null, t.expected ?? null,
    t.tolerance ?? null, t.toleranceMode || 'percent', t.drivers || {},
  ]);
  return fingerprint(JSON.stringify([
    h.stocks.map(withoutProse), h.flows.map(withoutProse), h.auxiliaries.map(withoutProse),
    h.constants.map(withoutProse), h.tableFunctions.map(withoutProse), h.subscriptRanges,
    h.experimentDefaults, tests,
  ]));
}

/**
 * Starting drivers for a sub-model's input ports: a port that passes
 * through an outside constant is driven at that constant's value, every
 * other port at 0. The modeller then sets what they want to test.
 */
export function defaultDrivers(model, subModelId) {
  const drivers = {};
  const byName = new Map((model.constants || []).map(c => [c.name, c]));
  for (const port of subModelPorts(model, subModelId).filter(p => p.port === 'in')) {
    const aux = (model.auxiliaries || []).find(a => a.id === port.id);
    const source = String(aux?.equation ?? '').trim().replace(/^"(.*)"$/, '$1');
    const c = byName.get(source);
    const value = c && Number.isFinite(Number(c.value)) ? Number(c.value) : 0;
    drivers[port.id] = { kind: 'constant', value };
  }
  return drivers;
}

/**
 * The badge for a sub-model, from what is stored: no run needed.
 * { state: 'none' | 'untested' | 'passing' | 'changed', passed, total, label }
 * `label` is the badge text, or null when there is nothing to say (no
 * interface, or no tests).
 */
export function subModelTestStatus(model, subModelId) {
  const subModel = (model?.subModels || []).find(sm => sm && sm.id === subModelId);
  const total = scopedTests(model, subModelId).length;
  if (!isInterfaceDeclared(subModel) || total === 0) return { state: 'none', passed: 0, total, label: null };
  if (!subModel.testedHash) {
    return { state: 'untested', passed: 0, total, label: 'Not yet tested in isolation' };
  }
  if (subModel.testedHash === subModelStructureHash(model, subModelId)) {
    return { state: 'passing', passed: total, total, label: `Tested in isolation: ${total}/${total} passing` };
  }
  return { state: 'changed', passed: 0, total, label: 'Changed since last passing' };
}

function unevaluated(test, reason) {
  return {
    id: test.id, label: test.label || '', variableId: test.variableId, metric: test.metric || 'final',
    time: test.time, expected: test.expected, tolerance: test.tolerance,
    toleranceMode: test.toleranceMode === 'absolute' ? 'absolute' : 'percent',
    actual: null, passed: false, evaluated: false, deviation: null, deviationPct: null, reason,
  };
}

/**
 * Runs a sub-model's tests on its own, plus the consistency check
 * (checkHarnessAgainstRun) whenever there are tests.
 *
 * Returns { outcomes, summary, consistency, passing, errors }:
 *   outcomes     one per scoped test, in order, as checkModelTests gives them
 *   consistency  { ok, mismatches, unbound, ... }, or null if the full model
 *                would not run
 *   passing      every test evaluated and passed, and the consistency check ok
 *   errors       why a harness or the full model would not run
 */
export function runSubModelTests(model, subModelId, runModel) {
  const tests = scopedTests(model, subModelId);
  const errors = [];
  const byTest = new Map();

  // One harness run per distinct set of drivers.
  const groups = new Map();
  for (const test of tests) {
    const key = JSON.stringify(test.drivers || {});
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(test);
  }
  for (const [, group] of groups) {
    let built;
    try {
      built = buildSubModelHarness(model, subModelId, group[0].drivers || {});
    } catch (e) {
      built = { ok: false, message: e.message };
    }
    if (!built.ok) {
      errors.push(built.message);
      for (const t of group) byTest.set(t.id, unevaluated(t, 'run-failed'));
      continue;
    }
    let result;
    try {
      result = runModel(built.model);
    } catch (e) {
      errors.push(`${e.message}`);
      for (const t of group) byTest.set(t.id, unevaluated(t, 'run-failed'));
      continue;
    }
    const plain = group.map(({ subModelId: _s, ...rest }) => rest); // eslint-disable-line no-unused-vars
    for (const o of checkModelTests({ tests: plain }, result)) byTest.set(o.id, o);
  }
  const outcomes = tests.map(t => byTest.get(t.id));
  const summary = testSummary(outcomes);

  let consistency = null;
  if (tests.length > 0) {
    try {
      consistency = checkHarnessAgainstRun(model, subModelId, runModel);
    } catch (e) {
      errors.push(`The full model would not run, so the inputs could not be checked: ${e.message}`);
    }
  }
  const passing = tests.length > 0 && summary.failed === 0 && summary.unevaluated === 0 && !!consistency?.ok;
  return { outcomes, summary, consistency, passing, errors };
}

/**
 * Stores the result of a run on the sub-model's registry entry. A passing
 * run stores the structural hash it passed at. A failing run at the hash
 * that was stored clears it (it no longer passes); a failing run at any
 * other hash leaves the stored one, so the badge keeps saying "Changed
 * since last passing".
 */
export function recordSubModelRun(model, subModelId, report, { testedAt = null } = {}) {
  const hash = subModelStructureHash(model, subModelId);
  if (hash === null) return model;
  return {
    ...model,
    subModels: (model.subModels || []).map(sm => {
      if (!sm || sm.id !== subModelId) return sm;
      if (report.passing) {
        return { ...sm, testedHash: hash, testedPassed: report.summary.passed, ...(testedAt ? { testedAt } : {}) };
      }
      if (sm.testedHash === hash) {
        const { testedHash, testedPassed, testedAt: _at, ...rest } = sm; // eslint-disable-line no-unused-vars
        return rest;
      }
      return sm;
    }),
  };
}

/**
 * Records a test on a sub-model from what it gives on its own with
 * `drivers`. Returns { test } to add to `model.tests`, or { error }.
 */
export function captureSubModelTest(model, subModelId, {
  id, variableId, metric = 'final', time, label, tolerance = 1, toleranceMode = 'percent',
  capturedAt = null, drivers, runModel,
} = {}) {
  const useDrivers = drivers || defaultDrivers(model, subModelId);
  const built = buildSubModelHarness(model, subModelId, useDrivers);
  if (!built.ok) return { error: built.message };
  if (!built.model.stocks.concat(built.model.flows, built.model.auxiliaries).some(v => v.id === variableId)) {
    return { error: 'That variable is not a stock, flow or auxiliary in this sub-model.' };
  }
  let result;
  try {
    result = runModel(built.model);
  } catch (e) {
    return { error: `The sub-model would not run on its own: ${e.message}` };
  }
  const test = captureTest(built.model, result, { id, variableId, metric, time, label, tolerance, toleranceMode, capturedAt });
  if (!test) return { error: 'There is no single number to record for that variable.' };
  return { test: { ...test, subModelId, drivers: useDrivers } };
}
