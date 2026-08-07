import { describe, test, expect, vi, beforeAll, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import ResultsFlowReplay from '../../src/ui/execute/ResultsFlowReplay.jsx';

beforeAll(() => {
  // @xyflow/react (via VisualDesigner) and Recharts' ResponsiveContainer
  // both measure via ResizeObserver, which jsdom doesn't implement — a
  // no-op stub is enough for a render-only smoke test. Note: because of
  // this stub, ResponsiveContainer never receives real dimensions under
  // jsdom and so never mounts its own children — there's no chart DOM
  // (lines, axes, reference line) to assert against here, only the
  // ResultsFlowReplay-owned JSX around it (the section/column header, the
  // normalize-toggle button, presence/absence of the chart panel).
  global.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
});
afterEach(cleanup);
// Chart column width persists to localStorage — clear between tests so
// one test's resize doesn't leak into the next's "default width" assumption.
beforeEach(() => localStorage.clear());

// ResultsFlowReplay checks two independent breakpoints (mobile: 640px,
// tablet: 1024px) — a single boolean can't express "tablet but not
// mobile" (641-1024px), which is exactly the range that distinguishes the
// side-by-side desktop layout from the stacked fallback. Match on the
// pixel value embedded in each query string instead.
function setViewport({ isMobile = false, isTablet = false } = {}) {
  window.matchMedia = query => ({
    matches: query.includes('640') ? isMobile : query.includes('1024') ? isTablet : false,
    media: query, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {},
  });
}

const model = {
  stocks: [{ id: 's1', name: 'reservoir', units: '', initialEquation: '100' }],
  flows: [{ id: 'f1', name: 'outflow', units: '', equation: '0.1 * reservoir', sourceStockId: 's1', destStockId: null, biflow: false }],
  auxiliaries: [], constants: [], tableFunctions: [], causalLinks: [],
  graph: { nodes: {} },
  experimentDefaults: {},
};

const displayResult = { timeAxis: [0, 1, 2], timeSeries: { s1: [100, 90, 81] } };
const seriesList = [{ key: 's1', id: 's1', label: 'reservoir', unit: '' }];
const chartData = [{ time: 0, s1: 100 }, { time: 1, s1: 90 }, { time: 2, s1: 81 }];

function baseProps(overrides = {}) {
  return {
    model, displayResult, scrubIndex: 1, onScrubIndexChange: () => {},
    playing: false, onPlayingChange: () => {},
    showSparklines: false, onShowSparklinesChange: () => {},
    seriesList, chartData, hiddenKeys: new Set(), onToggleKey: () => {},
    ...overrides,
  };
}

describe('ResultsFlowReplay — time-series chart section', () => {
  test('hidden entirely when chartData is empty', () => {
    setViewport({ isMobile: false, isTablet: false });
    render(<ResultsFlowReplay {...baseProps({ chartData: [] })} />);
    expect(screen.queryByText('Time series')).toBeNull();
  });

  test('present at true desktop width (side-by-side column)', () => {
    setViewport({ isMobile: false, isTablet: false });
    render(<ResultsFlowReplay {...baseProps()} />);
    expect(screen.getByText('Time series')).toBeTruthy();
    expect(screen.getByText('Normalize scales')).toBeTruthy();
  });

  test('present but collapsed by default at mobile width (stacked fallback)', () => {
    setViewport({ isMobile: true, isTablet: true });
    render(<ResultsFlowReplay {...baseProps()} />);
    expect(screen.getByText('Time series')).toBeTruthy();
    // Collapsed -- ResultsSection only renders children (including the
    // normalize button) while open.
    expect(screen.queryByText('Normalize scales')).toBeNull();
  });

  test('clicking the section header expands it on mobile (stacked fallback)', () => {
    setViewport({ isMobile: true, isTablet: true });
    render(<ResultsFlowReplay {...baseProps()} />);
    fireEvent.click(screen.getByText('Time series'));
    expect(screen.getByText('Normalize scales')).toBeTruthy();
  });

  test('normalize toggle swaps its own label between the two states', () => {
    setViewport({ isMobile: false, isTablet: false });
    render(<ResultsFlowReplay {...baseProps()} />);
    const button = screen.getByText('Normalize scales');
    fireEvent.click(button);
    expect(screen.getByText('Show absolute values')).toBeTruthy();
    fireEvent.click(screen.getByText('Show absolute values'));
    expect(screen.getByText('Normalize scales')).toBeTruthy();
  });

  test('"Start at zero" toggle swaps its own label between the two states', () => {
    setViewport({ isMobile: false, isTablet: false });
    render(<ResultsFlowReplay {...baseProps()} />);
    const button = screen.getByText('Start at zero');
    fireEvent.click(button);
    expect(screen.getByText('Fit to data')).toBeTruthy();
    fireEvent.click(screen.getByText('Fit to data'));
    expect(screen.getByText('Start at zero')).toBeTruthy();
  });

  test('time-series content is still centered with a max width in the stacked fallback (true tablet)', () => {
    setViewport({ isMobile: false, isTablet: true });
    render(<ResultsFlowReplay {...baseProps()} />);
    const wrapper = screen.getByText('Normalize scales').closest('div').parentElement;
    expect(wrapper.style.maxWidth).toBe('900px');
    expect(wrapper.style.marginLeft).toBe('auto');
    expect(wrapper.style.marginRight).toBe('auto');
  });

  test('no max-width centering wrapper in the side-by-side column (true desktop)', () => {
    setViewport({ isMobile: false, isTablet: false });
    render(<ResultsFlowReplay {...baseProps()} />);
    const wrapper = screen.getByText('Normalize scales').closest('div').parentElement;
    expect(wrapper.style.maxWidth).toBe('');
  });

  test('renders without crashing when there is no result yet', () => {
    setViewport({ isMobile: false, isTablet: false });
    expect(() => render(<ResultsFlowReplay {...baseProps({ displayResult: null, chartData: [] })} />)).not.toThrow();
  });
});

describe('ResultsFlowReplay — side-by-side layout (true desktop)', () => {
  test('content row lays out as a row, not a column', () => {
    setViewport({ isMobile: false, isTablet: false });
    const { container } = render(<ResultsFlowReplay {...baseProps()} />);
    // The content row is the outer wrapper's first child (canvas div and
    // chart column are its own children); TimeScrubber is the outer
    // wrapper's second/last child, outside the row.
    const outer = container.firstChild;
    const contentRow = outer.children[0];
    expect(contentRow.style.flexDirection).toBe('row');
  });

  test('collapsing the chart column shrinks it to a fixed 44px strip (canvas reclaims the rest via its own flex:1)', () => {
    setViewport({ isMobile: false, isTablet: false });
    const { container } = render(<ResultsFlowReplay {...baseProps()} />);
    const outer = container.firstChild;
    const contentRow = outer.children[0];
    // Canvas is always flex:'1 1 0%' now -- it's the chart column's own
    // fixed-pixel flex-basis (open: chartWidth, collapsed: 44px) that
    // determines how much room the canvas actually gets.
    expect(contentRow.children[0].style.flex).toBe('1 1 0%');
    expect(contentRow.children[1].style.flex).toBe('0 0 420px'); // CHART_WIDTH_DEFAULT

    fireEvent.click(screen.getByLabelText('Collapse time series panel'));
    expect(contentRow.children[1].style.flex).toBe('0 0 44px');
    expect(screen.queryByText('Normalize scales')).toBeNull();
    expect(screen.getByLabelText('Show time series panel')).toBeTruthy();

    fireEvent.click(screen.getByLabelText('Show time series panel'));
    expect(contentRow.children[1].style.flex).toBe('0 0 420px');
    expect(screen.getByText('Normalize scales')).toBeTruthy();
  });

  test('the resize handle grows the chart column via ArrowLeft and shrinks via ArrowRight', () => {
    setViewport({ isMobile: false, isTablet: false });
    const { container } = render(<ResultsFlowReplay {...baseProps()} />);
    const outer = container.firstChild;
    const contentRow = outer.children[0];
    const handle = screen.getByLabelText('Resize time series panel');

    fireEvent.keyDown(handle, { key: 'ArrowLeft' });
    expect(contentRow.children[1].style.flex).toBe('0 0 440px');

    fireEvent.keyDown(handle, { key: 'ArrowRight' });
    expect(contentRow.children[1].style.flex).toBe('0 0 420px');
  });

  test('the resize handle clamps to CHART_WIDTH_MIN/MAX', () => {
    setViewport({ isMobile: false, isTablet: false });
    const { container } = render(<ResultsFlowReplay {...baseProps()} />);
    const outer = container.firstChild;
    const contentRow = outer.children[0];
    const handle = screen.getByLabelText('Resize time series panel');

    for (let i = 0; i < 20; i++) fireEvent.keyDown(handle, { key: 'ArrowRight' }); // shrink well past the floor
    expect(contentRow.children[1].style.flex).toBe('0 0 280px');

    for (let i = 0; i < 30; i++) fireEvent.keyDown(handle, { key: 'ArrowLeft' }); // grow well past the ceiling
    expect(contentRow.children[1].style.flex).toBe('0 0 700px');
  });

  test('a resized width persists to localStorage and survives remount', () => {
    setViewport({ isMobile: false, isTablet: false });
    const { container, unmount } = render(<ResultsFlowReplay {...baseProps()} />);
    fireEvent.keyDown(screen.getByLabelText('Resize time series panel'), { key: 'ArrowLeft' });
    unmount();

    const { container: container2 } = render(<ResultsFlowReplay {...baseProps()} />);
    const contentRow2 = container2.firstChild.children[0];
    expect(contentRow2.children[1].style.flex).toBe('0 0 440px');
  });

  test('no resize handle in the stacked fallback (true tablet)', () => {
    setViewport({ isMobile: false, isTablet: true });
    render(<ResultsFlowReplay {...baseProps()} />);
    expect(screen.queryByLabelText('Resize time series panel')).toBeNull();
  });

  test('no resize handle once the chart column is collapsed', () => {
    setViewport({ isMobile: false, isTablet: false });
    render(<ResultsFlowReplay {...baseProps()} />);
    fireEvent.click(screen.getByLabelText('Collapse time series panel'));
    expect(screen.queryByLabelText('Resize time series panel')).toBeNull();
  });

  test('the side-by-side collapse button is absent in the stacked fallback (true tablet)', () => {
    setViewport({ isMobile: false, isTablet: true });
    render(<ResultsFlowReplay {...baseProps()} />);
    expect(screen.queryByLabelText('Collapse time series panel')).toBeNull();
  });
});

describe('ResultsFlowReplay — table under the graph', () => {
  test('renders under the graph in the side-by-side column (true desktop)', () => {
    setViewport({ isMobile: false, isTablet: false });
    render(<ResultsFlowReplay {...baseProps()} />);
    expect(screen.getByRole('table')).toBeTruthy();
  });

  test('renders under the graph in the stacked fallback (true tablet)', () => {
    setViewport({ isMobile: false, isTablet: true });
    render(<ResultsFlowReplay {...baseProps()} />);
    expect(screen.getByRole('table')).toBeTruthy();
  });

  test('only shows rows revealed so far (scrubIndex), matching the chart', () => {
    setViewport({ isMobile: false, isTablet: false });
    render(<ResultsFlowReplay {...baseProps({ scrubIndex: 1 })} />); // timeAxis has 3 points
    // Header row + 2 revealed rows (time 0, 1) -- not the 3rd (time 2) yet.
    expect(screen.getAllByRole('row').length).toBe(3);
  });

  test('shows every row once scrubbed to the end', () => {
    setViewport({ isMobile: false, isTablet: false });
    render(<ResultsFlowReplay {...baseProps({ scrubIndex: 2 })} />);
    expect(screen.getAllByRole('row').length).toBe(4); // header + all 3 rows
  });

  test('no table when there is no result yet', () => {
    setViewport({ isMobile: false, isTablet: false });
    render(<ResultsFlowReplay {...baseProps({ displayResult: null, chartData: [] })} />);
    expect(screen.queryByRole('table')).toBeNull();
  });
});

describe('ResultsFlowReplay — chart/table split (side-by-side only)', () => {
  test('defaults to a 50/50 split', () => {
    setViewport({ isMobile: false, isTablet: false });
    const { container } = render(<ResultsFlowReplay {...baseProps()} />);
    const splitArea = screen.getByLabelText('Resize chart/table split').parentElement;
    expect(splitArea.children[1].style.flex).toBe('0 0 50%'); // chart panel
  });

  test('the resize handle grows the chart via ArrowDown and shrinks via ArrowUp', () => {
    setViewport({ isMobile: false, isTablet: false });
    render(<ResultsFlowReplay {...baseProps()} />);
    const handle = screen.getByLabelText('Resize chart/table split');
    const splitArea = handle.parentElement;

    fireEvent.keyDown(handle, { key: 'ArrowDown' });
    expect(splitArea.children[1].style.flex).toBe('0 0 55%');

    fireEvent.keyDown(handle, { key: 'ArrowUp' });
    expect(splitArea.children[1].style.flex).toBe('0 0 50%');
  });

  test('the resize handle clamps to SPLIT_MIN/MAX', () => {
    setViewport({ isMobile: false, isTablet: false });
    render(<ResultsFlowReplay {...baseProps()} />);
    const handle = screen.getByLabelText('Resize chart/table split');
    const splitArea = handle.parentElement;

    for (let i = 0; i < 20; i++) fireEvent.keyDown(handle, { key: 'ArrowUp' });
    expect(splitArea.children[1].style.flex).toBe('0 0 15%');

    for (let i = 0; i < 20; i++) fireEvent.keyDown(handle, { key: 'ArrowDown' });
    expect(splitArea.children[1].style.flex).toBe('0 0 85%');
  });

  test('a resized split persists to localStorage and survives remount', () => {
    setViewport({ isMobile: false, isTablet: false });
    const { unmount } = render(<ResultsFlowReplay {...baseProps()} />);
    fireEvent.keyDown(screen.getByLabelText('Resize chart/table split'), { key: 'ArrowDown' });
    unmount();

    render(<ResultsFlowReplay {...baseProps()} />);
    const splitArea2 = screen.getByLabelText('Resize chart/table split').parentElement;
    expect(splitArea2.children[1].style.flex).toBe('0 0 55%');
  });

  test('no split resize handle in the stacked fallback (true tablet)', () => {
    setViewport({ isMobile: false, isTablet: true });
    render(<ResultsFlowReplay {...baseProps()} />);
    expect(screen.queryByLabelText('Resize chart/table split')).toBeNull();
  });
});

describe('ResultsFlowReplay — zen mode toggle', () => {
  test('button is absent when onZenModeChange is not passed (component used standalone)', () => {
    setViewport({ isMobile: false, isTablet: false });
    render(<ResultsFlowReplay {...baseProps()} />);
    expect(screen.queryByTitle('Zen mode — hide all chrome')).toBeNull();
  });

  test('button renders and calls onZenModeChange(true) when not in zen mode', () => {
    setViewport({ isMobile: false, isTablet: false });
    const onZenModeChange = vi.fn();
    render(<ResultsFlowReplay {...baseProps({ zenMode: false, onZenModeChange })} />);
    const button = screen.getByTitle('Zen mode — hide all chrome');
    fireEvent.click(button);
    expect(onZenModeChange).toHaveBeenCalledWith(true);
  });

  test('glyph and title swap once zenMode is true, and clicking calls onZenModeChange(false)', () => {
    setViewport({ isMobile: false, isTablet: false });
    const onZenModeChange = vi.fn();
    render(<ResultsFlowReplay {...baseProps({ zenMode: true, onZenModeChange })} />);
    const button = screen.getByTitle('Exit zen mode (Esc)');
    expect(button.textContent).toBe('✕');
    fireEvent.click(button);
    expect(onZenModeChange).toHaveBeenCalledWith(false);
  });

  test('button is absent on mobile even when onZenModeChange is passed', () => {
    setViewport({ isMobile: true, isTablet: true });
    const onZenModeChange = vi.fn();
    render(<ResultsFlowReplay {...baseProps({ zenMode: false, onZenModeChange })} />);
    expect(screen.queryByTitle('Zen mode — hide all chrome')).toBeNull();
  });

  test('Escape calls onZenModeChange(false) while zenMode is true', () => {
    setViewport({ isMobile: false, isTablet: false });
    const onZenModeChange = vi.fn();
    render(<ResultsFlowReplay {...baseProps({ zenMode: true, onZenModeChange })} />);
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onZenModeChange).toHaveBeenCalledWith(false);
  });

  test('Escape listener is not attached (no-op) while zenMode is false', () => {
    setViewport({ isMobile: false, isTablet: false });
    const onZenModeChange = vi.fn();
    render(<ResultsFlowReplay {...baseProps({ zenMode: false, onZenModeChange })} />);
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onZenModeChange).not.toHaveBeenCalled();
  });

  test('listener is cleaned up after zenMode toggles back off (rerender)', () => {
    setViewport({ isMobile: false, isTablet: false });
    const onZenModeChange = vi.fn();
    const { rerender } = render(<ResultsFlowReplay {...baseProps({ zenMode: true, onZenModeChange })} />);
    rerender(<ResultsFlowReplay {...baseProps({ zenMode: false, onZenModeChange })} />);
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onZenModeChange).not.toHaveBeenCalled();
  });
});

describe('ResultsFlowReplay — TimeScrubber never shrinks', () => {
  test('TimeScrubber root has flexShrink:0', () => {
    setViewport({ isMobile: false, isTablet: false });
    const { container } = render(<ResultsFlowReplay {...baseProps()} />);
    const outer = container.firstChild;
    const scrubber = outer.children[outer.children.length - 1];
    expect(scrubber.style.flexShrink).toBe('0');
  });
});
