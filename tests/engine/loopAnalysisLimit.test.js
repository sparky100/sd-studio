// Loop dominance is not shown for a model it can't analyse honestly
// (product decision, October 2026): too many loops to list, or most of them
// unscoreable. Every surface reports the same reason.
import { describe, test, expect } from 'vitest';
import { buildModel } from '../../src/engine/index.js';
import {
  computeLoopDominance, loopAnalysisLimit, loopAnalysisLimitWords, structuralLoopLimit, UNSCORED_LIMIT,
} from '../../src/engine/loopDominance.js';
import { loopRanking } from '../../src/engine/loopDominanceSummary.js';
import { buildAnalysisGrounding } from '../../src/llm/analysisGrounding.js';
import { loopDominance } from '../../mcp/src/tools.js';
import { denseLoopModel } from '../fixtures/denseLoops.js';
import covid from '../fixtures/covid-seir-distancing.json';

const run = m => buildModel(m, { stopTime: 4, dt: 1, integrationMethod: 'euler', seed: 1, warmupPeriod: 0, stochasticTerms: false, outputVariables: [] }).run();

describe('loopAnalysisLimit', () => {
  test('a capped loop search is "too many loops"; more than half unscored is "mostly unscored"; otherwise fine', () => {
    expect(loopAnalysisLimit({ truncated: true, total: 10000, unscored: 0 })).toMatchObject({ reason: 'too-many-loops' });
    expect(loopAnalysisLimit({ truncated: false, total: 100, unscored: 51 })).toMatchObject({ reason: 'mostly-unscored', unscored: 51 });
    expect(loopAnalysisLimit({ truncated: false, total: 100, unscored: 50 })).toBeNull();
    expect(loopAnalysisLimit({ truncated: false, total: 0, unscored: 0 })).toBeNull();
    expect(UNSCORED_LIMIT).toBe(0.5);
  });

  test('the words say which, and with the numbers', () => {
    expect(loopAnalysisLimitWords({ reason: 'too-many-loops', loopsFound: 10000, unscored: 3 })).toMatch(/more than 10,000 feedback loops/);
    expect(loopAnalysisLimitWords({ reason: 'too-many-loops', loopsFound: 10000, unscored: 0, distinct: true }))
      .toMatch(/more than 10,000 distinct feedback loops \(each segment's copy of a loop counts once\)/);
    expect(loopAnalysisLimitWords({ reason: 'too-many-loops', loopsFound: 24000, unscored: 0, perElement: true }))
      .toMatch(/^Counted element by element .* more than 24,000 element copies/);
    expect(loopAnalysisLimitWords({ reason: 'mostly-unscored', loopsFound: 40, unscored: 30 })).toMatch(/30 of this model's 40 feedback loops pass through a delay/);
  });
});

describe('a model with more loops than can be listed', () => {
  const m = denseLoopModel();
  const result = run(m);

  test('is reported as too complex, with no ranking, and no scoring done', () => {
    const dom = computeLoopDominance(m, result);
    expect(dom.tooComplex).toMatchObject({ reason: 'too-many-loops', truncated: true });
    expect(dom.loops).toEqual([]);
    expect(dom.intervals).toEqual([]);
    expect(loopRanking(dom).tooComplex).toEqual(dom.tooComplex);
  });

  test('the same is known from structure alone, before any run', () => {
    expect(structuralLoopLimit(m)).toMatchObject({ reason: 'too-many-loops' });
    expect(structuralLoopLimit(covid)).toBeNull();
  });

  test('the AI grounding says so instead of describing a partial ranking', () => {
    const g = buildAnalysisGrounding(m, result, { loopDominance: computeLoopDominance(m, result) });
    expect(g.loopDominance).toMatch(/^Not available: This model has more than 10,000 feedback loops/);
  });

  test('the MCP says so in text and in JSON (not "subscripts")', async () => {
    const text = await loopDominance({ model: m });
    expect(text).toMatch(/more than 10,000 feedback loops/);
    expect(text).not.toMatch(/subscripts/);
    const json = JSON.parse(await loopDominance({ model: m, format: 'json' }));
    expect(json.ok).toBe(false);
    expect(json.reason).toMatch(/more than 10,000 feedback loops/);
  });

  test('a model that can be analysed is unaffected', () => {
    const d = covid.experimentDefaults;
    const r = buildModel(covid, { stopTime: d.stopTime, dt: d.dt, integrationMethod: d.integrationMethod, seed: 1, warmupPeriod: 0, stochasticTerms: false, outputVariables: [] }).run();
    const dom = computeLoopDominance(covid, r);
    expect(dom.tooComplex).toBeUndefined();
    expect(dom.loops).toHaveLength(37);
  });
});
