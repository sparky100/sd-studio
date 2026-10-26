// Phase 5: reference-model behavioural acceptance tests.
//
// Unlike the engine's bit-for-bit result digests, these tests ask whether
// stock conservation, causal intervention and metadata preservation have
// the intended meaning. They exercise deterministic models, NOT live AI.
// Supplier evaluation requires the user's actual UK electricity model; see
// docs/evaluations/phase5-reference-evaluation.md.
import { describe, expect, test } from 'vitest';
import { buildModel } from '../../src/engine/index.js';
import { referenceModels } from '../../src/data/referenceModels.js';
import { prepareEffectiveProposal, quickTestRun } from '../../src/ui/ai-designer/describeHelpers.js';

const reference = id => {
  const model = referenceModels.find(item => item.id === id);
  if (!model) throw new Error(`Missing reference model: ${id}`);
  return structuredClone(model);
};
const series = (result, id) => {
  const values = result.timeSeries[id];
  expect(values, `Missing ${id} output`).toBeDefined();
  expect(values.length).toBeGreaterThan(1);
  expect(values.every(Number.isFinite), `${id} contains non-finite values`).toBe(true);
  return values;
};
const assertValidAndRuns = model => {
  const runner = buildModel(model);
  expect(runner.validate().errors).toEqual([]);
  const result = runner.run();
  expect(result.timeAxis.length).toBeGreaterThan(1);
  return result;
};

