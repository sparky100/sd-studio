import { describe, test, expect, vi, beforeAll, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react';
import SimulatorPage from '../../src/ui/published/SimulatorPage.jsx';

const getPublishedSimulator = vi.fn();
vi.mock('../../src/db/publishedSimulators.js', () => ({
  getPublishedSimulator: (...args) => getPublishedSimulator(...args),
}));

// The per-variable chart grid is replaced with a stub that records the
// props it was given, so the tests can look at the chart data the page
// built without depending on how Recharts renders in jsdom.
const { gridProps } = vi.hoisted(() => ({ gridProps: { current: null } }));
vi.mock('../../src/ui/execute/ResultsPerVariableGrid.jsx', () => ({
  default: (props) => { gridProps.current = props; return null; },
}));

// The engine runs in a Web Worker in the app; jsdom has no Worker, so
// the simulation hook is stood in for. The point of these tests is the
// PAGE — what it shows, what it exposes, and what it refuses to show.
const run = vi.fn();
vi.mock('../../src/ui/execute/useSimulation.js', () => ({
  useSimulation: () => ({
    run,
    cancel: vi.fn(),
    status: 'complete',
    result: {
      timeSeries: { s1: [10, 20, 30] },
      timeAxis: [0, 1, 2],
      finalState: { s1: 30 },
      meta: {},
      warnings: [],
    },
    error: null,
  }),
}));

beforeAll(() => {
  global.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
});
afterEach(() => { cleanup(); getPublishedSimulator.mockReset(); run.mockReset(); });

const modelJson = {
  name: 'Energy pathways',
  stocks: [{ id: 's1', name: 'Capacity', units: 'GW', initialEquation: '10' }],
  flows: [],
  auxiliaries: [],
  constants: [{ id: 'c1', name: 'Build rate', units: 'GW/yr', value: 2 }],
  goals: [{ id: 'g1', label: 'Capacity above 40', variableId: 's1', metric: 'stock final', operator: '>', target: 40 }],
  experimentDefaults: { stopTime: 10, dt: 0.25, integrationMethod: 'rk4' },
};

function payload(overrides = {}) {
  return {
    modelId: 'm1',
    title: 'Pathways simulator',
    description: 'Try the build rate.',
    exposedParams: ['c1'],
    exposedOutputs: ['s1'],
    model: { id: 'm1', name: 'Energy pathways', description: 'A model', model_json: modelJson },
    ...overrides,
  };
}

describe('SimulatorPage', () => {
  test('shows the published title and description, not the raw model name', async () => {
    getPublishedSimulator.mockResolvedValue({ data: payload(), error: null });
    render(<SimulatorPage modelId="m1" />);
    expect(await screen.findByText('Pathways simulator')).toBeTruthy();
    expect(screen.getByText('Try the build rate.')).toBeTruthy();
  });

  test('falls back to the model name and description when the owner set none', async () => {
    getPublishedSimulator.mockResolvedValue({ data: payload({ title: null, description: null }), error: null });
    render(<SimulatorPage modelId="m1" />);
    expect(await screen.findByText('Energy pathways')).toBeTruthy();
    expect(screen.getByText('A model')).toBeTruthy();
  });

  test('shows the goals and whether they were met', async () => {
    getPublishedSimulator.mockResolvedValue({ data: payload(), error: null });
    render(<SimulatorPage modelId="m1" />);
    expect(await screen.findByText('Goals')).toBeTruthy();
    expect(screen.getByText('Capacity above 40')).toBeTruthy();
  });

  test('runs the model it was given', async () => {
    getPublishedSimulator.mockResolvedValue({ data: payload(), error: null });
    render(<SimulatorPage modelId="m1" />);
    await waitFor(() => expect(run).toHaveBeenCalled());
    const [model, config] = run.mock.calls[0];
    expect(model.stocks[0].name).toBe('Capacity');
    expect(config.integrationMethod).toBe('rk4');
  });

  test('offers a way into the app, where a visitor can take a copy', async () => {
    getPublishedSimulator.mockResolvedValue({ data: payload(), error: null });
    render(<SimulatorPage modelId="m1" />);
    const link = await screen.findByText('Open in Loop');
    expect(link.getAttribute('href')).toBe('/project/m1');
  });

  // A simulator that has been switched off, or never existed, must be
  // indistinguishable from the outside — otherwise the page becomes a
  // way to test whether a model id exists.
  test('says the simulator is not available when there is none', async () => {
    getPublishedSimulator.mockResolvedValue({ data: null, error: null });
    render(<SimulatorPage modelId="m1" />);
    expect(await screen.findByText('This simulator is not available')).toBeTruthy();
    expect(screen.getByText(/switched the simulator off/)).toBeTruthy();
  });

  test('reports a load failure without pretending the model is fine', async () => {
    getPublishedSimulator.mockResolvedValue({ data: null, error: { message: 'boom' } });
    render(<SimulatorPage modelId="m1" />);
    expect(await screen.findByText('This simulator is not available')).toBeTruthy();
  });
});

// The x-axis of a dated model must show dates. buildChartData adds a
// `date` column (epoch-ms) when the model has a start date and a
// calendar time unit; filtering the chart data down to the exposed
// series must not throw that column away, or every dated model's axis
// silently reverts to raw simulation time.
describe('SimulatorPage — the date axis', () => {
  const datedModel = {
    ...modelJson,
    experimentDefaults: {
      stopTime: 10, dt: 0.25, integrationMethod: 'rk4',
      startDate: '2026-01-01', timeUnit: 'days',
    },
  };

  test('the chart data keeps its date column', async () => {
    getPublishedSimulator.mockResolvedValue({
      data: payload({ model: { id: 'm1', name: 'Energy pathways', description: 'A model', model_json: datedModel } }),
      error: null,
    });
    render(<SimulatorPage modelId="m1" />);
    await waitFor(() => expect(gridProps.current).toBeTruthy());
    expect(gridProps.current.chartData[0].date).toBeTruthy();
    expect(typeof gridProps.current.chartData[0].date).toBe('number');
  });

  test('a model with no start date has no date column', async () => {
    getPublishedSimulator.mockResolvedValue({ data: payload(), error: null });
    render(<SimulatorPage modelId="m1" />);
    await waitFor(() => expect(gridProps.current).toBeTruthy());
    expect(gridProps.current.chartData[0].date).toBeUndefined();
  });
});

// The sliders' default instruction line mentions the Run tab's "Save this
// preview" button. The simulator has no such button — a visitor's run is
// not a saved run — so it says what actually happens instead.
describe('SimulatorPage — the sliders', () => {
  test('does not promise a “Save this preview” button that does not exist', async () => {
    getPublishedSimulator.mockResolvedValue({ data: payload(), error: null });
    render(<SimulatorPage modelId="m1" />);
    expect(await screen.findByText('Try it')).toBeTruthy();
    expect(screen.queryByText(/Save this preview/)).toBeNull();
    expect(screen.getByText(/Move a slider/)).toBeTruthy();
  });
});

// The published cases — the owner's saved scenarios, as named cases a
// visitor can select.
describe('SimulatorPage — published cases', () => {
  const cases = [
    { id: 'sc1', name: 'High demand', description: 'Demand grows 20%.', overrides: { c1: 4 } },
  ];

  test('lists the cases a visitor can choose', async () => {
    getPublishedSimulator.mockResolvedValue({ data: payload({ exposedScenarios: cases }), error: null });
    render(<SimulatorPage modelId="m1" />);
    expect(await screen.findByText('High demand')).toBeTruthy();
    expect(screen.getByText('Demand grows 20%.')).toBeTruthy();
    expect(screen.getByText('Baseline')).toBeTruthy();
  });

  test('no cases, no cases panel', async () => {
    getPublishedSimulator.mockResolvedValue({ data: payload(), error: null });
    render(<SimulatorPage modelId="m1" />);
    await screen.findByText('Goals');
    expect(screen.queryByText('Cases')).toBeNull();
  });

  test('selecting a case re-runs the model with that case’s values', async () => {
    getPublishedSimulator.mockResolvedValue({ data: payload({ exposedScenarios: cases }), error: null });
    render(<SimulatorPage modelId="m1" />);
    await screen.findByText('High demand');
    run.mockClear();
    fireEvent.click(screen.getByText('High demand'));
    await waitFor(() => expect(run).toHaveBeenCalled());
    const [model] = run.mock.calls[0];
    // The case's override is applied to the model that is run.
    expect(model.constants[0].value).toBe(4);
  });

  test('the case says what it changes, by name', async () => {
    getPublishedSimulator.mockResolvedValue({ data: payload({ exposedScenarios: cases }), error: null });
    render(<SimulatorPage modelId="m1" />);
    await screen.findByText('High demand');
    fireEvent.click(screen.getByText('High demand'));
    expect(await screen.findByText(/This case sets: Build rate = 4/)).toBeTruthy();
  });

  test('going back to the baseline runs the model as published', async () => {
    getPublishedSimulator.mockResolvedValue({ data: payload({ exposedScenarios: cases }), error: null });
    render(<SimulatorPage modelId="m1" />);
    await screen.findByText('High demand');
    fireEvent.click(screen.getByText('High demand'));
    await waitFor(() => expect(run).toHaveBeenCalled());
    run.mockClear();
    fireEvent.click(screen.getByText('Baseline'));
    await waitFor(() => expect(run).toHaveBeenCalled());
    const [model] = run.mock.calls[0];
    expect(model.constants[0].value).toBe(2);
  });
});

// A model with blocking validation errors cannot run. The engine throws,
// and the visitor would be shown "Model has validation errors. Call
// validate() first." plus a list of developer-speak. Nobody opening a
// client link should see that.
describe('SimulatorPage — a model that cannot run', () => {
  const brokenModel = {
    ...modelJson,
    flows: [{ id: 'f1', name: 'Build', units: 'GW/yr', equation: 'Nonexistent' }],
  };

  test('says plainly that the model cannot run, not the engine error', async () => {
    getPublishedSimulator.mockResolvedValue({
      data: payload({ model: { id: 'm1', name: 'Energy pathways', description: 'A model', model_json: brokenModel } }),
      error: null,
    });
    render(<SimulatorPage modelId="m1" />);
    expect(await screen.findByText('This model cannot run yet')).toBeTruthy();
    expect(screen.queryByText(/validation errors/i)).toBeNull();
    expect(screen.queryByText(/could not be run/i)).toBeNull();
  });

  test('does not try to run a model that cannot run', async () => {
    getPublishedSimulator.mockResolvedValue({
      data: payload({ model: { id: 'm1', name: 'Energy pathways', description: 'A model', model_json: brokenModel } }),
      error: null,
    });
    render(<SimulatorPage modelId="m1" />);
    await screen.findByText('This model cannot run yet');
    expect(run).not.toHaveBeenCalled();
  });

  test('offers no sliders for a model that cannot run', async () => {
    getPublishedSimulator.mockResolvedValue({
      data: payload({ model: { id: 'm1', name: 'Energy pathways', description: 'A model', model_json: brokenModel } }),
      error: null,
    });
    render(<SimulatorPage modelId="m1" />);
    await screen.findByText('This model cannot run yet');
    expect(screen.queryByText('Try it')).toBeNull();
  });

  test('still offers the way into the app', async () => {
    getPublishedSimulator.mockResolvedValue({
      data: payload({ model: { id: 'm1', name: 'Energy pathways', description: 'A model', model_json: brokenModel } }),
      error: null,
    });
    render(<SimulatorPage modelId="m1" />);
    const link = await screen.findByText('Open in Loop');
    expect(link.getAttribute('href')).toBe('/project/m1');
  });
});
