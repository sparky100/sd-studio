import { describe, test, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';

// Mock every sub-tab panel — this file only tests ExecuteShell's own
// tab-switching, the content wrapper's overflowY behavior, and 5B's
// experiment routing (the "Run an AI-proposed experiment" flow). Panels
// echo the props ExecuteShell passes them so the routing is observable.
vi.mock('../../src/ui/execute/ExecutePanel.jsx', () => ({ default: () => <div>RUN_PANEL</div> }));
vi.mock('../../src/ui/execute/SensitivityPanel.jsx', () => ({
  default: ({ initialExperiment }) => <div>SENSITIVITY_PANEL{initialExperiment ? `:${initialExperiment.kind}` : ''}</div>,
}));
vi.mock('../../src/ui/execute/ScenarioPanel.jsx', () => ({
  default: ({ initialScenario }) => <div>SCENARIOS_PANEL{initialScenario ? `:${initialScenario.kind}` : ''}</div>,
}));
vi.mock('../../src/ui/execute/AIInsightsPanel.jsx', () => ({
  default: ({ onRunExperiment }) => (
    <div>
      AI_PANEL
      <button onClick={() => onRunExperiment({ kind: 'sensitivity' })}>RUN_SENS</button>
      <button onClick={() => onRunExperiment({ kind: 'scenario' })}>RUN_SCEN</button>
    </div>
  ),
}));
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

// 5B: AI Insights proposes an experiment; its Run button routes to the right
// sub-tab and hands the panel the resolved payload.
describe('ExecuteShell — AI-proposed experiment routing (5B)', () => {
  test('a sensitivity experiment switches to the Sensitivity tab and prefills it', () => {
    render(<ExecuteShell model={model()} />);
    fireEvent.click(screen.getByText('AI Insights'));
    fireEvent.click(screen.getByText('RUN_SENS'));
    expect(screen.getByText('SENSITIVITY_PANEL:sensitivity')).toBeTruthy();
  });

  test('a scenario experiment switches to the Scenarios tab and prefills it', () => {
    render(<ExecuteShell model={model()} />);
    fireEvent.click(screen.getByText('AI Insights'));
    fireEvent.click(screen.getByText('RUN_SCEN'));
    expect(screen.getByText('SCENARIOS_PANEL:scenario')).toBeTruthy();
  });
});

describe('ExecuteShell — phone sub-tabs', () => {
  test('are one swipeable row on a phone and wrap on desktop', () => {
    const previous = window.matchMedia;
    try {
      window.matchMedia = query => ({ matches: true, media: query, addEventListener() {}, removeEventListener() {} });
      const { unmount } = render(<ExecuteShell model={model()} />);
      const row = screen.getByTestId('run-subtabs');
      expect(row.style.flexWrap).toBe('nowrap');
      expect(row.style.overflowX).toBe('auto');
      unmount();
      window.matchMedia = query => ({ matches: false, media: query, addEventListener() {}, removeEventListener() {} });
      render(<ExecuteShell model={model()} />);
      expect(screen.getByTestId('run-subtabs').style.flexWrap).toBe('wrap');
    } finally { window.matchMedia = previous; }
  });
});
