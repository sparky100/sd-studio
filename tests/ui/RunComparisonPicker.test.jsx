import { describe, test, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';
import RunComparisonPicker, { MAX_COMPARISON_RUNS } from '../../src/ui/execute/RunComparisonPicker.jsx';

vi.mock('../../src/db/models.js', () => ({ getRuns: vi.fn() }));
import { getRuns } from '../../src/db/models.js';

afterEach(() => { cleanup(); vi.clearAllMocks(); });

const runs = [
  { id: 'r1', run_label: 'First run' },
  { id: 'r2', run_label: 'Second run' },
  { id: 'r3', run_label: 'Third run' },
];

describe('RunComparisonPicker — pre-loaded run list (runs prop)', () => {
  test('shows "Compare saved runs" with none selected, never fetching (runs prop provided)', () => {
    render(<RunComparisonPicker modelId="m1" runs={runs} selectedIds={new Set()} onToggle={vi.fn()} />);
    expect(screen.getByText('Compare saved runs ▾')).toBeTruthy();
    fireEvent.click(screen.getByText('Compare saved runs ▾'));
    expect(getRuns).not.toHaveBeenCalled();
    expect(screen.getByText('First run')).toBeTruthy();
  });

  test('the button label reflects the current selection count', () => {
    render(<RunComparisonPicker modelId="m1" runs={runs} selectedIds={new Set(['r1', 'r2'])} onToggle={vi.fn()} />);
    expect(screen.getByText('Comparing 2 runs ▾')).toBeTruthy();
  });

  test('checking a row calls onToggle with that run id', () => {
    const onToggle = vi.fn();
    render(<RunComparisonPicker modelId="m1" runs={runs} selectedIds={new Set()} onToggle={onToggle} />);
    fireEvent.click(screen.getByText('Compare saved runs ▾'));
    fireEvent.click(screen.getByLabelText('First run'));
    expect(onToggle).toHaveBeenCalledWith('r1');
  });

  test('excludeRunId hides that run from the list (e.g. the run currently being viewed)', () => {
    render(<RunComparisonPicker modelId="m1" runs={runs} selectedIds={new Set()} onToggle={vi.fn()} excludeRunId="r2" />);
    fireEvent.click(screen.getByText('Compare saved runs ▾'));
    expect(screen.getByText('First run')).toBeTruthy();
    expect(screen.queryByText('Second run')).toBeNull();
  });

  test(`unchecked rows disable once ${MAX_COMPARISON_RUNS} are already selected, without disabling the checked ones`, () => {
    const manyRuns = Array.from({ length: MAX_COMPARISON_RUNS + 1 }, (_, i) => ({ id: `r${i}`, run_label: `Run ${i}` }));
    const selected = new Set(manyRuns.slice(0, MAX_COMPARISON_RUNS).map(r => r.id));
    render(<RunComparisonPicker modelId="m1" runs={manyRuns} selectedIds={selected} onToggle={vi.fn()} />);
    fireEvent.click(screen.getByText(`Comparing ${MAX_COMPARISON_RUNS} runs ▾`));
    const lastRun = manyRuns[manyRuns.length - 1];
    expect(screen.getByLabelText(lastRun.run_label).disabled).toBe(true);
    expect(screen.getByLabelText(manyRuns[0].run_label).disabled).toBe(false); // already checked — stays clickable (to uncheck)
    expect(screen.getByText(`Up to ${MAX_COMPARISON_RUNS} at a time.`)).toBeTruthy();
  });

  test('an empty run list (after excluding) shows a plain empty message, not a crash', () => {
    render(<RunComparisonPicker modelId="m1" runs={[]} selectedIds={new Set()} onToggle={vi.fn()} />);
    fireEvent.click(screen.getByText('Compare saved runs ▾'));
    expect(screen.getByText('No other saved runs yet.')).toBeTruthy();
  });

  // Regression: a user reported not understanding what selecting a saved
  // run here actually does to the charts below — the dropdown offered no
  // explanation beyond a hover-only title tooltip on the closed button.
  test('explains what selecting a run does, once at least one is selectable', () => {
    render(<RunComparisonPicker modelId="m1" runs={runs} selectedIds={new Set()} onToggle={vi.fn()} />);
    fireEvent.click(screen.getByText('Compare saved runs ▾'));
    expect(screen.getByText(/overlay as dashed lines on the charts below/i)).toBeTruthy();
  });

  test('no explanatory hint when there is nothing selectable yet', () => {
    render(<RunComparisonPicker modelId="m1" runs={[]} selectedIds={new Set()} onToggle={vi.fn()} />);
    fireEvent.click(screen.getByText('Compare saved runs ▾'));
    expect(screen.queryByText(/overlay as dashed lines/i)).toBeNull();
  });
});

describe('RunComparisonPicker — lazy self-fetch (no runs prop)', () => {
  test('fetches via getRuns only once opened, not on mount', async () => {
    getRuns.mockResolvedValue({ data: runs });
    render(<RunComparisonPicker modelId="m1" selectedIds={new Set()} onToggle={vi.fn()} />);
    expect(getRuns).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText('Compare saved runs ▾'));
    await waitFor(() => expect(screen.getByText('First run')).toBeTruthy());
    expect(getRuns).toHaveBeenCalledWith('m1');
  });

  test('shows a loading state before the fetch resolves', async () => {
    getRuns.mockReturnValue(new Promise(() => {})); // never resolves
    render(<RunComparisonPicker modelId="m1" selectedIds={new Set()} onToggle={vi.fn()} />);
    fireEvent.click(screen.getByText('Compare saved runs ▾'));
    expect(screen.getByText('Loading…')).toBeTruthy();
  });
});

