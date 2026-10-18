import React from 'react';
import { describe, test, expect, vi, afterEach } from 'vitest';
import { render, screen, waitFor, cleanup, act } from '@testing-library/react';

// useSimulation drives a real Web Worker, unavailable in jsdom — mock it
// with a controllable fake that still uses real React state, so `run()`
// can flip status/result the same way the real hook does. 'complete' is
// deferred to a microtask (not set synchronously alongside 'running' in
// the same batch) so each run genuinely commits 'running' before
// 'complete' — collapsing both into one React commit (as an earlier
// version of this mock did) makes a SECOND run's status appear unchanged
// ('complete' -> 'complete') to React's dependency check, since it never
// observes the intervening 'running' commit, silently skipping any effect
// keyed on `[status]` for that second run. Real runs go through an actual
// Web Worker round-trip and never hit this collapse; only the synchronous
// mock could.
vi.mock('../../src/ui/execute/useSimulation.js', () => ({
  useSimulation: () => {
    const [status, setStatus] = React.useState('idle');
    const [result, setResult] = React.useState(null);
    return {
      status, result, error: null, cancel: () => {},
      run: () => {
        setStatus('running');
        setResult(null);
        Promise.resolve().then(() => {
          setStatus('complete');
          setResult({ timeAxis: [0, 1], timeSeries: { s1: [10, 20] } });
        });
      },
    };
  },
}));

// createRun never resolves — simulates a hung/slow save so the fix's actual
// point (baseline availability must NOT depend on this promise settling)
// is what's under test, not a race with it resolving quickly.
vi.mock('../../src/db/models.js', () => ({
  createRun: vi.fn(() => new Promise(() => {})),
  createScenario: vi.fn(() => Promise.resolve({})),
}));

// Mock every heavy child so this stays a focused test of ExecutePanel's own
// baseline state, not a full rendering smoke test. RunControls is kept
// real-ish via a stub that surfaces the one prop under test as text.
vi.mock('../../src/ui/execute/RunControls.jsx', () => ({
  default: ({ hasBaseline, onRun, onViewChange }) => (
    <div>
      <span>{hasBaseline ? 'HAS_BASELINE' : 'NO_BASELINE'}</span>
      <button onClick={onRun}>Run</button>
      {/* Real view-switcher is mocked away above; these stand in for it.
          "Switch to Diagram" — Per variable is now ExecutePanel's default
          view, so tests exercising Flow-specific behavior need an explicit
          way to switch into it. "Switch to Overlay" — the reverse, for
          tests exercising the view-driven zen-mode effect's "leaving Flow
          turns zen back off" side (zen only auto-engages on Flow once a
          result exists; either non-Flow target works for that assertion). */}
      {onViewChange && <button onClick={() => onViewChange('Flow')}>Switch to Diagram</button>}
      {onViewChange && <button onClick={() => onViewChange('Overlay')}>Switch to Overlay</button>}
    </div>
  ),
}));
vi.mock('../../src/ui/execute/RunSettingsPanel.jsx', () => ({ default: () => null }));
vi.mock('../../src/ui/execute/GoalsPanel.jsx', () => ({ default: () => null, evaluateGoals: () => [] }));
vi.mock('../../src/ui/execute/LiveParameterSliders.jsx', () => ({ default: () => <div>LIVE_SLIDERS</div> }));
vi.mock('../../src/ui/execute/ResultsOverlayChart.jsx', () => ({ default: () => null }));
vi.mock('../../src/ui/execute/ResultsPerVariableGrid.jsx', () => ({ default: () => null }));
vi.mock('../../src/ui/execute/ResultsFlowReplay.jsx', () => ({ default: () => <div>FLOW_REPLAY</div> }));
vi.mock('../../src/ui/execute/ResultsMetricCards.jsx', () => ({ default: () => <div>METRIC_CARDS</div> }));
vi.mock('../../src/ui/execute/ResultsTable.jsx', () => ({ default: () => null }));
vi.mock('../../src/ui/execute/ResultsSection.jsx', () => ({
  default: ({ label, badge, badgeTitle, children }) => <div>{label}{badge != null && <span title={badgeTitle}>{badge}</span>}{children}</div>,
}));

