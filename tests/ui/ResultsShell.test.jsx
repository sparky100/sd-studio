import { describe, test, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor, act } from '@testing-library/react';

vi.mock('../../src/db/models.js', () => ({
  getRuns: vi.fn(() => Promise.resolve({ data: [] })),
  getRun: vi.fn(() => Promise.resolve({ data: null })),
}));
vi.mock('../../src/ui/execute/ResultsSummaryPanel.jsx', () => ({
  default: ({ comparisons, onToggleComparison }) => (
    <div>
      SUMMARY_PANEL
      <span>{`comparisons:${(comparisons || []).length}`}</span>
      <button onClick={() => onToggleComparison?.('run9')}>Add run9</button>
    </div>
  ),
}));
vi.mock('../../src/ui/execute/HistoryPanel.jsx', () => ({
  default: ({ comparisonIds, onToggleCompare }) => (
    <div>
      HISTORY_PANEL
      <span>{`historyComparing:${comparisonIds ? comparisonIds.size : 'none'}`}</span>
      <button onClick={() => onToggleCompare?.('run9')}>History toggle run9</button>
    </div>
  ),
}));

const { default: ResultsShell } = await import('../../src/ui/execute/ResultsShell.jsx');
const { getRun } = await import('../../src/db/models.js');

afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe('ResultsShell — content wrapper overflowY (Flow-canvas fill fix)', () => {
  test('overflowY is hidden on the default "summary" tab', async () => {
    render(<ResultsShell modelId="m1" model={{}} userId="u1" />);
    await waitFor(() => expect(screen.getByText('SUMMARY_PANEL')).toBeTruthy());
    const wrapper = screen.getByText('SUMMARY_PANEL').parentElement;
    expect(wrapper.style.overflowY).toBe('hidden');
  });

  test('overflowY reverts to auto on the "history" tab', async () => {
    render(<ResultsShell modelId="m1" model={{}} userId="u1" />);
    await waitFor(() => expect(screen.getByText('SUMMARY_PANEL')).toBeTruthy());
    fireEvent.click(screen.getByText('History'));
    expect(screen.getByText('HISTORY_PANEL')).toBeTruthy();
    const wrapper = screen.getByText('HISTORY_PANEL').parentElement;
    expect(wrapper.style.overflowY).toBe('auto');
  });
});

describe('ResultsShell — zen mode hides the sub-tab + run-selector row', () => {
  test('sub-tab row is present by default and hidden when zenMode is true', async () => {
    const { rerender } = render(<ResultsShell modelId="m1" model={{}} userId="u1" zenMode={false} onZenModeChange={() => {}} />);
    await waitFor(() => expect(screen.getByText('SUMMARY_PANEL')).toBeTruthy());
    expect(screen.getByText('History')).toBeTruthy();
    rerender(<ResultsShell modelId="m1" model={{}} userId="u1" zenMode onZenModeChange={() => {}} />);
    expect(screen.queryByText('History')).toBeNull();
    // The active panel itself keeps rendering — zen mode hides chrome, not content.
    expect(screen.getByText('SUMMARY_PANEL')).toBeTruthy();
  });
});

// 4A (FN-25, widened): the Summary tab's comparison set — driven either
// from within ResultsSummaryPanel's own picker or from a "Compare" click
// on a History row — and resolved via getRun exactly like ExecutePanel's
// own comparisonRunIds/cache.
describe('ResultsShell — comparison-run wiring', () => {
  test('toggling a run from the Summary panel fetches it and the count reaches both panels', async () => {
    getRun.mockImplementation(id => id === 'run9'
      ? Promise.resolve({ data: { run_label: 'Run 9', results: { timeAxis: [0], timeSeries: {} }, experiment_config: {} } })
      : Promise.resolve({ data: null }));
    render(<ResultsShell modelId="m1" model={{}} userId="u1" />);
    await waitFor(() => expect(screen.getByText('SUMMARY_PANEL')).toBeTruthy());
    expect(screen.getByText('comparisons:0')).toBeTruthy();
    act(() => { screen.getByText('Add run9').click(); });
    await waitFor(() => expect(screen.getByText('comparisons:1')).toBeTruthy());
    expect(getRun).toHaveBeenCalledWith('run9');
    // Same comparison set is visible from the History tab too (shared
    // ResultsShell state, not two independent selections).
    fireEvent.click(screen.getByText('History'));
    expect(screen.getByText('historyComparing:1')).toBeTruthy();
  });

  test('toggling a run from a History row reaches the Summary panel the same way', async () => {
    getRun.mockResolvedValue({ data: { run_label: 'Run 9', results: { timeAxis: [0], timeSeries: {} }, experiment_config: {} } });
    render(<ResultsShell modelId="m1" model={{}} userId="u1" />);
    await waitFor(() => expect(screen.getByText('SUMMARY_PANEL')).toBeTruthy());
    fireEvent.click(screen.getByText('History'));
    act(() => { screen.getByText('History toggle run9').click(); });
    fireEvent.click(screen.getByText('Summary'));
    await waitFor(() => expect(screen.getByText('comparisons:1')).toBeTruthy());
  });
});