// The Run tab's old standalone "Compare vs. previous run" checkbox now
// lives here as a pinned preset row above the saved-run list — a
// comparison that isn't a saved-run id (the in-memory previous-run
// baseline), so it bypasses onToggle/selectedIds entirely and never
// counts against MAX_COMPARISON_RUNS.
describe('RunComparisonPicker — preset row', () => {
  const preset = (overrides = {}) => ({
    label: 'Previous run', checked: false, disabled: false, title: 'tip', onToggle: vi.fn(), ...overrides,
  });

  test('renders as the first dropdown row when the preset prop is given, absent otherwise', () => {
    const { unmount } = render(<RunComparisonPicker modelId="m1" runs={runs} selectedIds={new Set()} onToggle={vi.fn()} preset={preset()} />);
    fireEvent.click(screen.getByText('Compare saved runs ▾'));
    expect(screen.getByLabelText('Previous run')).toBeTruthy();
    unmount();
    render(<RunComparisonPicker modelId="m1" runs={runs} selectedIds={new Set()} onToggle={vi.fn()} />);
    fireEvent.click(screen.getByText('Compare saved runs ▾'));
    expect(screen.queryByLabelText('Previous run')).toBeNull();
  });

  test('toggling the preset calls its own onToggle with the new boolean, never the saved-run onToggle', () => {
    const presetToggle = vi.fn();
    const runToggle = vi.fn();
    render(<RunComparisonPicker modelId="m1" runs={runs} selectedIds={new Set()} onToggle={runToggle} preset={preset({ onToggle: presetToggle })} />);
    fireEvent.click(screen.getByText('Compare saved runs ▾'));
    fireEvent.click(screen.getByLabelText('Previous run'));
    expect(presetToggle).toHaveBeenCalledWith(true);
    expect(runToggle).not.toHaveBeenCalled();
  });

  test('a disabled preset renders unclickable with its tooltip', () => {
    render(<RunComparisonPicker modelId="m1" runs={runs} selectedIds={new Set()} onToggle={vi.fn()} preset={preset({ disabled: true, title: 'Run again to compare' })} />);
    fireEvent.click(screen.getByText('Compare saved runs ▾'));
    const checkbox = screen.getByLabelText('Previous run');
    expect(checkbox.disabled).toBe(true);
    expect(checkbox.closest('label').title).toBe('Run again to compare');
  });

  test('a checked preset counts in the trigger label but not against the saved-run cap', () => {
    const manyRuns = Array.from({ length: MAX_COMPARISON_RUNS }, (_, i) => ({ id: `r${i}`, run_label: `Run ${i}` }));
    render(<RunComparisonPicker modelId="m1" runs={manyRuns} selectedIds={new Set(['r0'])} onToggle={vi.fn()} preset={preset({ checked: true })} />);
    // 1 saved run + checked preset = "Comparing 2 runs"
    fireEvent.click(screen.getByText('Comparing 2 runs ▾'));
    // Cap is about selectedIds.size (1 of 3) — remaining saved-run rows stay enabled.
    expect(screen.getByLabelText('Run 1').disabled).toBe(false);
    expect(screen.getByLabelText('Run 2').disabled).toBe(false);
  });

  test('preset-only mount with no modelId shows the empty-list message, not an endless loading state', () => {
    render(<RunComparisonPicker selectedIds={new Set()} onToggle={vi.fn()} preset={preset()} />);
    fireEvent.click(screen.getByText('Compare saved runs ▾'));
    expect(screen.getByLabelText('Previous run')).toBeTruthy();
    expect(screen.getByText('No other saved runs yet.')).toBeTruthy();
    expect(screen.queryByText('Loading…')).toBeNull();
  });
});

// Regression: the dropdown used to be position:absolute; right:0 nested
// under its own trigger button, unclamped to the viewport -- once the
// button sat anywhere left of ~260px from a narrow phone's left edge, the
// panel extended past x=0 and got clipped by an ancestor's overflow
// instead of scrolling into view. It's now a usePopover()-driven portal
// (same pattern as HeaderAccountMenu.jsx) rendered directly into
// document.body with position:fixed, so no ancestor's overflow/clipping
// context can affect it.
describe('RunComparisonPicker — viewport-safe positioning (portal)', () => {
  test('the open dropdown panel is portal-rendered as a direct child of document.body, not nested under the trigger', () => {
    render(<RunComparisonPicker modelId="m1" runs={runs} selectedIds={new Set()} onToggle={vi.fn()} />);
    const trigger = screen.getByText('Compare saved runs ▾');
    fireEvent.click(trigger);
    const panel = screen.getByText('First run').closest('div[style*="position: fixed"]');
    expect(panel).toBeTruthy();
    expect(panel.parentElement).toBe(document.body);
    // Not a descendant of the trigger's own container -- an ancestor
    // overflow:hidden/auto there could otherwise clip it again.
    expect(trigger.contains(panel)).toBe(false);
  });
});
