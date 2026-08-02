import { describe, test, expect, vi, beforeAll, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import HistoryPanel from '../../src/ui/execute/HistoryPanel.jsx';

vi.mock('../../src/db/models.js', () => ({
  getRuns: vi.fn(),
  getRun: vi.fn(),
  deleteRun: vi.fn(),
}));
import { getRuns, getRun } from '../../src/db/models.js';

beforeAll(() => {
  // @xyflow/react (used by the Flow view, via ResultsFlowReplay) measures
  // nodes via ResizeObserver, which jsdom doesn't implement.
  global.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
});
afterEach(() => { cleanup(); vi.clearAllMocks(); });

const modelSnapshot = {
  stocks: [{ id: 's1', name: 'reservoir', units: '', initialEquation: '100' }],
  flows: [{ id: 'f1', name: 'outflow', units: '', equation: 'reservoir * 0.1', sourceStockId: 's1', destStockId: null, biflow: false }],
  auxiliaries: [{ id: 'a1', name: 'rate', units: '', equation: '0.1' }],
  constants: [], tableFunctions: [], causalLinks: [],
  graph: { nodes: {}, edges: [] },
  experimentDefaults: { outputVariables: ['s1'] },
};

function makeRun(overrides) {
  return {
    id: 'run1', run_label: 'Test run', run_at: new Date().toISOString(),
    engine_version: '0.1.0', base_seed: 42,
    experiment_config: { integrationMethod: 'rk4', dt: 0.25, stopTime: 2 },
    model_snapshot: modelSnapshot,
    results: {
      timeAxis: [0, 1, 2],
      timeSeries: { s1: [100, 95, 90], f1: [5, 5, 5], a1: [0.1, 0.1, 0.1] },
      meta: {},
    },
    ...overrides,
  };
}

async function openRun(run) {
  getRuns.mockResolvedValue({ data: [run] });
  getRun.mockResolvedValue({ data: run });
  render(<HistoryPanel modelId="m1" model={modelSnapshot} />);
  fireEvent.click(await screen.findByText('View'));
  await screen.findByText('Overlay');
}

describe('HistoryPanel view switcher', () => {
  test('offers all four views (parity with the live Run tab) when the run has a model snapshot', async () => {
    await openRun(makeRun());
    for (const label of ['Overlay', 'Per variable', 'Table', 'Flow']) {
      expect(screen.getByText(label)).toBeTruthy();
    }
  });

  test('each view renders without crashing when selected', async () => {
    await openRun(makeRun());
    for (const label of ['Per variable', 'Table', 'Flow', 'Overlay']) {
      fireEvent.click(screen.getByText(label));
    }
  });

  test('older runs without a saved model snapshot fall back to Overlay + Table only', async () => {
    await openRun(makeRun({ model_snapshot: null }));
    expect(screen.getByText('Overlay')).toBeTruthy();
    expect(screen.getByText('Table')).toBeTruthy();
    expect(screen.queryByText('Per variable')).toBeNull();
    expect(screen.queryByText('Flow')).toBeNull();
  });

  // Recharts' <ResponsiveContainer> needs real layout dimensions to render
  // its children (legend included) — jsdom reports 0x0, so the chart's own
  // internals (and therefore its legend text) don't render here at all.
  // The curation logic itself (which series end up in hiddenKeys, and that
  // the series array handed to ResultsChart is filtered by it) is exactly
  // what tests/ui/resultsSeries.test.js's computeDefaultHiddenKeys cases
  // cover, plus the same filter-before-passing-to-ResultsChart pattern this
  // file shares verbatim with the already-covered ResultsOverlayChart.jsx.
  test('the Series panel (not just the chart) reflects the curated default — auxiliaries/flows start hidden, the output stock does not', async () => {
    await openRun(makeRun());
    fireEvent.click(screen.getByRole('button', { name: /📊 Series/ }));
    const rows = screen.getAllByRole('checkbox').map(cb => ({ checked: cb.checked, label: cb.closest('label')?.textContent }));
    const reservoirRow = rows.find(r => r.label?.includes('reservoir'));
    const outflowRow = rows.find(r => r.label?.includes('outflow'));
    expect(reservoirRow.checked).toBe(true); // in experimentDefaults.outputVariables — visible
    expect(outflowRow.checked).toBe(false); // not curated — starts hidden, still reachable here
  });

  test('Table view is curated the same way — only the curated column renders, on real DOM (no ResponsiveContainer sizing issue here)', async () => {
    await openRun(makeRun());
    fireEvent.click(screen.getByText('Table'));
    expect(screen.getAllByRole('columnheader').map(th => th.textContent)).toEqual(['Time', 'reservoir']);
    // Bringing a hidden column back via the Series panel makes it show up here too.
    fireEvent.click(screen.getByRole('button', { name: /📊 Series/ }));
    const outflowCheckbox = screen.getAllByRole('checkbox').find(cb => cb.closest('label')?.textContent?.includes('outflow'));
    fireEvent.click(outflowCheckbox);
    expect(screen.getAllByRole('columnheader').map(th => th.textContent)).toContain('outflow');
  });
});