const { default: ExecutePanel } = await import('../../src/ui/execute/ExecutePanel.jsx');

afterEach(cleanup);

function model() {
  return {
    id: 'm1', name: 'Test',
    stocks: [{ id: 's1', name: 'S' }], flows: [], auxiliaries: [], constants: [],
    experimentDefaults: { stopTime: 1, dt: 1, integrationMethod: 'euler', outputVariables: ['s1'] },
  };
}

describe('ExecutePanel — root height/scroll (Flow-canvas fill fix)', () => {
  // ExecutePanel's own root div (not mocked here, unlike its children) is
  // the scroll owner for the 'run' tab now -- height:'100%' resolves
  // against ExecuteShell.jsx's bounded wrapper, and overflowY switches
  // per-view (and, within Flow view, per-breakpoint -- clipping only pays
  // for itself in the side-by-side desktop layout, so mobile/tablet Flow
  // view stays scrollable instead — see the root style's own comment).
  // `view` defaults to 'Per variable' now, so Flow-specific behavior needs
  // an explicit switch via the RunControls stub's "Switch to Diagram"
  // button (see the mock above).
  test('root has height:100% and overflowY:auto by default (Per variable), :hidden once switched to Flow, on desktop', () => {
    const { container } = render(<ExecutePanel model={model()} userId="u1" onResult={() => {}} onChange={() => {}} />);
    const root = container.firstChild;
    expect(root.style.height).toBe('100%');
    expect(root.style.overflowY).toBe('auto');
    act(() => { screen.getByText('Switch to Diagram').click(); });
    expect(root.style.overflowY).toBe('hidden');
  });

  test('overflowY stays auto in Flow view once the tablet breakpoint is hit', () => {
    const originalMatchMedia = window.matchMedia;
    window.matchMedia = query => ({
      matches: true, media: query, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {},
    });
    try {
      const { container } = render(<ExecutePanel model={model()} userId="u1" onResult={() => {}} onChange={() => {}} />);
      act(() => { screen.getByText('Switch to Diagram').click(); });
      const root = container.firstChild;
      expect(root.style.overflowY).toBe('auto');
    } finally {
      window.matchMedia = originalMatchMedia;
    }
  });
});

