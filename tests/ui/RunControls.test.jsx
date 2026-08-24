import { describe, test, expect, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import RunControls from '../../src/ui/execute/RunControls.jsx';

afterEach(cleanup);

function renderControls(isMobile, overrides = {}) {
  return render(
    <RunControls
      status="idle" onRun={() => {}} onCancel={() => {}} validationErrors={[]}
      isMobile={isMobile}
      showSettings={false} onToggleSettings={() => {}}
      showGoals={false} onToggleGoals={() => {}}
      showRealityChecks={false} onToggleRealityChecks={() => {}}
      canSaveRun={false} onSaveRun={() => {}} runSaved={null}
      resolvedSeed={null}
      hasBaseline={false} showBaseline={false} onShowBaselineChange={() => {}}
      showViewToggle={false} view="Overlay" onViewChange={() => {}} viewOptions={[]}
      {...overrides}
    />
  );
}

describe('RunControls — Settings/Goals toggle layout', () => {
  test('desktop: Settings and Goals are directly visible', () => {
    renderControls(false);
    expect(screen.getByRole('button', { name: /Settings/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Goals/ })).toBeTruthy();
  });

  test('mobile: Settings/Goals are buried in the ☰ menu', () => {
    renderControls(true);
    expect(screen.queryByRole('button', { name: /Settings/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /Goals/ })).toBeNull();
  });

  test('mobile: Settings/Goals appear once the ☰ menu is opened', () => {
    renderControls(true);
    fireEvent.click(screen.getByRole('button', { name: 'Menu' }));
    expect(screen.getByRole('button', { name: /Settings/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Goals/ })).toBeTruthy();
  });
});

// 4E (FN-15): Reality Checks toggle sits beside Goals, same show/hide rules.
describe('RunControls — Reality Checks toggle (4E)', () => {
  test('desktop: Reality Checks is directly visible and calls onToggleRealityChecks', () => {
    const onToggle = vi.fn();
    renderControls(false, { onToggleRealityChecks: onToggle });
    const btn = screen.getByRole('button', { name: /Reality Checks/ });
    expect(btn).toBeTruthy();
    fireEvent.click(btn);
    expect(onToggle).toHaveBeenCalledTimes(1);
  });

  test('mobile: Reality Checks is buried in the ☰ menu until opened', () => {
    renderControls(true);
    expect(screen.queryByRole('button', { name: /Reality Checks/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Menu' }));
    expect(screen.getByRole('button', { name: /Reality Checks/ })).toBeTruthy();
  });
});

// Regression (CR-16/UX-34): a failed run-record save used to show the same
// "✓ Run saved" text as a successful one — runSaved now distinguishes them.
describe('RunControls — run-save status', () => {
  test('runSaved=null shows neither the success nor the error indicator', () => {
    renderControls(false, { runSaved: null });
    expect(screen.queryByText(/Run saved/)).toBeNull();
    expect(screen.queryByText(/Couldn.t save run/)).toBeNull();
  });

  test("runSaved='saved' shows the success indicator", () => {
    renderControls(false, { runSaved: 'saved' });
    expect(screen.getByText('Run saved')).toBeTruthy();
    expect(screen.queryByText(/Couldn.t save run/)).toBeNull();
  });

  test("runSaved='error' shows a distinct failure indicator, never the success text", () => {
    renderControls(false, { runSaved: 'error' });
    expect(screen.getByText(/Couldn.t save run/)).toBeTruthy();
    expect(screen.queryByText('Run saved')).toBeNull();
  });
});

// 4A (FN-25, widened): RunComparisonPicker only renders once both modelId
// and a comparisonIds Set are supplied — an unsaved model (no id yet) has
// no saved runs to compare against.
describe('RunControls — comparison picker gating', () => {
  test('no picker renders when modelId/comparisonIds are omitted (unsaved model)', () => {
    renderControls(false);
    expect(screen.queryByText(/Compare saved runs/)).toBeNull();
  });

  test('the picker renders once modelId and comparisonIds are both supplied', () => {
    renderControls(false, { modelId: 'm1', comparisonIds: new Set(), onToggleComparison: () => {} });
    expect(screen.getByText('Compare saved runs ▾')).toBeTruthy();
  });
});
