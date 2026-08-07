import { describe, test, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';

vi.mock('../../src/db/models.js', () => ({
  getRuns: vi.fn(() => Promise.resolve({ data: [] })),
  getRun: vi.fn(() => Promise.resolve({ data: null })),
}));
vi.mock('../../src/ui/execute/ResultsSummaryPanel.jsx', () => ({ default: () => <div>SUMMARY_PANEL</div> }));
vi.mock('../../src/ui/execute/HistoryPanel.jsx', () => ({ default: () => <div>HISTORY_PANEL</div> }));

const { default: ResultsShell } = await import('../../src/ui/execute/ResultsShell.jsx');

afterEach(cleanup);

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
