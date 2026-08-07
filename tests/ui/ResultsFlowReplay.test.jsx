import { describe, test, expect, beforeAll, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import ResultsFlowReplay from '../../src/ui/execute/ResultsFlowReplay.jsx';

beforeAll(() => {
  // @xyflow/react (via VisualDesigner) and Recharts' ResponsiveContainer
  // both measure via ResizeObserver, which jsdom doesn't implement — a
  // no-op stub is enough for a render-only smoke test. Note: because of
  // this stub, ResponsiveContainer never receives real dimensions under
  // jsdom and so never mounts its own children — there's no chart DOM
  // (lines, axes, reference line) to assert against here, only the
  // ResultsFlowReplay-owned JSX around it (the ResultsSection header,
  // the normalize-toggle button, presence/absence of the section itself).
  global.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
});
afterEach(cleanup);

function setMobile(isMobile) {
  window.matchMedia = query => ({
    matches: query.includes('max-width') ? isMobile : false,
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
    setMobile(false);
    render(<ResultsFlowReplay {...baseProps({ chartData: [] })} />);
    expect(screen.queryByText('Time series')).toBeNull();
  });

  test('present and open by default at desktop width', () => {
    setMobile(false);
    render(<ResultsFlowReplay {...baseProps()} />);
    const header = screen.getByText('Time series');
    expect(header).toBeTruthy();
    expect(screen.getByText('Normalize scales')).toBeTruthy();
  });

  test('present but collapsed by default at mobile width', () => {
    setMobile(true);
    render(<ResultsFlowReplay {...baseProps()} />);
    expect(screen.getByText('Time series')).toBeTruthy();
    // Collapsed -- ResultsSection only renders children (including the
    // normalize button) while open.
    expect(screen.queryByText('Normalize scales')).toBeNull();
  });

  test('clicking the section header expands it on mobile', () => {
    setMobile(true);
    render(<ResultsFlowReplay {...baseProps()} />);
    fireEvent.click(screen.getByText('Time series'));
    expect(screen.getByText('Normalize scales')).toBeTruthy();
  });

  test('normalize toggle swaps its own label between the two states', () => {
    setMobile(false);
    render(<ResultsFlowReplay {...baseProps()} />);
    const button = screen.getByText('Normalize scales');
    fireEvent.click(button);
    expect(screen.getByText('Show absolute values')).toBeTruthy();
    fireEvent.click(screen.getByText('Show absolute values'));
    expect(screen.getByText('Normalize scales')).toBeTruthy();
  });

  test('"Start at zero" toggle swaps its own label between the two states', () => {
    setMobile(false);
    render(<ResultsFlowReplay {...baseProps()} />);
    const button = screen.getByText('Start at zero');
    fireEvent.click(button);
    expect(screen.getByText('Fit to data')).toBeTruthy();
    fireEvent.click(screen.getByText('Fit to data'));
    expect(screen.getByText('Start at zero')).toBeTruthy();
  });

  test('time-series content is centered with a max width, independent of the diagram', () => {
    setMobile(false);
    render(<ResultsFlowReplay {...baseProps()} />);
    // The button row's parent is the new centering wrapper (maxWidth/margin
    // 'auto') -- the diagram above it deliberately stays full-width, this
    // constraint is scoped to just the time-series content.
    const wrapper = screen.getByText('Normalize scales').closest('div').parentElement;
    expect(wrapper.style.maxWidth).toBe('900px');
    expect(wrapper.style.marginLeft).toBe('auto');
    expect(wrapper.style.marginRight).toBe('auto');
  });

  test('renders without crashing when there is no result yet', () => {
    setMobile(false);
    expect(() => render(<ResultsFlowReplay {...baseProps({ displayResult: null, chartData: [] })} />)).not.toThrow();
  });
});
