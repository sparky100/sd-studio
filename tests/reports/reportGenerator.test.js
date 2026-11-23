import { describe, test, expect, vi } from 'vitest';

// buildRunReport is the async half (diagram capture + LLM recommendations), so
// both are stubbed: these tests are about the report's own shape, not about
// the LLM or the canvas.
vi.mock('../../src/llm/apiClient.js', () => ({ callLLM: vi.fn(async () => '[]') }));
vi.mock('../../src/ui/visual-designer/canvasExport.js', () => ({ getModelImageDataUrl: vi.fn(async () => null) }));

const { buildRunReport, runReportHtml, runReportMarkdown, reportNumber } = await import('../../src/reports/reportGenerator.js');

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
    expect(runReportMarkdown(report)).toContain('| Variable | Units | Mean | Final |');
  });
});

// The statement page: years across, sections down, chunked for print width.
describe('run report — the statement page', () => {
  const datedModel = (years = 2) => ({
    ...model(),
    experimentDefaults: { startDate: '2026-01-01', timeUnit: 'years', stopTime: years, dt: 0.5 },
  });
  const datedRun = (years = 2) => {
    const timeAxis = [];
    for (let t = 0; t <= years; t += 0.5) timeAxis.push(t);
    return {
      timeAxis,
      timeSeries: {
        a1: timeAxis.map(() => 10),
        s1: timeAxis.map(t => 100 + t),
        s2: timeAxis.map(t => 200 + t),
      },
      warnings: [],
    };
  };
  async function sectionedReport(years = 2) {
    return buildRunReport(model({
      experimentDefaults: { startDate: '2026-01-01', timeUnit: 'years', stopTime: years, dt: 0.5 },
      outputGroups: [
        { id: 'g1', name: 'Cash & funding', variableIds: ['s2', 's1'] },
        { id: 'g2', name: 'Margin', variableIds: ['a1'] },
      ],
    }), datedRun(years), config, runMeta());
  }

  test('the report carries it, annual, with the rule and the units in the row', async () => {
    const report = await sectionedReport();
    expect(report.statement).toBeTruthy();
    const html = runReportHtml(report);
    expect(html).toContain('Results by year');
    expect(html).toContain('Cash &amp; funding');
    expect(html).toContain('Cash');
    expect(html).toMatch(/\(£\)/);
    expect(html).toMatch(/\[end\]/);
    const md = runReportMarkdown(report);
    expect(md).toContain('### Results by year');
    expect(md).toContain('| Line | 2026 | 2027 |');
  });

  test('more years than print can hold are continued, with the line column repeated', async () => {
    const report = await sectionedReport(8);
    const html = runReportHtml(report);
    expect(html).toContain('Results by year (continued)');
    const md = runReportMarkdown(report);
    expect(md).toContain('### Results by year (continued)');
    // Every block leads with its own Line header.
    expect((md.match(/\| Line \|/g) || []).length).toBeGreaterThan(1);
  });

  // With no sections authored, the page is arranged by sub-model, so a dated
  // model still gets its annual page (see outputGroups.js).
  test('a dated model with no sections gets a statement page arranged by sub-model', async () => {
    const report = await buildRunReport(datedModel(), datedRun(), config, runMeta());
    expect(report.statement).not.toBeNull();
    expect(runReportHtml(report)).toContain('Results by year');
  });

  test('an undated model gets no statement page either — slices are not a report axis', async () => {
    const report = await buildRunReport(model({
      outputGroups: [{ id: 'g', name: 'All', variableIds: ['s1'] }],
    }), result(), config, runMeta());
    expect(report.statement).toBeNull();
  });

  test('a model with only the flat output list still gets the page (an assistant-built model)', async () => {
    const report = await buildRunReport(model({
      experimentDefaults: { startDate: '2026-01-01', timeUnit: 'years', stopTime: 2, dt: 0.5, outputVariables: ['s1', 'a1'] },
    }), datedRun(2), config, runMeta());
    expect(report.statement).toBeTruthy();
    const html = runReportHtml(report);
    expect(html).toContain('Results by year');
    // The migrated group is named "Outputs", and only the listed lines appear.
    expect(html).toContain('Outputs');
    expect(report.statement.rows.filter(r => r.kind === 'line').map(r => r.label)).not.toContain('Debt');
  });
});