describe('Phase 5: semantic reference baselines', () => {
  test('SIR: population is conserved and transmission responds to beta', () => {
    const model = reference('ref-sir-epidemic');
    expect(model.flows.map(f => [f.sourceStockId, f.destStockId])).toEqual([
      ['susceptible', 'infected'], ['infected', 'recovered'],
    ]);
    expect(model.stocks.every(s => s.units === 'people')).toBe(true);
    expect(model.flows.every(f => f.units === 'people/week')).toBe(true);
    const run = assertValidAndRuns(model);
    const susceptible = series(run, 'susceptible');
    const infected = series(run, 'infected');
    const recovered = series(run, 'recovered');
    const total = susceptible[0] + infected[0] + recovered[0];
    expect(total).toBe(10100);
    for (let i = 0; i < susceptible.length; i++) {
      expect(susceptible[i] + infected[i] + recovered[i]).toBeCloseTo(total, 5);
      expect(Math.min(susceptible[i], infected[i], recovered[i])).toBeGreaterThanOrEqual(-1e-6);
    }

    const noTransmission = structuredClone(model);
    noTransmission.constants.find(c => c.id === 'beta').value = 0;
    const control = assertValidAndRuns(noTransmission);
    const noTransmissionS = series(control, 'susceptible');
    expect(noTransmissionS.at(-1)).toBeCloseTo(10000, 5);
    expect(susceptible.at(-1)).toBeLessThan(noTransmissionS.at(-1));
  });

  test('inventory: stock/flow topology, unit coherence and ordering intervention', () => {
    const model = reference('ref-inventory-oscillation');
    expect(model.stocks.map(s => s.id)).toEqual(['inventory', 'supply_line']);
    expect(model.stocks.every(s => s.units === 'units')).toBe(true);
    expect(model.flows.every(f => f.units === 'units/week')).toBe(true);
    const byId = Object.fromEntries(model.flows.map(f => [f.id, f]));
    expect([byId.receipts.sourceStockId, byId.receipts.destStockId]).toEqual(['supply_line', 'inventory']);
    expect([byId.production.sourceStockId, byId.production.destStockId]).toEqual([null, 'supply_line']);
    expect([byId.shipment_rate.sourceStockId, byId.shipment_rate.destStockId]).toEqual(['inventory', null]);
    const baseRun = assertValidAndRuns(model);
    expect(series(baseRun, 'inventory')[0]).toBeCloseTo(100, 8);
    expect(series(baseRun, 'supply_line')[0]).toBeCloseTo(50, 8);
    const baseProduction = series(baseRun, 'production');
    const intervention = structuredClone(model);
    intervention.constants.find(c => c.id === 'desired_inventory').value = 200;
    const interventionRun = assertValidAndRuns(intervention);
    const increasedProduction = series(interventionRun, 'production');
    expect(increasedProduction[0]).toBeGreaterThan(baseProduction[0] + 1);
  });

  test('workforce pipeline: trainees transfer into workers, and training delay changes capacity', () => {
    const model = reference('ref-workforce-supply');
    expect(model.stocks.map(s => s.id)).toEqual(['workforce', 'trainees']);
    expect(model.stocks.every(s => s.units === 'people')).toBe(true);
    expect(model.flows.every(f => f.units === 'people/year')).toBe(true);
    const flows = Object.fromEntries(model.flows.map(f => [f.id, f]));
    expect([flows.hiring.sourceStockId, flows.hiring.destStockId]).toEqual([null, 'trainees']);
    expect([flows.graduation.sourceStockId, flows.graduation.destStockId]).toEqual(['trainees', 'workforce']);
    expect([flows.retirement.sourceStockId, flows.retirement.destStockId]).toEqual(['workforce', null]);

    const closed = structuredClone(model);
    closed.constants.find(c => c.id === 'hiring_fraction').value = 0;
    closed.constants.find(c => c.id === 'retirement_rate').value = 0;
    const closedRun = assertValidAndRuns(closed);
    const workers = series(closedRun, 'workforce');
    const trainees = series(closedRun, 'trainees');
    expect(workers[0] + trainees[0]).toBe(1200);
    for (let i = 0; i < workers.length; i++) {
      expect(workers[i] + trainees[i]).toBeCloseTo(1200, 5);
      expect(workers[i]).toBeGreaterThanOrEqual(0);
      expect(trainees[i]).toBeGreaterThanOrEqual(0);
    }
    expect(workers.at(-1)).toBeGreaterThan(workers[0]);
    expect(trainees.at(-1)).toBeLessThan(trainees[0]);

    const faster = structuredClone(closed);
    const slower = structuredClone(closed);
    faster.constants.find(c => c.id === 'training_time').value = 1;
    slower.constants.find(c => c.id === 'training_time').value = 4;
    const fastWorkers = series(assertValidAndRuns(faster), 'workforce');
    const slowWorkers = series(assertValidAndRuns(slower), 'workforce');
    // At the first integration step, quicker training converts more
    // trainees into productive workers, without creating people.
    expect(fastWorkers[1]).toBeGreaterThan(slowWorkers[1]);
    expect(fastWorkers.at(-1)).toBeGreaterThanOrEqual(slowWorkers.at(-1));
  });

  test.each(['ref-sir-epidemic', 'ref-inventory-oscillation', 'ref-workforce-supply'])(
    '%s: Describe acceptance preserves curated records and detects bad equations',
    id => {
      const source = reference(id);
      source.assumptions = [{ id: 'as-hypothesis', text: 'Provisional parameter choice' }];
      source.openQuestions = [{ id: 'oq1', text: 'Check boundary with user' }];
      source.referenceModes = [{ id: 'rm1', variableId: source.stocks[0].id, description: 'Expected trend' }];
      source.outputGroups = [{ id: 'grp', name: 'Review', variableIds: [source.stocks[0].id] }];
      const candidate = structuredClone(source);
      candidate.assumptions = [];
      candidate.openQuestions = [];
      candidate.referenceModes = [];
      candidate.outputGroups = [];
      candidate.parameterGuesses = ['Provisional calibration'];
      const reviewed = prepareEffectiveProposal(candidate, source);
      expect(reviewed.assumptions).toEqual(source.assumptions);
      expect(reviewed.openQuestions).toEqual(source.openQuestions);
      expect(reviewed.referenceModes).toEqual(source.referenceModes);
      expect(reviewed.outputGroups).toEqual(source.outputGroups);
      expect(reviewed.parameterGuesses).toBeUndefined();
      expect(quickTestRun(reviewed).status).toBe('ok');
      const broken = structuredClone(reviewed);
      broken.flows[0].equation = 'undefined_external_input';
      expect(buildModel(broken).validate().errors.length).toBeGreaterThan(0);
      expect(quickTestRun(broken).status).toBe('failed');
    },
  );
});
