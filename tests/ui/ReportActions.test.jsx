import { describe, test, expect, vi, beforeAll, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react';
import ReportActions from '../../src/ui/execute/ReportActions.jsx';

vi.mock('../../src/reports/reportGenerator.js', () => ({
  generateReport: vi.fn(),
}));
vi.mock('../../src/reports/reportDownload.js', () => ({
  downloadBlob: vi.fn(),
  openAndPrintHtml: vi.fn(() => true),
  safeFileStem: (name) => String(name || 'model').replace(/\s+/g, '-'),
  blobToText: (blob) => (typeof blob.text === 'function'
    ? blob.text()
    : new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(reader.error);
      reader.readAsText(blob);
    })),
}));
vi.mock('../../src/ui/shared/downloadText.js', () => ({
  downloadText: vi.fn(),
}));

import { generateReport } from '../../src/reports/reportGenerator.js';
import { downloadBlob, openAndPrintHtml } from '../../src/reports/reportDownload.js';
import { downloadText } from '../../src/ui/shared/downloadText.js';

beforeAll(() => {
  global.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
});
afterEach(() => { cleanup(); vi.clearAllMocks(); });

const model = {
  name: 'Energy pathways',
  stocks: [{ id: 's1', name: 'Capacity', units: 'GW', initialEquation: '10' }],
  flows: [], auxiliaries: [], constants: [],
};

const run = {
  id: 'run-1',
  run_label: 'Baseline',
  run_at: '2026-10-01T12:00:00Z',
  engine_version: '0.6.0',
  base_seed: 42,
  prng_algorithm: 'mulberry32',
  experiment_config: { stopTime: 10, dt: 0.25, integrationMethod: 'rk4' },
  results: { timeAxis: [0, 1], timeSeries: { s1: [10, 11] }, finalState: { s1: 11 }, meta: {}, warnings: [] },
  model_snapshot: model,
};

describe('ReportActions', () => {
  test('renders nothing when there is no result to report on', () => {
    const { container } = render(<ReportActions model={model} run={{ ...run, results: null }} />);
    expect(container.innerHTML).toBe('');
  });

  test('the run report opens in a print-ready window', async () => {
    generateReport.mockResolvedValue(new Blob(['<html>report</html>'], { type: 'text/html' }));
    render(<ReportActions model={model} run={run} />);
    fireEvent.click(screen.getByText(/Run report/));
    await waitFor(() => expect(openAndPrintHtml).toHaveBeenCalled());
    const [html, title] = openAndPrintHtml.mock.calls[0];
    expect(html).toContain('report');
    expect(title).toContain('Energy pathways');
  });

  test('the report is generated from the run\'s own snapshot, settings and provenance', async () => {
    generateReport.mockResolvedValue(new Blob(['<html>report</html>'], { type: 'text/html' }));
    render(<ReportActions model={model} run={run} />);
    fireEvent.click(screen.getByText(/Run report/));
    await waitFor(() => expect(generateReport).toHaveBeenCalled());
    const [snapshot, result, config, meta] = generateReport.mock.calls[0];
    expect(snapshot).toBe(run.model_snapshot);
    expect(result).toBe(run.results);
    expect(config).toBe(run.experiment_config);
    expect(meta).toMatchObject({ runId: 'run-1', runLabel: 'Baseline', engineVersion: '0.6.0', seed: 42 });
  });

  test('a blocked print window falls back to downloading the report', async () => {
    generateReport.mockResolvedValue(new Blob(['<html>report</html>'], { type: 'text/html' }));
    openAndPrintHtml.mockReturnValue(false);
    render(<ReportActions model={model} run={run} />);
    fireEvent.click(screen.getByText(/Run report/));
    await waitFor(() => expect(downloadBlob).toHaveBeenCalled());
    expect(await screen.findByText(/blocked the print window/i)).toBeTruthy();
  });

  test('the model documentation opens in a print-ready window', async () => {
    render(<ReportActions model={model} run={run} />);
    fireEvent.click(screen.getByText('Model documentation'));
    await waitFor(() => expect(openAndPrintHtml).toHaveBeenCalled());
    const [html, title] = openAndPrintHtml.mock.calls[0];
    expect(html).toContain('Energy pathways');
    expect(html).toContain('Capacity');
    expect(title).toContain('Model Documentation');
  });

  test('the model documentation is downloadable as Markdown', async () => {
    render(<ReportActions model={model} run={run} />);
    fireEvent.click(screen.getByText(/Documentation \(Markdown\)/));
    await waitFor(() => expect(downloadText).toHaveBeenCalled());
    const [text, filename] = downloadText.mock.calls[0];
    expect(filename).toBe('Energy-pathways-documentation.md');
    expect(text).toContain('# Energy pathways');
    expect(text).toContain('Capacity');
  });
});