describe('run report — goal status per element', () => {
  const segmented = () => model({
    subscriptRanges: [{ id: 'r1', name: 'Region', elements: ['East', 'West'] }],
    stocks: [{ id: 's1', name: 'Customers', units: 'people', initialEquation: '0', subscripts: ['r1'] }],
    auxiliaries: [],
    experimentDefaults: { stopTime: 1, dt: 1, integrationMethod: 'euler', outputVariables: ['s1'] },
    goals: [
      { id: 'g1', label: 'East customers', variableId: 's1', element: 'East', metric: 'stock final value', operator: '>=', target: 30 },
      { id: 'g2', label: 'All customers', variableId: 's1', metric: 'stock final value', operator: '>=', target: 30 },
    ],
  });
  const segmentedRun = () => ({
    timeAxis: [0, 1],
    timeSeries: { s1: [{ East: 10, West: 20 }, { East: 30, West: 40 }] },
    warnings: [],
  });

  test('a goal on one element reads that element and names it', async () => {
    const report = await buildRunReport(segmented(), segmentedRun(), config, runMeta());
    expect(report.goalRows[0]).toMatchObject({ actual: '30', met: true });
    expect(report.goalRows[0].label).toBe('East customers [East]');
    expect(runReportHtml(report)).toContain('East customers [East]');
  });

  test('an unevaluated goal is shown as not evaluated, not as missed', async () => {
    const report = await buildRunReport(segmented(), segmentedRun(), config, runMeta());
    expect(report.goalRows[1].met).toBeNull();
    expect(report.goalRows[1].actual).toBe('N/A');
    expect(runReportHtml(report)).toContain('Not evaluated');
    expect(runReportMarkdown(report)).toContain('Not evaluated');
  });
});

describe('run report — sub-models and loops in section 1', () => {
  const withSubModel = () => model({
    subModels: [{ id: 'fin', name: 'Finance', description: 'Holds the balances' }],
    stocks: [
      { id: 's1', name: 'Cash', units: '£', initialEquation: '1', subModelId: 'fin' },
      { id: 's2', name: 'Debt', units: '£', initialEquation: '2', subModelId: 'fin' },
    ],
  });

  test('section 1 lists sub-models with their variable counts, not every variable name', async () => {
    const html = runReportHtml(await buildRunReport(withSubModel(), result(), config, runMeta()));
    const structure = html.split('<h3>Model Structure</h3>')[1].split('<h2>2.')[0];
    expect(structure).toContain('Finance');
    expect(structure).toContain('<td>2</td>');
    expect(structure).not.toContain('Cash');
    expect(structure).not.toContain('Names');
  });

});

describe('run report — sub-model links, descriptions and number formatting', () => {
  const withSubModels = () => model({
    subModels: [{ id: 'fin', name: 'Finance', description: 'Holds the balances' }, { id: 'ops', name: 'Operations', description: '' }],
    stocks: [
      { id: 's1', name: 'Cash', units: '£', initialEquation: '1', subModelId: 'fin' },
      { id: 's2', name: 'Debt', units: '£', initialEquation: '2', subModelId: 'fin' },
    ],
    auxiliaries: [{ id: 'a1', name: 'Margin', units: '£/yr', equation: '1' }],
  });

  test('each results row carries its sub-model; unassigned rows are labelled as such', async () => {
    const report = await buildRunReport(withSubModels(), result(), config, runMeta());
    expect(report.varStats.map(s => [s.section, s.name])).toEqual([
      ['Finance', 'Cash'],
      ['Finance', 'Debt'],
      ['Not in a sub-model', 'Margin'],
    ]);
  });

  test('the sub-model description is printed, with a placeholder when empty', async () => {
    const html = runReportHtml(await buildRunReport(withSubModels(), result(), config, runMeta()));
    expect(html).toContain('Holds the balances');
    expect(html).toContain('<em>No description yet</em>');
  });

  test('numbers are formatted, not printed with fixed decimals', async () => {
    const html = runReportHtml(await buildRunReport(withSubModels(), result(), config, runMeta()));
    expect(html).not.toMatch(/\d\.\d{3}<\/td>/);
  });

  test('reportNumber scales precision and never rounds a real value to zero', () => {
    expect(reportNumber(30)).toBe('30');
    expect(reportNumber(2.345)).toBe('2.3');
    expect(reportNumber(0.0012)).toBe('1.20e-3');
    expect(reportNumber(NaN)).toBe('—');
  });
});

describe('run report — a run stopped by the model', () => {
  const stopped = () => ({
    ...result(),
    meta: { stopped: { variableId: 's1', variable: 'Cash', operator: '>=', threshold: 4, value: 4, time: 1 } },
  });
  const cfg = { ...config, startDate: '2026-01-01', timeUnit: 'months' };

  test('the HTML says why and when the run ended', async () => {
    const html = runReportHtml(await buildRunReport(model(), stopped(), cfg, runMeta()));
    expect(html).toContain('Run stopped early');
    expect(html).toMatch(/Cash reached 4\.0 \(stop rule &gt;= 4\)/);
    expect(html).toMatch(/Nothing after that point is simulated/);
  });

  test('the Markdown carries the same sentence', async () => {
    const md = runReportMarkdown(await buildRunReport(model(), stopped(), cfg, runMeta()));
    expect(md).toMatch(/Run ended \| The run ended at .*Cash reached 4\.0/);
  });

  test('a completed run says nothing about stopping', async () => {
    const html = runReportHtml(await buildRunReport(model(), result(), cfg, runMeta()));
    expect(html).not.toContain('Run stopped early');
  });
});
