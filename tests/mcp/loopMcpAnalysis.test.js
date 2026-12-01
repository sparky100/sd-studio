// The MCP's review tools (mcp/src/analysis.js): documentation, version
// diff, extreme conditions, Monte Carlo, units and evidence coverage.
import { describe, test, expect } from 'vitest';
import { documentModel, diffModels, extremeConditions, monteCarlo, checkUnits, evidenceCoverage, evidenceCoverageData, MAX_MONTE_CARLO_RUNS } from '../../mcp/src/analysis.js';
import { ToolError } from '../../mcp/src/tools.js';
import { referenceModels } from '../../src/data/referenceModels.js';

const bass = referenceModels.find(m => m.id === 'ref-bass-diffusion');
const clone = m => JSON.parse(JSON.stringify(m));
const F = '/nonexistent-folder';

describe('loop_document', () => {
  test('is the model documentation, as Markdown', async () => {
    const out = await documentModel({ model: bass }, F);
    expect(out.startsWith(`# ${bass.name}`)).toBe(true);
    for (const s of bass.stocks) expect(out).toContain(s.name);
  });
});

describe('loop_diff_models', () => {
  test('names what changed, the run settings, and what was lost', async () => {
    const after = clone(bass);
    after.constants[0].value = 0.5;
    after.goals = [];
    after.experimentDefaults.stopTime = 50;
    const out = await diffModels({ before: bass, after }, F);
    expect(out).toMatch(/1 changed/);
    expect(out).toMatch(new RegExp(`changed: ${after.constants[0].name} — value`));
    expect(out).toMatch(/stopTime 30 → 50/);
    expect(out).toMatch(/Lost in the newer version: 1 of 1 goals/);
  });
  test('identical models', async () => {
    expect(await diffModels({ before: bass, after: clone(bass) }, F)).toMatch(/No differences/);
  });
});

describe('loop_extreme_conditions', () => {
  test('pushes each constant to zero and an extreme, and names the case that fails', async () => {
    const out = await extremeConditions({ model: bass }, F);
    expect(out).toMatch(/MSize\s+zero \(0\)\s+did not run/);
    expect(out).toMatch(/Division by zero/);
    expect(out).toMatch(/1 of 6 cases need a look/);
  });
  test('as data', async () => {
    const data = JSON.parse(await extremeConditions({ model: bass, format: 'json' }, F));
    expect(data.cases).toHaveLength(6);
    expect(data.problems).toBe(1);
  });
  test('a stock is not a constant', async () => {
    await expect(extremeConditions({ model: bass, constants: [bass.stocks[0].name] }, F)).rejects.toThrow(/starting value, not a constant/);
  });
});

describe('loop_monte_carlo', () => {
  test('reports a band, the drivers and the goal rate — and the same seed gives the same answer', async () => {
    const args = { model: bass, parameters: ['p', { name: 'q', distribution: { kind: 'triangular', min: 0.3, mode: 0.38, max: 0.46 } }], runs: 30, format: 'json' };
    const a = JSON.parse(await monteCarlo(args, F));
    const b = JSON.parse(await monteCarlo(args, F));
    expect(a).toEqual(b);
    expect(a.succeeded).toBe(30);
    expect(a.sampling).toBe('lhs');
    const out = a.outputs.find(o => o.id === 'non_adopters');
    expect(out.end.p5).toBeLessThanOrEqual(out.end.p50);
    expect(out.end.p50).toBeLessThanOrEqual(out.end.p95);
    expect(out.drivers[0].name).toBe('q');
    expect(a.goals[0].of).toBe(30);
  });
  test('needs parameters, and checks the distribution', async () => {
    await expect(monteCarlo({ model: bass }, F)).rejects.toThrow(ToolError);
    await expect(monteCarlo({ model: bass, parameters: [{ name: 'q', distribution: { kind: 'normal', mean: 1 } }] }, F)).rejects.toThrow(/needs mean, stddev/);
  });
  test('the run count is capped', () => {
    expect(MAX_MONTE_CARLO_RUNS).toBeLessThanOrEqual(200);
  });

  test('a subscripted output gets a band per element, and a scalar keeps its old shape', async () => {
    const segmented = {
      name: 'Segments',
      subscriptRanges: [{ id: 'reg', name: 'Region', elements: ['North', 'South'] }],
      stocks: [{ id: 's_cust', name: 'customers', units: 'people', initialEquation: 'opening', subscripts: ['reg'] }],
      flows: [{ id: 'f_new', name: 'new_customers', units: 'people/year', equation: 'customers * rate * boost', sourceStockId: null, destStockId: 's_cust', subscripts: ['reg'] }],
      auxiliaries: [{ id: 'a_total', name: 'total', units: 'people', equation: 'SUM(customers)' }],
      constants: [
        { id: 'c_open', name: 'opening', units: 'people', value: { North: 100, South: 50 }, subscripts: ['reg'] },
        { id: 'c_rate', name: 'rate', units: '1/year', value: 0.1, min: 0, max: 0.2 },
        { id: 'c_boost', name: 'boost', units: '1', value: { North: 1, South: 1.5 }, subscripts: ['reg'] },
      ],
      experimentDefaults: { startTime: 0, stopTime: 10, dt: 0.5, timeUnit: 'years' },
    };
    const args = { model: segmented, parameters: ['rate'], runs: 12, seed: 3, outputs: ['customers', 'total'], format: 'json' };
    const out = JSON.parse(await monteCarlo(args, F));
    const cust = out.outputs.find(o => o.name === 'customers');
    expect(cust).toMatchObject({ subscripted: true, end: null, peak: null, drivers: [] });
    expect(cust.elements.map(e => e.label)).toEqual(['customers[North]', 'customers[South]']);
    expect(cust.elements[0].end.p5).toBeLessThanOrEqual(cust.elements[0].end.p50);
    expect(cust.elements[0].end.p50).toBeLessThanOrEqual(cust.elements[0].end.p95);
    expect(cust.elements[0].drivers[0].name).toBe('rate');
    // The two elements are genuinely different numbers, not one shared band.
    expect(cust.elements[1].end.p50).not.toBe(cust.elements[0].end.p50);
    // A scalar output in the same answer is exactly as before.
    const total = out.outputs.find(o => o.name === 'total');
    expect(total.subscripted).toBeUndefined();
    expect(total.end.p50).toBeGreaterThan(0);
    expect(total.drivers[0].name).toBe('rate');

    const text = await monteCarlo({ ...args, format: undefined });
    expect(text).toMatch(/customers\[North\] \(people\): end value/);
    expect(text).toMatch(/customers\[South\] \(people\): end value/);
    expect(text).toMatch(/\ntotal \(people\): end value/);
  });
});

