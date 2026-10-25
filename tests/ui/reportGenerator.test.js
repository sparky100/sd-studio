import { describe, test, expect, vi } from 'vitest';

vi.mock('../../src/llm/apiClient.js', () => ({
  callLLM: vi.fn().mockResolvedValue(''),
}));
vi.mock('../../src/ui/visual-designer/canvasExport.js', () => ({
  getModelImageDataUrl: vi.fn().mockResolvedValue(null),
}));

const { generateReport, buildRunReport } = await import('../../src/reports/reportGenerator.js');

// Node's global Blob has .text(); jsdom's minimal Blob polyfill doesn't but
// does have FileReader — fall back so this runs under both `npm test`
// (node) and `npm run test:ui` (jsdom).
async function blobToText(blob) {
  if (typeof blob.text === 'function') return blob.text();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsText(blob);
  });
}

function model(overrides) {
  return {
    name: '<img src=x onerror=alert(1)>',
    description: '<script>alert(document.cookie)</script>',
    stocks: [{ id: 's1', name: '"><script>alert(2)</script>', units: 'units' }],
    flows: [], auxiliaries: [], constants: [], goals: [],
    ...overrides,
  };
}

function result() {
  return { timeSeries: { s1: [1, 2, 3] } };
}

describe('generateReport HTML escaping', () => {
  test('escapes user-controlled model/run fields — no raw <script>/<img onerror> survives', async () => {
    const blob = await generateReport(model(), result(), { integrationMethod: 'rk4', dt: 0.1, stopTime: 10, warmupPeriod: 0 }, {
      runId: 'run-1',
      runLabel: '</p><script>alert(3)</script>',
      engineVersion: '1.0.0',
      seed: 42,
      runTimestamp: Date.now(),
      narrativeText: '<script>alert(4)</script>',
      modelDescriptionText: '<script>alert(5)</script>',
    });
    const html = await blobToText(blob);

    expect(html).not.toContain('<script>alert');
    expect(html).not.toContain('<img src=x onerror=alert');
    expect(html).toContain('&lt;script&gt;');
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;');
  });
});

describe('generateReport variable stats and goal peaks on a long time series', () => {
  // Regression: the min/max/peak computations used to spread the full time
  // series as Math.min/max call arguments, which blows V8's call-stack
  // limit past roughly 100k elements — an ordinary outcome for a
  // fine-timestep, long-horizon run, not an edge case.
  test('does not crash and reports the correct min/max/peak for a very long series', async () => {
    const longSeries = Array.from({ length: 200000 }, (_, i) => i % 1000);
    const m = model({
      stocks: [{ id: 's1', name: 'S', units: 'units' }],
      goals: [{ id: 'g1', label: 'Peaks at 999', metric: 'stock peak', operator: '=', target: 999, variableId: 's1' }],
    });
    const r = { timeSeries: { s1: longSeries } };
    let blob;
    await expect((async () => { blob = await generateReport(m, r, { integrationMethod: 'rk4', dt: 0.1, stopTime: 10, warmupPeriod: 0 }, {
      runId: 'run-1', engineVersion: '1.0.0', seed: 42, runTimestamp: Date.now(),
    }); })()).resolves.not.toThrow();
    const html = await blobToText(blob);
    // Min and max are no longer printed, but still computed: check them on the built report.
    const built = await buildRunReport(m, r, { integrationMethod: 'rk4', dt: 0.1, stopTime: 10, warmupPeriod: 0 }, {
      runId: 'run-1', engineVersion: '1.0.0', seed: 42, runTimestamp: Date.now(),
    });
    expect(built.varStats[0]).toMatchObject({ min: 0, max: 999 });
    expect(html).toContain('goal-met'); // 'stock peak' actual (999) met the target
  });
});

describe('run report Markdown', () => {
  test('renders the same sections as the HTML, with table cells and user text kept safe', async () => {
    const { buildRunReport, runReportMarkdown } = await import('../../src/reports/reportGenerator.js');
    const report = await buildRunReport(
      model({ name: 'Pipes | model', description: 'line1\nline2' }), result(),
      { integrationMethod: 'rk4', dt: 0.1, stopTime: 10, warmupPeriod: 0 },
      { runId: 'run-1', runLabel: 'Base', engineVersion: '1.0.0', seed: 42, runTimestamp: Date.now() },
    );
    const text = runReportMarkdown(report);
    for (const h of ['## 1. Model Summary', '## 2. Experiment Configuration', '## 3. Results', '## 7. Run Provenance']) {
      expect(text).toContain(h);
    }
    expect(text).toContain('line1 line2');
    expect(text).toContain('Pipes \\| model');
  });
});
