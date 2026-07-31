import { describe, test, expect, vi } from 'vitest';

vi.mock('../../src/llm/apiClient.js', () => ({
  callLLM: vi.fn().mockResolvedValue(''),
}));
vi.mock('../../src/ui/visual-designer/canvasExport.js', () => ({
  getModelImageDataUrl: vi.fn().mockResolvedValue(null),
}));

const { generateReport } = await import('../../src/reports/reportGenerator.js');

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
