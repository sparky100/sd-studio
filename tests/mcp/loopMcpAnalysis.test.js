// The MCP's review tools (mcp/src/analysis.js): documentation, version
// diff, extreme conditions, Monte Carlo and units.
import { describe, test, expect } from 'vitest';
import { documentModel, diffModels, extremeConditions, monteCarlo, checkUnits, MAX_MONTE_CARLO_RUNS } from '../../mcp/src/analysis.js';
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
