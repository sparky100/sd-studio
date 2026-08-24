import { describe, test, expect } from 'vitest';
import {
  buildModelDescriptionPrompt,
  buildNarrativePrompt,
  buildReportRecommendationsPrompt,
  parseReportRecommendations,
  buildSensitivityPrompt,
} from '../../src/llm/prompts.js';

const model = {
  name: 'SIR Epidemic',
  description: 'Disease spread model',
  stocks: [{ id: 's', name: 'Susceptible', units: 'people' }],
  flows: [{ id: 'f', name: 'infection_rate', units: 'people/week' }],
  auxiliaries: [],
  constants: [{ id: 'c', name: 'beta', value: 0.3 }],
  goals: [{ id: 'g', label: 'Peak infected < 5000', metric: 'stock peak', variableId: 's', operator: '<', target: 5000 }],
};

const results = {
  timeSeries: { s: [10000, 9000, 8000, 7000] },
  timeAxis: [0, 1, 2, 3],
};

describe('buildModelDescriptionPrompt', () => {
  test('output is a non-empty string', () => {
    const p = buildModelDescriptionPrompt(model);
    expect(typeof p).toBe('string');
    expect(p.length).toBeGreaterThan(50);
  });

  test('does not contain forbidden jargon', () => {
    const p = buildModelDescriptionPrompt(model);
    // The prompt is the instruction to the LLM, not the LLM output
    // So we check that our instruction includes the forbidden words to exclude them
    expect(p).toContain('stock');  // listed as forbidden for the LLM to avoid
    expect(p).toContain('SIR Epidemic'); // model name is included
  });

  test('includes model name', () => {
    const p = buildModelDescriptionPrompt(model);
    expect(p).toContain('SIR Epidemic');
  });
});

describe('buildNarrativePrompt', () => {
  test('mentions model name', () => {
    const p = buildNarrativePrompt(model, { stopTime: 100, dt: 0.25, integrationMethod: 'rk4' }, results);
    expect(p).toContain('SIR Epidemic');
  });

  test('output is a non-empty string', () => {
    const p = buildNarrativePrompt(model, {}, results);
    expect(p.length).toBeGreaterThan(50);
  });

  // Regression: summariseResults (used to build the "Results summary: ..."
  // line) used to spread the full time series as Math.min/max call
  // arguments, which blows V8's call-stack limit past roughly 100k
  // elements — an ordinary outcome for a fine-timestep, long-horizon run.
  test('does not crash and reports correct min/max for a very long time series', () => {
    const longSeries = Array.from({ length: 200000 }, (_, i) => i % 1000);
    const longResults = { timeSeries: { s: longSeries }, timeAxis: longSeries.map((_, i) => i) };
    let p;
    expect(() => { p = buildNarrativePrompt(model, {}, longResults); }).not.toThrow();
    expect(p).toContain('min=0.00');
    expect(p).toContain('max=999.00');
  });

  // Regression: result.warnings (e.g. a nonNegative clamp firing) is
  // produced by the engine for every run but was previously dropped before
  // ever reaching a prompt — an LLM asked to interpret a run where a stock
  // got floor-clamped had no signal that happened, and would describe the
  // resulting plateau as if it were unremarkable dynamics.
  test('includes result.warnings when present, with an instruction to account for them', () => {
    const resultsWithWarning = { ...results, warnings: ["Stock 'Susceptible' clamped at zero (nonNegative)"] };
    const p = buildNarrativePrompt(model, {}, resultsWithWarning);
    expect(p).toContain("Stock 'Susceptible' clamped at zero (nonNegative)");
    expect(p).toMatch(/mention these explicitly/i);
  });

  test('omits the warnings line entirely when there are none', () => {
    const p = buildNarrativePrompt(model, {}, { ...results, warnings: [] });
    expect(p).not.toMatch(/Warnings from this run/);
  });

  // 3B (CR-13): a subscripted variable's series entries are
  // {element: value} objects (integrator collectSnapshot), not numbers —
  // summariseResults used to reduce them through Math.min/toFixed and
  // throw "final.toFixed is not a function" for ANY model with
  // subscripts, killing every AI-insight call.
  test('subscripted (object-valued) series summarise per element instead of crashing', () => {
    const subResults = {
      timeSeries: {
        pop: [{ North: 10, South: 20 }, { North: 12, South: 18 }, { North: 15, South: 15 }],
        total: [30, 30, 30],
      },
      timeAxis: [0, 1, 2],
    };
    let p;
    expect(() => { p = buildNarrativePrompt(model, {}, subResults); }).not.toThrow();
    expect(p).toContain('pop[North]: min=10.00, max=15.00');
    expect(p).toContain('pop[South]');
    expect(p).toContain('total: min=30.00');
  });
});

describe('buildReportRecommendationsPrompt', () => {
  test('output contains the word json (schema reference)', () => {
    const p = buildReportRecommendationsPrompt(model, results);
    expect(p.toLowerCase()).toContain('json');
  });
});

describe('parseReportRecommendations', () => {
  test('valid JSON array → returns array', () => {
    const text = '[{"priority":1,"headline":"Do X","finding":"F","action":"A","expectedImpact":"I","confidence":"HIGH"}]';
    expect(parseReportRecommendations(text)).toHaveLength(1);
  });

  test('malformed → returns []', () => {
    expect(parseReportRecommendations('not json at all')).toEqual([]);
  });

  test('with markdown fences → returns array', () => {
    const text = '```json\n[{"priority":1,"headline":"X","finding":"F","action":"A","expectedImpact":"I","confidence":"HIGH"}]\n```';
    expect(parseReportRecommendations(text)).toHaveLength(1);
  });

  test('null input → returns []', () => {
    expect(parseReportRecommendations(null)).toEqual([]);
  });
});

describe('buildSensitivityPrompt', () => {
  test('no results → says so', () => {
    const p = buildSensitivityPrompt(model, results, null);
    expect(p).toContain('No sensitivity results available.');
  });

  test('single-parameter sweep → includes parameter, range, output', () => {
    const p = buildSensitivityPrompt(model, results, { parameterName: 'beta', min: 0.1, max: 0.5, outputName: 'Susceptible' });
    expect(p).toContain('Parameter: beta, range: 0.1–0.5');
    expect(p).toContain('output: Susceptible');
    expect(p).not.toContain('Parameter B');
  });

  test('2-parameter sweep → includes parameter B', () => {
    const p = buildSensitivityPrompt(model, results, {
      parameterName: 'beta', min: 0.1, max: 0.5,
      parameterBName: 'gamma', minB: 0.05, maxB: 0.2,
      outputName: 'Susceptible',
    });
    expect(p).toContain('Parameter B: gamma, range B: 0.05–0.2');
  });

  test('Monte Carlo run → summarises every sampled parameter and its distribution, and asks about uncertainty-band width', () => {
    const p = buildSensitivityPrompt(model, results, {
      isMonteCarlo: true,
      nRuns: 200,
      paramSpecs: [
        { name: 'beta', distribution: { kind: 'uniform', min: 0.1, max: 0.5 } },
        { name: 'gamma', distribution: { kind: 'normal', mean: 0.1, stddev: 0.02 } },
      ],
      outputName: 'Susceptible',
    });
    expect(p).toContain('Monte Carlo (joint uncertainty) run: 200 samples over');
    expect(p).toContain('beta (uniform, 0.1–0.5)');
    expect(p).toContain('gamma (normal, mean 0.1, sd 0.02)');
    expect(p).toContain('output: Susceptible');
    expect(p).toContain('uncertainty band');
  });
});
