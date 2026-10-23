import { describe, test, expect } from 'vitest';
import fs from 'fs';
import { buildAnalysisGrounding } from '../../src/llm/analysisGrounding.js';
import { buildComparisonPrompt, buildSensitivityPrompt, modelSummary } from '../../src/llm/prompts.js';
import { digestResults, digestSweep, modelEquations } from '../../src/llm/resultsDigest.js';
import { runModel } from '../../src/engine/integrator.js';
import { computeFullLoopDominance } from '../../src/engine/fullLoopAnalysis.js';

// What AI Insights is told keeps up with the rest of the Run tab: the full
// loop analysis, sub-models, sweep outcomes and what a scenario changed.

const model = {
  name: 'Demo',
  stocks: [{ id: 's1', name: 'Customers', units: 'people', initialEquation: '100', subModelId: 'sm1' }],
  flows: [{ id: 'f1', name: 'signups', units: 'people/week', equation: 'rate * Customers', destStockId: 's1', subModelId: 'sm1' }],
  auxiliaries: [{ id: 'a1', name: 'revenue', equation: 'Customers * 2', subModelId: 'sm2', port: 'out' }],
  constants: [{ id: 'c1', name: 'rate', value: 0.05, subModelId: 'sm1' }],
  subModels: [{ id: 'sm1', name: 'Growth', interface: 'declared' }, { id: 'sm2', name: 'Finance', interface: 'declared' }],
  goals: [{ label: 'Big', variableId: 's1', metric: 'stock final value', operator: '>', target: 200 }],
  experimentDefaults: { timeUnit: 'weeks', stopTime: 10, dt: 1 },
};
const run = (m = model) => runModel(m, m.experimentDefaults);

describe('sub-models', () => {
  test('the summary names each sub-model with its size and declared ports', () => {
    const s = modelSummary(model);
    expect(s).toContain('Sub-models: Growth (3 variables), Finance (1 variables; outputs: revenue)');
    expect(s).toContain('Big: Customers stock final value > 200');
  });
  test('the run digest and the equations are grouped under sub-model headings', () => {
    const digest = digestResults(run(), model);
    expect(digest).toMatch(/Growth:\n- Customers \(people\)/);
    expect(digest).toMatch(/Finance:\n- revenue/);
    expect(modelEquations(model)).toMatch(/Finance:\n- revenue = Customers \* 2/);
  });
  test('a model past the line cap keeps stocks and chosen outputs, and says what it left out', () => {
    const big = { ...model, auxiliaries: Array.from({ length: 160 }, (_, i) => ({ id: `x${i}`, name: `x${i}`, equation: `${i}` })), subModels: [] };
    const timeSeries = { ...Object.fromEntries(big.auxiliaries.map(a => [a.id, [1, 2]])), s1: [1, 2] };
    const digest = digestResults({ timeAxis: [0, 1], timeSeries }, big);
    expect(digest).toContain('- Customers (people)');
    expect(digest).toContain('…and 11 more variables');
  });
});

describe('loop analysis', () => {
  test('a full loop analysis grounds the prompt with its own loop ids and says which analysis it was', () => {
    const fixture = JSON.parse(fs.readFileSync('tests/fixtures/covid-seir-distancing.json', 'utf8'));
    const result = runModel(fixture, fixture.experimentDefaults || {});
    const dom = computeFullLoopDominance(fixture, result);
    const g = buildAnalysisGrounding(fixture, result, { loopDominance: dom });
    expect(g.loopDominance.method).toMatch(/^full loop analysis/);
    const domIds = new Set(dom.loops.map(l => l.id));
    expect(g.loops.length).toBeGreaterThan(0);
    expect(g.loops.filter(l => typeof l !== 'string').every(l => domIds.has(l.id))).toBe(true);
    expect(g.loops[0].members.length).toBeGreaterThan(0);
  });
});

describe('sensitivity', () => {
  const runs = [0.02, 0.05, 0.1].map(rate => {
    const m = { ...model, constants: [{ ...model.constants[0], value: rate }] };
    return { label: `rate = ${rate}`, result: run(m) };
  });
  test('a one-parameter sweep tells the AI what each run did to the output', () => {
    const sweep = { parameterName: 'rate', min: 0.02, max: 0.1, outputName: 'Customers', outputId: 's1', results: runs };
    const text = digestSweep(sweep, model);
    expect(text).toContain('- rate = 0.02: ends');
    expect(text).toContain('- rate = 0.1: ends');
    expect(buildSensitivityPrompt(model, runs[1].result, sweep)).toContain('What the sweep did to the output:');
  });
  test('a Monte Carlo run gives the 5th–95th percentile band', () => {
    const text = digestSweep({ isMonteCarlo: true, outputName: 'Customers', outputId: 's1', results: runs }, model);
    expect(text).toMatch(/across 3 samples: 5th percentile .* median .* 95th percentile/);
  });
  test('without an output id (an older payload) nothing is added', () => {
    expect(digestSweep({ outputName: 'Customers', results: runs }, model)).toBeNull();
  });
});

describe('scenario comparison', () => {
  test('each run says what it changed from the baseline', () => {
    const r = run();
    const p = buildComparisonPrompt('Demo', { run_label: 'Baseline', results: r, changes: [] },
      { run_label: 'Fast', results: r, changes: [{ name: 'rate', value: 0.1, baseline: 0.05 }], description: 'Faster signups' }, model);
    expect(p).toContain('Changes from baseline: no parameter changes (the baseline)');
    expect(p).toContain('Changes from baseline: rate = 0.1 (baseline 0.05)\nScenario description: Faster signups');
  });
});
