import { describe, test, expect, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import RunControls from '../../src/ui/execute/RunControls.jsx';

afterEach(cleanup);

function renderControls(isMobile) {
  return render(
    <RunControls
      status="idle" onRun={() => {}} onCancel={() => {}} validationErrors={[]}
      isMobile={isMobile}
      showSettings={false} onToggleSettings={() => {}}
      showGoals={false} onToggleGoals={() => {}}
      showSeriesPanel={false} onToggleSeriesPanel={() => {}}
      canSaveRun={false} onSaveRun={() => {}} runSaved={null}
      resolvedSeed={null}
      hasBaseline={false} showBaseline={false} onShowBaselineChange={() => {}}
      showViewToggle={false} view="Overlay" onViewChange={() => {}} viewOptions={[]}
    />
  );
}

describe('RunControls — Series toggle prominence', () => {
  test('desktop: 📊 Series is directly visible, no menu needed', () => {
    renderControls(false);
    expect(screen.getByRole('button', { name: /📊 Series/ })).toBeTruthy();
  });

  test('mobile: 📊 Series is directly visible too, not buried in the ☰ menu', () => {
    renderControls(true);
    expect(screen.getByRole('button', { name: /📊 Series/ })).toBeTruthy();
    // Settings/Goals stay menu-only — confirms only Series was pulled out.
    expect(screen.queryByRole('button', { name: /⚙ Settings/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /🎯 Goals/ })).toBeNull();
  });

  test('mobile: Settings/Goals appear once the ☰ menu is opened', () => {
    renderControls(true);
    fireEvent.click(screen.getByRole('button', { name: '☰' }));
    expect(screen.getByRole('button', { name: /⚙ Settings/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /🎯 Goals/ })).toBeTruthy();
  });
});