// The Diagram (Flow) view's own zen-mode toggle (⛶/Escape) only exists
// inside ResultsFlowReplay.jsx — leaving Flow view unmounts it, taking
// that control with it. Tying zen mode's lifecycle to `view` (not just
// defaulting it on) is what keeps a user from getting stuck in zen mode
// with no visible way to turn it back off.
describe('ExecutePanel — Diagram (Flow) view drives zen mode automatically (only once there is a result to show)', () => {
  test('mounting on the default (Per variable) view does not turn zen mode on', () => {
    const onZenModeChange = vi.fn();
    render(<ExecutePanel model={model()} userId="u1" onResult={() => {}} onChange={() => {}} onZenModeChange={onZenModeChange} />);
    expect(onZenModeChange).toHaveBeenCalledWith(false);
  });

  // Regression: zen mode used to auto-engage the instant `view` became
  // 'Flow', even before any run had completed -- hiding RunControls (the
  // Run button) with nothing rendered underneath (the results block,
  // including ResultsFlowReplay's own zen-exit toggle) able to turn it
  // back off. A genuine dead end on first load. Requiring `showResults`
  // too means zen mode only engages once Flow view actually has
  // something to show, i.e. once its own exit control is guaranteed to
  // be mounted.
  test('switching to Flow before any run has completed does NOT turn zen mode on', () => {
    const onZenModeChange = vi.fn();
    render(<ExecutePanel model={model()} userId="u1" onResult={() => {}} onChange={() => {}} onZenModeChange={onZenModeChange} />);
    onZenModeChange.mockClear();
    act(() => { screen.getByText('Switch to Diagram').click(); });
    expect(onZenModeChange).toHaveBeenCalledWith(false);
    expect(onZenModeChange).not.toHaveBeenCalledWith(true);
    // RunControls (the Run button) must stay reachable -- the actual bug.
    expect(screen.getByText('Run')).toBeTruthy();
  });

  test('switching to Flow after a run has completed turns zen mode on', async () => {
    const onZenModeChange = vi.fn();
    render(<ExecutePanel model={model()} userId="u1" onResult={() => {}} onChange={() => {}} onZenModeChange={onZenModeChange} />);
    act(() => { screen.getByText('Run').click(); });
    await waitFor(() => expect(screen.getByText('METRIC_CARDS')).toBeTruthy());
    onZenModeChange.mockClear();
    act(() => { screen.getByText('Switch to Diagram').click(); });
    expect(onZenModeChange).toHaveBeenCalledWith(true);
  });

  // On a phone zen mode would hide the tabs and Run controls with no
  // Escape key to undo it, so it never turns on by itself there.
  test('on a phone, switching to Flow after a run does NOT turn zen mode on', async () => {
    const originalMatchMedia = window.matchMedia;
    window.matchMedia = query => ({
      matches: true, media: query, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {},
    });
    try {
      const onZenModeChange = vi.fn();
      render(<ExecutePanel model={model()} userId="u1" onResult={() => {}} onChange={() => {}} onZenModeChange={onZenModeChange} />);
      act(() => { screen.getByText('Run').click(); });
      await waitFor(() => expect(screen.getByText('METRIC_CARDS')).toBeTruthy());
      act(() => { screen.getByText('Switch to Diagram').click(); });
      expect(onZenModeChange).not.toHaveBeenCalledWith(true);
    } finally {
      window.matchMedia = originalMatchMedia;
    }
  });

  test('switching away from a shown Flow view to another view turns zen mode back off', async () => {
    const onZenModeChange = vi.fn();
    render(<ExecutePanel model={model()} userId="u1" onResult={() => {}} onChange={() => {}} onZenModeChange={onZenModeChange} />);
    act(() => { screen.getByText('Run').click(); });
    await waitFor(() => expect(screen.getByText('METRIC_CARDS')).toBeTruthy());
    act(() => { screen.getByText('Switch to Diagram').click(); });
    onZenModeChange.mockClear();
    act(() => { screen.getByText('Switch to Overlay').click(); });
    expect(onZenModeChange).toHaveBeenCalledWith(false);
  });
});

describe('ExecutePanel — zen mode hides RunControls, LiveParameterSliders, and Metrics', () => {
  test('all three disappear when zenMode is true, but the Flow canvas itself stays', async () => {
    const { rerender } = render(<ExecutePanel model={model()} userId="u1" onResult={() => {}} onChange={() => {}} zenMode={false} onZenModeChange={() => {}} />);
    expect(screen.getByText('NO_BASELINE')).toBeTruthy();
    expect(screen.getByText('LIVE_SLIDERS')).toBeTruthy();
    // Default view is Per variable now — switch to Flow explicitly so the
    // canvas-stays-through-zen-mode assertion below has a Flow canvas to
    // find (view state lives in ExecutePanel and survives the rerender()
    // below, same component instance).
    act(() => { screen.getByText('Switch to Diagram').click(); });
    act(() => { screen.getByText('Run').click(); });
    await waitFor(() => expect(screen.getByText('METRIC_CARDS')).toBeTruthy());
    expect(screen.getByText('Metrics')).toBeTruthy();

    rerender(<ExecutePanel model={model()} userId="u1" onResult={() => {}} onChange={() => {}} zenMode onZenModeChange={() => {}} />);
    expect(screen.queryByText('NO_BASELINE')).toBeNull();
    expect(screen.queryByText('LIVE_SLIDERS')).toBeNull();
    expect(screen.queryByText('METRIC_CARDS')).toBeNull();
    expect(screen.queryByText('Metrics')).toBeNull();
    // Zen mode hides chrome, not the results view itself -- still in Flow
    // view (switched above), so that's ResultsFlowReplay (mocked), not a
    // "Results" section label (Flow renders as a direct child, no
    // ResultsSection wrapper).
    expect(screen.getByText('FLOW_REPLAY')).toBeTruthy();
  });
});