describe('loop_check_units', () => {
  test('a clean model, and one with a units problem', async () => {
    expect(await checkUnits({ model: bass }, F)).toMatch(/No units mismatches/);
    const bad = clone(bass);
    bad.experimentDefaults.timeUnit = 'year';
    bad.flows[0].units = 'car/year';
    const data = JSON.parse(await checkUnits({ model: bad, format: 'json' }, F));
    expect(data.findings.length).toBeGreaterThan(0);
  });
});

describe('loop_evidence_coverage', () => {
  const backed = () => ({
    ...clone(bass),
    causalLinks: [
      { id: 'cl_q', fromId: 'q', toId: 'adoptionRate', polarity: '+' },
      { id: 'cl_adopters', fromId: 'adopters', toId: 'adoptionRate', polarity: '+' },
    ],
    referenceModes: [{ id: 'rm1', variableId: 'adopters', description: 'S-shaped adoption' }],
    evidence: [{ id: 'ev1', type: 'literature', description: 'Bass (1969)', source: 'Management Science', strength: 0.8 }],
    assumptions: [
      { id: 'as1', text: 'Market size is fixed', contested: true, confidence: 0.6 },
      { id: 'as2', text: 'Nobody uses this', contested: false, confidence: 0.9 },
    ],
    backingLinks: [
      { id: 'bl1', recordType: 'evidence', recordId: 'ev1', targetType: 'causal_link', targetId: 'cl_q' },
      { id: 'bl2', recordType: 'evidence', recordId: 'ev1', targetType: 'variable', targetId: 'q' },
      { id: 'bl3', recordType: 'assumption', recordId: 'as1', targetType: 'variable', targetId: 'MSize' },
    ],
  });

  test('counts every variable, causal link and reference mode as evidenced, assumed or unbacked', () => {
    const model = backed();
    const data = evidenceCoverageData(model);
    const vars = ['stocks', 'flows', 'auxiliaries', 'constants'].reduce((n, k) => n + (model[k] || []).length, 0);
    expect(data.total).toBe(vars + 2 + 1);
    expect(data.evidenced).toBe(2);
    expect(data.assumed).toBe(1);
    expect(data.unbacked).toBe(data.total - 3);
    const byName = Object.fromEntries(data.elements.map(e => [e.name, e]));
    expect(byName['q -> adoptionRate'].status).toBe('evidenced');
    expect(byName['adopters -> adoptionRate'].status).toBe('unbacked');
    expect(byName['S-shaped adoption'].kind).toBe('Reference modes');
    // Contested assumption-only backing is weak.
    expect(byName.MSize).toMatchObject({ status: 'assumed', weak: true });
    expect(data.unlinkedRecords).toEqual([{ type: 'assumption', id: 'as2', text: 'Nobody uses this' }]);
  });

  test('text: a summary line, unbacked elements, weak backing and unlinked records', async () => {
    const out = await evidenceCoverage({ model: backed() }, F);
    expect(out).toMatch(/^3 of \d+ backed: 2 by evidence, 1 by assumptions only\./);
    expect(out).toMatch(/- causal link adopters -> adoptionRate/);
    expect(out).toMatch(/MSize: "Market size is fixed" \(contested\)/);
    expect(out).toMatch(/assumption as2: Nobody uses this/);
    const json = JSON.parse(await evidenceCoverage({ model: backed(), format: 'json' }, F));
    expect(json).toMatchObject({ ok: true, evidenced: 2, assumed: 1 });
  });

  test('a model with nothing backed says so', async () => {
    const out = await evidenceCoverage({ model: { ...clone(bass), assumptions: [], backingLinks: [] } }, F);
    expect(out).toMatch(/^0 of \d+ backed/);
    expect(out).not.toMatch(/Everything is backed/);
  });
});

