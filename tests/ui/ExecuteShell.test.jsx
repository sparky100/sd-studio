import { describe, test, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';

// Mock every sub-tab panel — this file only tests ExecuteShell's own
// tab-switching and the content wrapper's overflowY behavior (the "Run
// tab canvas fill" fix), not any panel's internals.
vi.mock('../../src/ui/execute/ExecutePanel.jsx', () => ({ default: () => <div>RUN_PANEL</div> }));
vi.mock('../../src/ui/execute/SensitivityPanel.jsx', () => ({ default: () => <div>SENSITIVITY_PANEL</div> }));
vi.mock('../../src/ui/execute/ScenarioPanel.jsx', () => ({ default: () => <div>SCENARIOS_PANEL</div> }));
vi.mock('../../src/ui/execute/AIInsightsPanel.jsx', () => ({ default: () => <div>AI_PANEL</div> }));
vi.mock('../../src/ui/execute/FitToDataPanel.jsx', () => ({ default: () => <div>FIT_PANEL</div> }));
vi.mock('../../src/ui/execute/LoopDominancePanel.jsx', () => ({ default: () => <div>LOOPS_PANEL</div> }));

const { default: ExecuteShell } = await import('../../src/ui/execute/ExecuteShell.jsx');

afterEach(cleanup);

function model() {
  return { id: 'm1', name: 'Test', stocks: [], flows: [], auxiliaries: [], constants: [] };
}

describe('ExecuteShell — content wrapper overflowY (Run-canvas fill fix)', () => {
  test('overflowY is hidden on the default "run" tab', () => {
    const { container } = render(<ExecuteShell model={model()} />);
    expect(screen.getByText('RUN_PANEL')).toBeTruthy();
    const wrapper = screen.getByText('RUN_PANEL').parentElement;
    expect(wrapper.style.overflowY).toBe('hidden');
  });

  test('overflowY reverts to auto after switching to another sub-tab', () => {
    const { container } = render(<ExecuteShell model={model()} />);
    fireEvent.click(screen.getByText('Sensitivity'));
    expect(screen.getByText('SENSITIVITY_PANEL')).toBeTruthy();
    const wrapper = screen.getByText('SENSITIVITY_PANEL').parentElement;
    expect(wrapper.style.overflowY).toBe('auto');
  });

  test('switching back to Run restores overflowY:hidden', () => {
    render(<ExecuteShell model={model()} />);
    fireEvent.click(screen.getByText('Sensitivity'));
    fireEvent.click(screen.getByText('Run'));
    const wrapper = screen.getByText('RUN_PANEL').parentElement;
    expect(wrapper.style.overflowY).toBe('hidden');
  });
});

describe('ExecuteShell — Fit to data tab (Model Fit + Calibrate merged)', () => {
  test('one "Fit to data" tab replaces the separate Model Fit and Calibrate tabs', () => {
    render(<ExecuteShell model={model()} />);
    expect(screen.queryByText('Model Fit')).toBeNull();
    expect(screen.queryByText('Calibrate')).toBeNull();
    fireEvent.click(screen.getByText('Fit to data'));
    expect(screen.getByText('FIT_PANEL')).toBeTruthy();
  });
});

// Display label renamed 'Loops' -> 'Dominance' this session (disambiguates
// from the Draw canvas's own Loops panel and AI Insights' inner tab, both
// also called "Loops" before this rename) -- the tab's own `key` ('loops')
// and this file's mocked component ('LOOPS_PANEL') are internal ids,
// unaffected.
describe('ExecuteShell — Dominance tab (4G)', () => {
  test('switching to Dominance renders LoopDominancePanel', () => {
    render(<ExecuteShell model={model()} />);
    fireEvent.click(screen.getByText('Dominance'));
    expect(screen.getByText('LOOPS_PANEL')).toBeTruthy();
  });
});

describe('ExecuteShell — zen mode hides the sub-tab row', () => {
  test('sub-tab row is present by default and hidden when zenMode is true', () => {
    const { rerender } = render(<ExecuteShell model={model()} zenMode={false} onZenModeChange={() => {}} />);
    expect(screen.getByText('Sensitivity')).toBeTruthy();
    rerender(<ExecuteShell model={model()} zenMode onZenModeChange={() => {}} />);
    expect(screen.queryByText('Sensitivity')).toBeNull();
    // The active panel itself keeps rendering — zen mode hides chrome, not content.
    expect(screen.getByText('RUN_PANEL')).toBeTruthy();
  });
});
