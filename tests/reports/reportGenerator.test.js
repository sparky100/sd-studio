import { describe, test, expect, vi } from 'vitest';

// buildRunReport is the async half (diagram capture + LLM recommendations), so
// both are stubbed: these tests are about the report's own shape, not about
// the LLM or the canvas.
vi.mock('../../src/llm/apiClient.js', () => ({ callLLM: vi.fn(async () => '[]') }));
vi.mock('../../src/ui/visual-designer/canvasExport.js', () => ({ getModelImageDataUrl: vi.fn(async () => null) }));

const { buildRunReport, runReportHtml, runReportMarkdown } = await import('../../src/reports/reportGenerator.js');

function model(overrides = {}) {
  return {
    name: 'Sectioned report',
    stocks: [
      { id: 's1', name: 'Cash', units: '£', initialEquation: '1' },
      { id: 's2', name: 'Debt', units: '£', initialEquation: '2' },
    ],
    flows: [],
    auxiliaries: [{ id: 'a1', name: 'Margin', units: '£/yr', equation: '1' }],
    constants: [],
    causalLinks: [], goals: [], evidence: [], assumptions: [], backingLinks: [], subModels: [],
    experimentDefaults: { stopTime: 2, dt: 1, integrationMethod: 'euler', outputVariables: ['s1', 's2', 'a1'] },
    ...overrides,
  };
}

const result = () => ({
  timeAxis: [0, 1],
  // Recorded in the opposite order to the sections, so only section order can
  // produce the expected report order.
  timeSeries: { a1: [1, 2], s1: [3, 4], s2: [5, 6] },
  warnings: [],
});

const runMeta = () => ({
  runId: 'run-1', runLabel: 'Baseline', engineVersion: '1.0.0', seed: 1,
  runTimestamp: Date.UTC(2026, 9, 24), narrativeText: '', modelDescriptionText: '',
});

const config = { stopTime: 2, dt: 1, integrationMethod: 'euler', warmupPeriod: 0 };

describe('run report — output sections', () => {
  const sectioned = () => model({
    outputGroups: [
      { id: 'g1', name: 'Cash & funding', variableIds: ['s2', 's1'] },
      { id: 'g2', name: 'Margin', variableIds: ['a1'] },
    ],
  });

  test('results are ordered and labelled by section', async () => {
    const report = await buildRunReport(sectioned(), result(), config, runMeta());
    expect(report.hasSections).toBe(true);
    expect(report.varStats.map(s => [s.section, s.name])).toEqual([
      ['Cash & funding', 'Debt'],
      ['Cash & funding', 'Cash'],
      ['Margin', 'Margin'],
    ]);
  });

  test('the HTML table gains a Section column, and rows keep section order', async () => {
    const html = runReportHtml(await buildRunReport(sectioned(), result(), config, runMeta()));
    expect(html).toContain('<th>Section</th>');
    // Look inside section 3 only: the model-structure table earlier in the
    // report also lists every variable by name.
    const resultsHtml = html.split('<h2>3. Results</h2>')[1].split('<h2>4.')[0];
    expect(resultsHtml.indexOf('Debt</td>')).toBeLessThan(resultsHtml.indexOf('Margin</td>'));
  });

  test('the Markdown table gains the same column', async () => {
    const md = runReportMarkdown(await buildRunReport(sectioned(), result(), config, runMeta()));
    expect(md).toContain('| Section | Variable | Units |');
    expect(md).toContain('| Cash & funding | Debt |');
  });
});

describe('run report — a model with no sections', () => {
  test('the table is exactly as before (no Section column, recorded order)', async () => {
    const report = await buildRunReport(model(), result(), config, runMeta());
    expect(report.hasSections).toBe(false);
    expect(report.varStats.map(s => s.name)).toEqual(['Margin', 'Cash', 'Debt']);
    const html = runReportHtml(report);
    expect(html).not.toContain('<th>Section</th>');
    expect(runReportMarkdown(report)).toContain('| Variable | Units | Min | Max | Mean | Final |');
  });
});
