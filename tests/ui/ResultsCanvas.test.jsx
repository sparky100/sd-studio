import { describe, test, expect, beforeAll, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import ResultsCanvas from '../../src/ui/execute/ResultsCanvas.jsx';

// Shared "run/results canvas" — Metrics, Parameters, and the Per variable/
// Overlay/Data view switcher, extracted out of ExecutePanel.jsx and
// ResultsSummaryPanel.jsx (which had each grown their own near-identical
// copy) so every results-producing surface, ScenarioPanel.jsx included,
// renders the exact same canvas ("the run or results canvas we see is what
// we need" — user request).

beforeAll(() => {
  global.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
});
afterEach(cleanup);

function model(overrides = {}) {
  return {
    name: 'Test model',
    stocks: [{ id: 's1', name: 'reservoir', units: 'units', initialEquation: '100' }],
    flows: [{ id: 'f1', name: 'outflow', units: 'u/t', equation: 'reservoir * 0.1', sourceStockId: 's1', destStockId: null }],
    auxiliaries: [],
    constants: [{ id: 'c1', name: 'Decay Rate', value: 0.1 }],
    tableFunctions: [], causalLinks: [],
    experimentDefaults: { outputVariables: ['s1'] },
    ...overrides,
  };
}

function result() {
  return {
    timeAxis: [0, 1, 2],
    timeSeries: { s1: [100, 95, 90], f1: [5, 5, 5], c1: [0.1, 0.1, 0.1] },
    meta: {},
  };
}

describe('ResultsCanvas', () => {
  test('renders Metrics, Parameters, and the Results section (Per variable is the default view)', () => {
    render(<ResultsCanvas model={model()} result={result()} view="Per variable" hiddenKeys={new Set()} />);
    expect(screen.getByText('Metrics')).toBeTruthy();
    expect(screen.getByText('Parameters')).toBeTruthy();
    expect(screen.getByText('Results')).toBeTruthy();
    // Metrics/Parameters start collapsed (only Results/charts defaults
    // open) — expand Parameters to reach the model's own constant.
    fireEvent.click(screen.getByText('Parameters'));
    expect(screen.getByText('Decay Rate')).toBeTruthy();
  });

  test('Overlay and Data (Table) views render via the `view` prop', () => {
    const { rerender } = render(<ResultsCanvas model={model()} result={result()} view="Overlay" hiddenKeys={new Set()} />);
    expect(screen.getByText('Start at zero')).toBeTruthy(); // ResultsOverlayChart-only toggle

    rerender(<ResultsCanvas model={model()} result={result()} view="Table" hiddenKeys={new Set()} />);
    expect(screen.getByRole('table')).toBeTruthy();
  });

  test('zenMode hides Metrics and Parameters, but the Results section stays reachable', () => {
    const { rerender } = render(<ResultsCanvas model={model()} result={result()} view="Per variable" hiddenKeys={new Set()} zenMode={false} />);
    expect(screen.getByText('Metrics')).toBeTruthy();
    expect(screen.getByText('Parameters')).toBeTruthy();

    rerender(<ResultsCanvas model={model()} result={result()} view="Per variable" hiddenKeys={new Set()} zenMode />);
    expect(screen.queryByText('Parameters')).toBeNull();
    expect(screen.getByText('Results')).toBeTruthy();
  });

  // Flow/Diagram is deliberately NOT part of this component — both original
  // callers render it themselves, right where this "Results" section would
  // otherwise sit, while Metrics/Parameters (view-independent) still show.
  test('view="Flow" renders Metrics/Parameters but skips the Results section entirely (caller renders Flow itself)', () => {
    render(<ResultsCanvas model={model()} result={result()} view="Flow" hiddenKeys={new Set()} />);
    expect(screen.getByText('Metrics')).toBeTruthy();
    expect(screen.getByText('Parameters')).toBeTruthy();
    expect(screen.queryByText('Results')).toBeNull();
  });

  test('a run with no data shows a placeholder instead of empty charts', () => {
    render(<ResultsCanvas model={model()} result={{ timeAxis: [], timeSeries: {} }} view="Per variable" hiddenKeys={new Set()} />);
    expect(screen.getByText('No output variables declared.')).toBeTruthy();
  });
});

// User report: "if sub models have been used then metrics, parameters,
// graphs should be grouped by sub-model". No regression for a model that
// doesn't use sub-models is the main safety net (grouping must be purely
// additive) — portable from ResultsSummaryPanel.test.jsx's equivalent case.
describe('ResultsCanvas — sub-model grouping', () => {
  test('a model with no sub-models renders with no group headers at all', () => {
    render(<ResultsCanvas model={model()} result={result()} view="Per variable" hiddenKeys={new Set()} />);
    expect(screen.queryByText('Ungrouped')).toBeNull();
  });

  test('a model that uses sub-models groups Metrics and Parameters by sub-model, plus an Ungrouped bucket', () => {
    const grouped = model({
      subModels: [{ id: 'sm1', name: 'Reservoir System' }],
      stocks: [{ id: 's1', name: 'reservoir', units: 'units', initialEquation: '100', subModelId: 'sm1' }],
      constants: [{ id: 'c1', name: 'Decay Rate', value: 0.1, subModelId: 'sm1' }],
      // f1 stays ungrouped — proves the Ungrouped bucket shows up too.
    });
    render(<ResultsCanvas model={grouped} result={result()} view="Per variable" hiddenKeys={new Set()} />);
    // Both sections start collapsed — expand them to reach their group headings.
    fireEvent.click(screen.getByText('Metrics'));
    fireEvent.click(screen.getByText('Parameters'));
    const groupHeadings = screen.getAllByText('Reservoir System');
    // Metrics AND Parameters each get their own "Reservoir System" heading.
    expect(groupHeadings.length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByText('Ungrouped').length).toBeGreaterThanOrEqual(1);
  });
});

// The modeller's own output sections take precedence over sub-model grouping
// once they have arranged outputs — and only then, so an untouched model keeps
// the headings it always had.
describe('ResultsCanvas — output sections', () => {
  function sectioned() {
    return model({
      subModels: [{ id: 'sm1', name: 'Reservoir System' }],
      stocks: [{ id: 's1', name: 'reservoir', units: 'units', initialEquation: '100', subModelId: 'sm1' }],
      experimentDefaults: { outputVariables: ['s1', 'f1'] },
      outputGroups: [
        { id: 'g1', name: 'Water', variableIds: ['s1'] },
        { id: 'g2', name: 'Flows', variableIds: ['f1'] },
      ],
    });
  }

  test('authored sections replace the sub-model headings', () => {
    render(<ResultsCanvas model={sectioned()} result={result()} view="Per variable" hiddenKeys={new Set()} />);
    expect(screen.getAllByText('Water').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Flows').length).toBeGreaterThan(0);
    expect(screen.queryByText('Reservoir System')).toBeNull();
  });

  test('a model with no authored sections still groups by sub-model (unchanged)', () => {
    render(<ResultsCanvas model={model({
      subModels: [{ id: 'sm1', name: 'Reservoir System' }],
      stocks: [{ id: 's1', name: 'reservoir', units: 'units', initialEquation: '100', subModelId: 'sm1' }],
    })} result={result()} view="Per variable" hiddenKeys={new Set()} />);
    expect(screen.getAllByText('Reservoir System').length).toBeGreaterThan(0);
  });
});

// Comparisons (saved-run or scenario-run overlays) — shared shape every
// caller (ExecutePanel/ResultsSummaryPanel/ScenarioPanel) already builds:
// [{ id, label, series, chartData }].
describe('ResultsCanvas — comparisons', () => {
  test('an extra comparison run appears as its own line in Per variable tiles', () => {
    const seriesList = [{ key: 's1', id: 's1', element: null, label: 'reservoir', unit: 'units' }];
    const comparisons = [{
      id: 'cmp1', label: 'Scenario A', series: seriesList,
      chartData: [{ time: 0, s1: 80 }, { time: 1, s1: 82 }, { time: 2, s1: 84 }],
    }];
    render(<ResultsCanvas model={model()} result={result()} view="Per variable" comparisons={comparisons} hiddenKeys={new Set()} />);
    // ResultsPerVariableGrid tags each comparison run's line with "R1" and
    // names it in its own per-tile mini-legend.
    expect(screen.getAllByText('Scenario A').length).toBeGreaterThan(0);
  });
});
