import { describe, test, expect } from 'vitest';
import { robustnessFor } from '../../src/reports/robustnessSummary.js';
import { caseComparisonHtml } from '../../src/reports/caseComparisonReport.js';
import { runReportHtml, runReportMarkdown } from '../../src/reports/reportGenerator.js';
import { buildModelDocumentation, modelDocumentationHtml, modelDocumentationMarkdown } from '../../src/reports/modelDocumentation.js';

const axis = Array.from({ length: 13 }, (_, i) => i);
const model = {
  name: 'Prepay',
  stocks: [{ id: 's', name: 'balance', initialEquation: '10' }],
  flows: [], auxiliaries: [], constants: [],
  experimentDefaults: { startTime: 0, stopTime: 12, dt: 1, outputVariables: ['s'] },
};
const clamped = {
  timeAxis: axis,
  timeSeries: { s: [10, 5, 0] },
  warnings: ["Stock 'balance' clamped at zero (nonNegative)"],
};
const oscillating = { timeAxis: axis, timeSeries: { s: axis.map(i => (i % 2 ? 0 : 10)) } };
const smooth = { timeAxis: axis, timeSeries: { s: axis.map(i => 10 - i * 0.5) } };

describe('robustnessFor — the one rule every shared output uses', () => {
  test('a run with a clamped stock is flagged with its findings', () => {
    const flagged = robustnessFor(model, clamped);
    expect(flagged.state).toBe('attention');
    expect(flagged.stateLabel).toBe('worth a look');
    expect(flagged.messages.some(m => /went below zero/.test(m))).toBe(true);
  });

  test('an oscillation alone is not flagged — ringing needs the half-step run', () => {
    // The old period-vs-DT heuristic reported this; a single run cannot tell
    // an integrator artefact from a data-driven wave, so it claims nothing.
    expect(robustnessFor(model, oscillating)).toBeNull();
  });

  test('a smooth run, a missing run and a run-less model are not flagged', () => {
    expect(robustnessFor(model, smooth)).toBeNull();
    expect(robustnessFor(model, null)).toBeNull();
    expect(robustnessFor(model, { timeAxis: axis })).toBeNull();
  });
});

describe('comparison PDF — robustness section', () => {
  const base = { variants: ['Baseline', 'Case A'], charts: [], goals: [], cases: [] };

  test('a flagged case is printed under its own heading', () => {
    const html = caseComparisonHtml({
      ...base,
      robustness: [{ label: 'Case A', ...robustnessFor(model, clamped) }],
    });
    expect(html).toMatch(/<h2>Robustness<\/h2>/);
    expect(html).toMatch(/Case A: worth a look/);
    expect(html).toMatch(/went below zero/);
  });

  test('nothing is added when no case is flagged', () => {
    expect(caseComparisonHtml({ ...base, robustness: [] })).not.toMatch(/Robustness/);
    expect(caseComparisonHtml(base)).not.toMatch(/Robustness/);
  });
});

describe('run report — robustness', () => {
  const report = (robustness) => ({
    model, experimentConfig: {}, runId: 'r', runLabel: 'Run', engineVersion: 'e', seed: 1, prnAlgorithm: 'mulberry32',
    narrativeText: '', modelDescriptionText: '', dateStr: 'today', imageDataUrl: null,
    loopCounts: { reinforcing: 0, balancing: 0 }, subModels: [], varStats: [], hasSections: false,
    statement: null, goalRows: [], recommendations: [], robustness,
  });

  test('HTML and Markdown both state a flagged run, and say nothing for a clean one', () => {
    const flagged = report(robustnessFor(model, clamped));
    expect(runReportHtml(flagged)).toMatch(/Robustness: worth a look/);
    expect(runReportMarkdown(flagged)).toMatch(/### Robustness/);
    const clean = report(null);
    expect(runReportHtml(clean)).not.toMatch(/Robustness/);
    expect(runReportMarkdown(clean)).not.toMatch(/### Robustness/);
  });
});

describe('model documentation — robustness', () => {
  test('a flagged run adds a Robustness section to both formats', () => {
    const doc = buildModelDocumentation(model, { robustness: robustnessFor(model, clamped) });
    expect(modelDocumentationMarkdown(doc)).toMatch(/## Robustness[\s\S]*worth a look[\s\S]*went below zero/);
    expect(modelDocumentationHtml(doc)).toMatch(/<h2>Robustness<\/h2>[\s\S]*worth a look/);
  });

  test('no run, or a clean run, adds nothing', () => {
    for (const robustness of [null, robustnessFor(model, smooth)]) {
      const doc = buildModelDocumentation(model, { robustness });
      expect(modelDocumentationMarkdown(doc)).not.toMatch(/Robustness/);
      expect(modelDocumentationHtml(doc)).not.toMatch(/Robustness/);
    }
  });
});