// Regression: the Metrics badge is the TOTAL recorded series count, which
// rarely matches how many cards ResultsMetricCards actually shows (it
// filters to the curated Output Variables) — badgeTitle exists so that gap
// is explained via tooltip instead of silently confusing.
describe('ExecutePanel — Metrics badge tooltip explains total vs. curated count', () => {
  test('badge shows the total series count; its title explains how many are actually shown', async () => {
    // The mocked useSimulation (top of file) always returns a fixed
    // single-series result ({timeSeries: {s1: [...]}}) regardless of the
    // model, so seriesList is always length 1 here — the mismatch this test
    // exercises is total(1) vs. curated(0), by curating a DIFFERENT
    // variable ('s2', never actually recorded) so s1 ends up hidden.
    const m = {
      id: 'm1', name: 'Test',
      stocks: [{ id: 's1', name: 'S1' }], flows: [], auxiliaries: [], constants: [],
      experimentDefaults: { stopTime: 1, dt: 1, integrationMethod: 'euler', outputVariables: ['s2'] },
    };
    render(<ExecutePanel model={m} userId="u1" onResult={() => {}} onChange={() => {}} />);
    act(() => { screen.getByText('Run').click(); });
    await waitFor(() => expect(screen.getByText('METRIC_CARDS')).toBeTruthy());
    const badge = screen.getByText('1'); // total recorded: s1
    expect(badge.title).toMatch(/1 variables recorded.*showing 0 curated output variables/);
  });
});

describe('ExecutePanel — baseline availability (regression)', () => {
  // baselineRef used to be a plain useRef, mutated inside a useEffect when a
  // run completed. Mutating a ref doesn't itself schedule a re-render, so
  // hasBaseline and the baselineSeries/baselineChartData useMemos deriving
  // from it were only guaranteed correct on whatever render happened to run
  // next — in this codebase that's normally the SAME effect-flush window
  // (a separate effect resets scrubIndex/hiddenKeys on every completed run
  // regardless of createRun, which incidentally forces a re-render and
  // masks the staleness here), but relying on an unrelated effect to paper
  // over a memo whose own dependency is a ref read is fragile — nothing
  // guarantees that effect keeps existing or keeps firing. Converting to
  // real state (setBaselineRef) makes the update deterministic on its own
  // terms rather than by accident. createRun here never resolves, isolating
  // the assertion from that particular (already-fine) save-driven path.
  //
  // A SECOND bug (reported by a user as "I thought the run view let me
  // compare against a baseline .. not obvious") sat right next to this
  // fix: the effect stored THIS run's own just-computed `result` as the
  // baseline, which is also exactly what displayResult already equals —
  // so the "Baseline" overlay always compared a run against itself
  // (identical lines, no visible difference), never against a genuinely
  // previous run. The fix rolls a real previous-run snapshot forward via
  // lastRealResultRef instead — see ExecutePanel.jsx.
  test('the first run alone does not yet have a baseline to compare against', async () => {
    render(<ExecutePanel model={model()} userId="u1" onResult={() => {}} onChange={() => {}} />);
    expect(screen.getByText('NO_BASELINE')).toBeTruthy();
    act(() => { screen.getByText('Run').click(); });
    await waitFor(() => expect(screen.getByText('METRIC_CARDS')).toBeTruthy());
    expect(screen.getByText('NO_BASELINE')).toBeTruthy();
  });

  test('a second run makes the first run available as its baseline', async () => {
    render(<ExecutePanel model={model()} userId="u1" onResult={() => {}} onChange={() => {}} />);
    act(() => { screen.getByText('Run').click(); });
    await waitFor(() => expect(screen.getByText('METRIC_CARDS')).toBeTruthy());
    expect(screen.getByText('NO_BASELINE')).toBeTruthy();

    act(() => { screen.getByText('Run').click(); });
    await waitFor(() => expect(screen.getByText('HAS_BASELINE')).toBeTruthy());
  });
});
