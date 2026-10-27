// Phase 6 Batch 2 — intentional fault injection into canonical models.
//
// Test the production validator / quick-run boundary using mutated copies.
// Do not re-baseline expected results or silently modify reference fixtures.
// Semantic mistakes are differentiated from executable syntax mistakes.
import { describe, expect, test } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { referenceModels } from '../../src/data/referenceModels.js';
import { buildModel } from '../../src/engine/index.js';
import { validateModel } from '../../src/engine/validator.js';
import { prepareEffectiveProposal, quickTestRun } from '../../src/ui/ai-designer/describeHelpers.js';

const canonical = id => structuredClone(referenceModels.find(model => model.id === id));
const supplierPath = fileURLToPath(new URL('./fixtures/uk-electricity-supplier-gap3.json', import.meta.url));
const supplier = () => JSON.parse(readFileSync(supplierPath, 'utf8'));

function expectBlocked(model) {
  const errors = validateModel(model).errors;
  expect(errors.length).toBeGreaterThan(0);
  expect(() => buildModel(model).run()).toThrow();
  return errors.join('\n');
}

describe('Phase 6 Batch 2: reference-model mutation detection', () => {
  test.each(['ref-sir-epidemic', 'ref-inventory-oscillation', 'ref-workforce-supply'])(
    '%s: undefined equation dependency is blocked; reference remains intact', id => {
      const source = canonical(id);
      const snapshot = structuredClone(source);
      const mutant = structuredClone(source);
      mutant.flows[0].equation = 'unresolved_AI_parameter * 2';
      expect(expectBlocked(mutant)).toMatch(/unresolved_AI_parameter/i);
      expect(source).toEqual(snapshot);
      expect(validateModel(source).errors).toEqual([]);
    },
  );

  test.each(['ref-sir-epidemic', 'ref-inventory-oscillation'])(
    '%s: malformed equations are blocked before a run', id => {
      const mutant = canonical(id);
      mutant.flows[0].equation = '( 3 + * 4 )';
      expect(expectBlocked(mutant)).toMatch(/parse error/i);
      expect(quickTestRun(mutant).status).toBe('failed');
    },
  );

  test('SIR: stock-flow reversal is a semantic error even if equations remain executable', () => {
    const baseline = canonical('ref-sir-epidemic');
    const mutation = structuredClone(baseline);
    mutation.flows.find(f => f.id === 'infection_rate').sourceStockId = 'infected';
    mutation.flows.find(f => f.id === 'infection_rate').destStockId = 'susceptible';
    const infection = m => m.flows.find(f => f.id === 'infection_rate');
    const transferIsCorrect = m => infection(m).sourceStockId === 'susceptible' && infection(m).destStockId === 'infected';
    expect(transferIsCorrect(baseline)).toBe(true);
    expect(transferIsCorrect(mutation)).toBe(false);
    // Deliberately do NOT assert that ordinary equation validation detects
    // a mathematically executable but conceptually reversed transfer.
    // This needs the explicit reference-case semantic oracle above.
  });

  test('inventory: delayed-receipt wiring is rejected by the reference topology oracle', () => {
    const baseline = canonical('ref-inventory-oscillation');
    const mutation = structuredClone(baseline);
    mutation.flows.find(f => f.id === 'receipts').sourceStockId = 'inventory';
    const isCorrect = m => {
      const flow = m.flows.find(f => f.id === 'receipts');
      return flow.sourceStockId === 'supply_line' && flow.destStockId === 'inventory';
    };
    expect(isCorrect(baseline)).toBe(true);
    expect(isCorrect(mutation)).toBe(false);
  });

  test('SIR: flow / stock time-unit disagreement is surfaced as a warning, not a blocking error', () => {
    const model = canonical('ref-sir-epidemic');
    model.experimentDefaults.timeUnit = 'week';
    const baseline = validateModel(model);
    const mutation = structuredClone(model);
    mutation.flows[0].units = 'people/year';
    const verdict = validateModel(mutation);
    expect(verdict.errors).toEqual([]);
    expect(verdict.warnings.length).toBeGreaterThan(baseline.warnings.length);
    expect(verdict.warnings.join(' ')).toMatch(/unit|week|year/i);
  });

  test('supplier: invalid wholesale-price dependency fails without rewriting its evidence', () => {
    const original = supplier();
    const evidenceBefore = structuredClone(original.evidence);
    const assumptionsBefore = structuredClone(original.assumptions);
    const mutation = structuredClone(original);
    const spot = mutation.auxiliaries.find(a => a.name === 'spot_price');
    expect(spot).toBeDefined();
    spot.equation = 'unsourced_future_market_signal * 100';
    expect(expectBlocked(mutation)).toMatch(/unsourced_future_market_signal/i);
    expect(original.evidence).toEqual(evidenceBefore);
    expect(original.assumptions).toEqual(assumptionsBefore);
  });

  test('supplier: subscripted segment equation typo is blocked; valid baseline stays unchanged', () => {
    const original = supplier();
    const mutation = structuredClone(original);
    const demand = mutation.auxiliaries.find(a => a.name === 'actual_demand');
    expect(demand?.subscripts?.length).toBeGreaterThan(0);
    demand.equation = 'expected_demand * invented_weather_multiplier';
    expect(expectBlocked(mutation)).toMatch(/invented_weather_multiplier/i);
    expect(original.auxiliaries.find(a => a.name === 'actual_demand').equation)
      .toBe('expected_demand * weather_factor');
  });

  test('supplier: AI proposal cannot erase attached evidence and backing records', () => {
    const original = supplier();
    const candidate = structuredClone(original);
    candidate.evidence = [];
    candidate.assumptions = [];
    candidate.backingLinks = [];
    candidate.openQuestions = [];
    candidate.referenceModes = [];
    const effective = prepareEffectiveProposal(candidate, original);
    for (const field of ['evidence', 'assumptions', 'backingLinks', 'openQuestions', 'referenceModes']) {
      expect(effective[field]).toEqual(original[field]);
    }
    // Not run here: the full five-year supplier simulation is covered by
    // the separate Phase 5 suite and is intentionally not multiplied.
  });
});
