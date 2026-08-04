import { describe, test, expect, vi, beforeAll, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import ResultsSummaryPanel from '../../src/ui/execute/ResultsSummaryPanel.jsx';

beforeAll(() => {
  global.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
});
afterEach(() => { cleanup(); });

const modelSnapshot = {
  stocks: [{ id: 's1', name: 'reservoir', units: 'units', initialEquation: '100' }],
  flows: [{ id: 'f1', name: 'outflow', units: 'u/t', equation: 'reservoir * 0.1', sourceStockId: 's1', destStockId: null }],
  auxiliaries: [{ id: 'a1', name: 'rate', units: '', equation: '0.1' }],
  constants: [], tableFunctions: [], causalLinks: [],
  graph: { nodes: {}, edges: [] },
  experimentDefaults: { outputVariables: ['s1'], stopTime: 2, dt: 0.25, integrationMethod: 'rk4' },
  goals: [{ id: 'g1', label: 'Goal one', metric: 'stock final value', variableId: 's1', operator: '<', target: 100 }],
};

const run = {
  id: 'run1',
  run_label: 'Test run',
  run_at: new Date().toISOString(),
  engine_version: '0.1.0',
  base_seed: 42,
  experiment_config: { integrationMethod: 'rk4', dt: 0.25, stopTime: 2 },
  model_snapshot: modelSnapshot,
  results: {
    timeAxis: [0, 1, 2],
    timeSeries: { s1: [100, 95, 90], f1: [5, 5, 5], a1: [0.1, 0.1, 0.1] },
    meta: {},
  },
};

describe('ResultsSummaryPanel', () => {
  test('renders run metadata', () => {
    render(<ResultsSummaryPanel model={modelSnapshot} run={run} />);
    expect(screen.getByText('Test run')).toBeTruthy();
    expect(screen.getByText('RK4')).toBeTruthy();
    expect(screen.getByText('0.25')).toBeTruthy();
  });

  test('renders metric cards with peak, avg and last values', () => {
    render(<ResultsSummaryPanel model={modelSnapshot} run={run} />);
    expect(screen.getByText('reservoir (units)')).toBeTruthy();
    expect(screen.getAllByText('100')[0]).toBeTruthy(); // peak
    expect(screen.getByText('95')).toBeTruthy(); // avg (285/3)
    expect(screen.getByText('90')).toBeTruthy(); // last
  });

  test('renders goals section', () => {
    render(<ResultsSummaryPanel model={modelSnapshot} run={run} />);
    expect(screen.getByText('Goals')).toBeTruthy();
    expect(screen.getByText('Goal one')).toBeTruthy();
  });

  test('switches between Overlay and Table views', () => {
    render(<ResultsSummaryPanel model={modelSnapshot} run={run} />);
    fireEvent.click(screen.getByText('Table'));
    expect(screen.getByRole('table')).toBeTruthy();
    fireEvent.click(screen.getByText('Overlay'));
    expect(screen.getByText(/Series/)).toBeTruthy();
  });
});
