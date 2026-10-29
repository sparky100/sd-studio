import { describe, test, expect, vi, beforeAll, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react';
import SimulatorPage, { caseOverridesByRow } from '../../src/ui/published/SimulatorPage.jsx';

const getPublishedSimulator = vi.fn();
vi.mock('../../src/db/publishedSimulators.js', () => ({
  getPublishedSimulator: (...args) => getPublishedSimulator(...args),
  simulatorUrl: id => `https://loop.test/s/${id}`,
}));

// The per-variable chart grid is replaced with a stub that records the
// props it was given, so the tests can look at the chart data the page
// built without depending on how Recharts renders in jsdom.
const { gridProps } = vi.hoisted(() => ({ gridProps: { current: null } }));
vi.mock('../../src/ui/execute/ResultsPerVariableGrid.jsx', () => ({
  default: (props) => { gridProps.current = props; return null; },
  ResultsGridToolbar: () => null,
}));

// The engine runs in a Web Worker in the app; jsdom has no Worker, so
// the simulation hook is stood in for. The point of these tests is the
// PAGE — what it shows, what it exposes, and what it refuses to show.
const run = vi.fn();
const batchRun = vi.fn();
vi.mock('../../src/ui/execute/useSimulation.js', () => ({
  useSimulation: () => ({
    run,
    cancel: vi.fn(),
    status: 'complete',
    result: {
      // s2 is charted only by the sub-model tests (other models have no s2).
      timeSeries: { s1: [10, 20, 30], s2: [5, 6, 7] },
      timeAxis: [0, 1, 2],
      finalState: { s1: 30 },
      meta: {},
      warnings: [],
    },
    error: null,
  }),
}));

// The batch simulation (the case comparison) is stood in for the same
// reason — it spawns a Worker too. Its results are the baseline and one
// entry per case.
vi.mock('../../src/ui/execute/useBatchSimulation.js', () => ({
  useBatchSimulation: () => ({
    run: batchRun,
    cancel: vi.fn(),
    status: 'complete',
    results: [
      { label: 'Baseline', result: { timeSeries: { s1: [10, 20, 30] }, timeAxis: [0, 1, 2], finalState: { s1: 30 }, meta: {}, warnings: [] } },
      { label: 'High demand', result: { timeSeries: { s1: [12, 24, 45] }, timeAxis: [0, 1, 2], finalState: { s1: 45 }, meta: {}, warnings: [] } },
    ],
    progress: { done: 2, total: 2, label: null },
    error: null,
  }),
}));

beforeAll(() => {
  global.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
});
// useMediaQuery reads window.matchMedia; jsdom has none by default, so the
// component sees desktop. This lets a test force the phone layout.
const originalMatchMedia = window.matchMedia;
function setMobile(isMobile) {
  window.matchMedia = query => ({
    matches: isMobile && query.includes('640px'),
    media: query,
    addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {},
  });
}
afterEach(() => {
  cleanup();
  // The page writes its view into the address bar; each test starts clean.
  window.history.replaceState(null, '', '/');
  getPublishedSimulator.mockReset();
  run.mockReset();
  batchRun.mockReset();
  window.matchMedia = originalMatchMedia;
});

const modelJson = {
  name: 'Energy pathways',
  stocks: [{ id: 's1', name: 'Capacity', units: 'GW', initialEquation: '10' }],
  flows: [],
  auxiliaries: [],
  constants: [{ id: 'c1', name: 'Build rate', units: 'GW/yr', value: 2 }],
  goals: [
    { id: 'g1', label: 'Capacity above 40', variableId: 's1', metric: 'stock final value', operator: '>', target: 40 },
    { id: 'g2', label: 'Capacity above 20', variableId: 's1', metric: 'stock final value', operator: '>', target: 20 },
  ],
  experimentDefaults: { stopTime: 10, dt: 0.25, integrationMethod: 'rk4' },
};

function payload(overrides = {}) {
  return {
    modelId: 'm1',
    title: 'Pathways simulator',
    description: 'Try the build rate.',
    exposedParams: ['c1'],
    exposedOutputs: ['s1'],
    model: { id: 'm1', name: 'Energy pathways', description: 'A model', is_public: true, model_json: modelJson },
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

  // evaluateGoals returns `pass`, and `evaluated` — `evaluated: false`
  // means the goal could not be checked at all, which is not the same as
  // having failed. Getting this wrong showed every goal as missed.
  test('a met goal and a missed goal are shown as such', async () => {
    getPublishedSimulator.mockResolvedValue({ data: payload(), error: null });
    render(<SimulatorPage modelId="m1" />);
    const met = await screen.findByText('Capacity above 20');
    expect(met.closest('div').textContent).toContain('✓');
    const missed = screen.getByText('Capacity above 40');
    expect(missed.closest('div').textContent).toContain('✗');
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
    expect(await screen.findByText(/^Parameters \(/)).toBeTruthy();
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

  // The comparison is the default view when there are cases, so the
  // interactive view has to be selected before a case can be chosen.
  async function openTryIt() {
    fireEvent.click(await screen.findByText('Try it'));
  }

  test('the cases are listed, with their descriptions', async () => {
    getPublishedSimulator.mockResolvedValue({ data: payload({ exposedScenarios: cases }), error: null });
    render(<SimulatorPage modelId="m1" />);
    // The name appears twice — once in the case card, once in the
    // comparison's key — so it is a count, not a single match.
    expect((await screen.findAllByText('High demand')).length).toBeGreaterThan(0);
    expect(screen.getByText('Demand grows 20%.')).toBeTruthy();
  });

  test('the comparison is the default view, and the interactive one is a click away', async () => {
    getPublishedSimulator.mockResolvedValue({ data: payload({ exposedScenarios: cases }), error: null });
    render(<SimulatorPage modelId="m1" />);
    const compare = await screen.findByText('Compare the cases');
    expect(compare.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByText('Try it').getAttribute('aria-pressed')).toBe('false');
  });

  test('no cases, no comparison and no cases panel', async () => {
    getPublishedSimulator.mockResolvedValue({ data: payload(), error: null });
    render(<SimulatorPage modelId="m1" />);
    await screen.findByText('Goals');
    expect(screen.queryByText('Cases')).toBeNull();
    expect(screen.queryByText('Compare the cases')).toBeNull();
  });

  test('selecting a case re-runs the model with that case’s values', async () => {
    getPublishedSimulator.mockResolvedValue({ data: payload({ exposedScenarios: cases }), error: null });
    render(<SimulatorPage modelId="m1" />);
    await openTryIt();
    run.mockClear();
    fireEvent.click(screen.getAllByText('High demand')[0]);
    await waitFor(() => expect(run).toHaveBeenCalled());
    const [model] = run.mock.calls[0];
    // The case's override is applied to the model that is run.
    expect(model.constants[0].value).toBe(4);
  });

  test('the case says what it changes, by name', async () => {
    getPublishedSimulator.mockResolvedValue({ data: payload({ exposedScenarios: cases }), error: null });
    render(<SimulatorPage modelId="m1" />);
    await openTryIt();
    fireEvent.click(screen.getAllByText('High demand')[0]);
    expect(await screen.findByText(/This case sets: Build rate = 4/)).toBeTruthy();
  });

  test('going back to the baseline runs the model as published', async () => {
    getPublishedSimulator.mockResolvedValue({ data: payload({ exposedScenarios: cases }), error: null });
    render(<SimulatorPage modelId="m1" />);
    await openTryIt();
    fireEvent.click(screen.getAllByText('High demand')[0]);
    await waitFor(() => expect(run).toHaveBeenCalled());
    run.mockClear();
    fireEvent.click(screen.getByText('Baseline'));
    await waitFor(() => expect(run).toHaveBeenCalled());
    const [model] = run.mock.calls[0];
    expect(model.constants[0].value).toBe(2);
  });
});

// The comparison — the cases side by side, each with its goal status,
// against the baseline.
describe('SimulatorPage — the case comparison', () => {
  const cases = [
    { id: 'sc1', name: 'High demand', description: 'Demand grows 20%.', overrides: { c1: 4 } },
  ];

  test('runs the baseline and every case in one batch', async () => {
    getPublishedSimulator.mockResolvedValue({ data: payload({ exposedScenarios: cases }), error: null });
    render(<SimulatorPage modelId="m1" />);
    await waitFor(() => expect(batchRun).toHaveBeenCalled());
    const [runs] = batchRun.mock.calls[0];
    expect(runs.map(r => r.label)).toEqual(['Baseline', 'High demand']);
    // Every variant shares one config, so the cases differ only by their
    // overrides — a comparison where the seed differs is not a
    // comparison.
    expect(runs[0].config).toBe(runs[1].config);
    expect(runs[1].modelJson.constants[0].value).toBe(4);
  });

  test('charts the baseline with one line per case', async () => {
    getPublishedSimulator.mockResolvedValue({ data: payload({ exposedScenarios: cases }), error: null });
    render(<SimulatorPage modelId="m1" />);
    await waitFor(() => expect(gridProps.current).toBeTruthy());
    expect(gridProps.current.comparisonRuns.map(r => r.label)).toEqual(['High demand']);
    // The comparison's own column has to survive the filter down to the
    // exposed outputs, or the case's line is not there to draw.
    expect(Object.keys(gridProps.current.chartData[0])).toContain('cmp_sc1_s1');
  });

  test('shows a goals table: every goal, every case, met or missed', async () => {
    getPublishedSimulator.mockResolvedValue({ data: payload({ exposedScenarios: cases }), error: null });
    render(<SimulatorPage modelId="m1" />);
    expect(await screen.findByText('How each case meets its goals')).toBeTruthy();
    // The header row names each variant.
    expect(screen.getAllByText('Baseline').length).toBeGreaterThan(0);
    expect(screen.getAllByText('High demand').length).toBeGreaterThan(0);
    // The baseline's final value is 30, so "above 40" is missed and
    // "above 20" is met.
    const missed = screen.getByText('Capacity above 40').closest('tr');
    expect(missed.textContent).toContain('✗');
    const met = screen.getByText('Capacity above 20').closest('tr');
    expect(met.textContent).toContain('✓');
  });
});

// The published page has to work on a phone. Two things were wrong: the
// parameters panel sat beside the charts in a fixed 240px column, which
// left the charts about 80px wide on a 375px screen; and the sliders
// were offered in the comparison view, where moving them changes nothing
// on screen.
describe('SimulatorPage — on a phone', () => {
  const cases = [
    { id: 'sc1', name: 'High demand', description: 'Demand grows 20%.', overrides: { c1: 4 } },
  ];

  test('the parameters panel is stacked, not squeezed beside the results', async () => {
    setMobile(true);
    getPublishedSimulator.mockResolvedValue({ data: payload({ exposedScenarios: cases }), error: null });
    const { container } = render(<SimulatorPage modelId="m1" />);
    await screen.findByText('Compare the cases');
    const grid = container.querySelector('main')?.parentElement;
    // One column on a phone: the parameters sit above the results, full
    // width, rather than in a 240px column beside them.
    expect(grid.style.gridTemplateColumns).toBe('1fr');
  });

  test('the sliders are not offered in the comparison view', async () => {
    getPublishedSimulator.mockResolvedValue({ data: payload({ exposedScenarios: cases }), error: null });
    render(<SimulatorPage modelId="m1" />);
    await screen.findByText('Compare the cases');
    // The comparison runs every case with its own overrides, so a slider
    // moved there changes nothing on screen.
    expect(screen.queryByText(/^Parameters \(/)).toBeNull();
  });

  test('the sliders are there in the interactive view', async () => {
    getPublishedSimulator.mockResolvedValue({ data: payload({ exposedScenarios: cases }), error: null });
    render(<SimulatorPage modelId="m1" />);
    fireEvent.click(await screen.findByText('Try it'));
    expect(await screen.findByText(/^Parameters \(/)).toBeTruthy();
  });

  // This model's parameter panel is 34 sliders tall — nearly five screens.
  // On a phone the panel starts collapsed, and it is capped at 45vh with
  // its own scroll when opened, so the charts are never more than half a
  // screen away.
  test('on a phone the parameters start collapsed, and the order is case → parameters → results', async () => {
    setMobile(true);
    getPublishedSimulator.mockResolvedValue({ data: payload({ exposedScenarios: cases }), error: null });
    const { container } = render(<SimulatorPage modelId="m1" />);
    fireEvent.click(await screen.findByText('Try it'));
    const heading = await screen.findByText(/^Parameters \(/);
    const aside = heading.closest('aside');
    // Collapsed: no sliders, and a way to open them.
    expect(aside.querySelectorAll('input[type=range]').length).toBe(0);
    expect(aside.textContent).toContain('Show');
    // The order: the case block is first and full width, the parameters
    // next, the results last.
    const grid = aside.parentElement;
    const blocks = [...grid.children];
    expect(blocks[0].textContent).toContain('The case');
    expect(blocks[1]).toBe(aside);
    expect(blocks[2].tagName).toBe('MAIN');
    expect(blocks[0].style.gridColumn).toBe('1 / -1');
    expect(aside.style.gridRow).toBe('2');
    expect(blocks[2].style.gridRow).toBe('3');
    // And they open on request.
    fireEvent.click(screen.getByText('Show'));
    expect(aside.querySelectorAll('input[type=range]').length).toBe(1);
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


// Review fixes (October 2026).
describe('SimulatorPage — review fixes', () => {
  const cases = [
    { id: 'sc1', name: 'High demand', description: 'Demand grows 20%.', overrides: { c1: 4 } },
  ];
  const slider = () => document.querySelector('aside input[type=range]');

  // A null reset key meant "no reset", so the Baseline left the case's
  // values in the sliders — and the next slider move ran them, under the
  // label "The model as published".
  test('picking the Baseline after a case puts the sliders back', async () => {
    getPublishedSimulator.mockResolvedValue({ data: payload({ exposedScenarios: cases }), error: null });
    render(<SimulatorPage modelId="m1" />);
    fireEvent.click(await screen.findByText('Try it'));
    fireEvent.click(screen.getAllByText('High demand')[0]);
    // The slider's range is ±50% of 2, so the case's 4 shows at its top.
    await waitFor(() => expect(Number(slider().value)).toBe(3));
    fireEvent.click(screen.getByText('Baseline'));
    await waitFor(() => expect(Number(slider().value)).toBe(2));
  });

  // The comparison is the default view when there are cases, and it ran
  // a broken model anyway — showing the engine's own error.
  test('the comparison does not run a model that cannot run', async () => {
    const brokenModel = { ...modelJson, flows: [{ id: 'f1', name: 'Build', units: 'GW/yr', equation: 'Nonexistent' }] };
    getPublishedSimulator.mockResolvedValue({
      data: payload({ exposedScenarios: cases, model: { id: 'm1', name: 'Energy pathways', model_json: brokenModel } }),
      error: null,
    });
    render(<SimulatorPage modelId="m1" />);
    expect(await screen.findByText('This model cannot run yet')).toBeTruthy();
    expect(screen.getByText('Compare the cases').getAttribute('aria-pressed')).toBe('true');
    expect(batchRun).not.toHaveBeenCalled();
  });

  // Publishing does not make the model public; a private one would open
  // in the app to "Failed to load model".
  test('offers no way into the app for a private model', async () => {
    getPublishedSimulator.mockResolvedValue({
      data: payload({ model: { id: 'm1', name: 'Energy pathways', is_public: false, model_json: modelJson } }),
      error: null,
    });
    render(<SimulatorPage modelId="m1" />);
    await screen.findByText('Goals');
    expect(screen.queryByText('Open in Loop')).toBeNull();
  });

  test('on a phone the goals are cards, not the table as well', async () => {
    setMobile(true);
    getPublishedSimulator.mockResolvedValue({ data: payload({ exposedScenarios: cases }), error: null });
    const { container } = render(<SimulatorPage modelId="m1" />);
    expect(await screen.findByText('Capacity above 40')).toBeTruthy();
    expect(container.querySelector('table')).toBeNull();
    expect(screen.getAllByText('How each case meets its goals')).toHaveLength(1);
  });

  // Seeding the sliders (on mount, or by a case) is not a visitor's
  // change, and used to start a second run of the same model.
  test('opening the model runs it once, not twice', async () => {
    getPublishedSimulator.mockResolvedValue({ data: payload(), error: null });
    render(<SimulatorPage modelId="m1" />);
    await waitFor(() => expect(run).toHaveBeenCalled());
    await new Promise(r => setTimeout(r, 400));
    expect(run).toHaveBeenCalledTimes(1);
  });

  test('selecting a case runs it once, not twice', async () => {
    getPublishedSimulator.mockResolvedValue({ data: payload({ exposedScenarios: cases }), error: null });
    render(<SimulatorPage modelId="m1" />);
    fireEvent.click(await screen.findByText('Try it'));
    run.mockClear();
    fireEvent.click(screen.getAllByText('High demand')[0]);
    await new Promise(r => setTimeout(r, 400));
    expect(run).toHaveBeenCalledTimes(1);
  });

  test('"Try it" draws every chart against the baseline', async () => {
    getPublishedSimulator.mockResolvedValue({ data: payload({ exposedScenarios: cases }), error: null });
    render(<SimulatorPage modelId="m1" />);
    fireEvent.click(await screen.findByText('Try it'));
    fireEvent.click(screen.getAllByText('High demand')[0]);
    await waitFor(() => expect(gridProps.current?.comparisonRuns?.[0]?.id).toBe('baseline'));
    expect(gridProps.current.comparisonRuns[0].label).toMatch(/^Baseline/);
    // The baseline's values ride in the chart data beside this run's.
    expect(gridProps.current.chartData.some(row => 'cmp_baseline_s1' in row)).toBe(true);
  });

  test('"Try it" opens on the comparison\u2019s baseline without running the model again', async () => {
    getPublishedSimulator.mockResolvedValue({ data: payload({ exposedScenarios: cases }), error: null });
    render(<SimulatorPage modelId="m1" />);
    fireEvent.click(await screen.findByText('Try it'));
    await new Promise(r => setTimeout(r, 50));
    expect(run).not.toHaveBeenCalled();
    expect(await screen.findByText('The model as published.')).toBeTruthy();
  });

  test('a link to a case opens on that case, with its values applied', async () => {
    window.history.replaceState(null, '', '/?case=sc1&set=c1%3A7');
    getPublishedSimulator.mockResolvedValue({ data: payload({ exposedScenarios: [{ id: 'sc1', name: 'High demand', overrides: { c1: 4 } }] }), error: null });
    render(<SimulatorPage modelId="m1" />);
    fireEvent.click(await screen.findByText('Try it'));
    await new Promise(r => setTimeout(r, 50));
    expect(run).toHaveBeenCalledTimes(1);
    // The moved slider (7) wins over the case's own value (4).
    expect(run.mock.calls[0][0].constants.find(c => c.id === 'c1').value).toBe(7);
    expect(await screen.findByText(/The model under “High demand”/)).toBeTruthy();
    expect(window.location.search).toBe('?case=sc1&set=c1%3A7');
  });

  test('a case that sets a stock\u2019s starting value names it', async () => {
    getPublishedSimulator.mockResolvedValue({
      data: payload({ exposedScenarios: [{ id: 'sc2', name: 'Big start', overrides: { s1: 50 } }] }),
      error: null,
    });
    render(<SimulatorPage modelId="m1" />);
    fireEvent.click(await screen.findByText('Try it'));
    fireEvent.click(screen.getAllByText('Big start')[0]);
    expect(await screen.findByText(/This case sets: Capacity \(starting value\) = 50/)).toBeTruthy();
  });
});

describe('caseOverridesByRow', () => {
  const rows = [
    { id: 'c1', baseId: 'c1' },
    { id: 'rate\u2063north', baseId: 'rate' },
    { id: 'rate\u2063south', baseId: 'rate' },
  ];
  test('a uniform override on a subscripted constant becomes one per element row', () => {
    expect(caseOverridesByRow({ rate: 3 }, rows)).toEqual({ 'rate\u2063north': 3, 'rate\u2063south': 3 });
  });
  test('a key that is already a row stays as it is', () => {
    expect(caseOverridesByRow({ c1: 4, 'rate\u2063north': 1 }, rows)).toEqual({ c1: 4, 'rate\u2063north': 1 });
  });
  test('a key with no row is kept, so it still applies to the run', () => {
    expect(caseOverridesByRow({ hidden: 9 }, rows)).toEqual({ hidden: 9 });
  });
});

// Migration 017: the publisher's notes, and the two downloads.
describe('SimulatorPage — notes and downloads', () => {
  let opened;
  const originalOpen = window.open;
  function stubPrintWindow() {
    opened = [];
    window.open = () => {
      const doc = { html: '', open() {}, write(h) { this.html += h; }, close() {}, title: '' };
      const win = { document: doc, focus() {}, print() {} };
      opened.push(win);
      return win;
    };
  }
  afterEach(() => { window.open = originalOpen; });

  test('shared notes are under “About this model”, collapsed', async () => {
    getPublishedSimulator.mockResolvedValue({
      // The publisher's visitor text. The Overview notes are never sent, so
      // a stray `notes` in the model is not shown.
      data: payload({ publicNotes: 'Built for the **2027** review.', model: { ...payload().model, model_json: { ...modelJson, notes: 'Modeller working notes.' } } }),
      error: null,
    });
    render(<SimulatorPage modelId="m1" />);
    const toggle = await screen.findByText(/About this model/);
    expect(screen.queryByText('2027')).toBeNull();
    fireEvent.click(toggle);
    expect(screen.getByText('2027').tagName).toBe('STRONG');
    expect(screen.queryByText('Modeller working notes.')).toBeNull();
  });

  test('with evidence shared, one line counts what stands behind the model', async () => {
    getPublishedSimulator.mockResolvedValue({
      data: payload({ includesEvidence: true, model: { ...payload().model, model_json: { ...modelJson, evidence: [{ id: 'e1' }, { id: 'e2' }], assumptions: [{ id: 'a1' }] } } }),
      error: null,
    });
    render(<SimulatorPage modelId="m1" />);
    expect(await screen.findByText(/2 evidence records and 1 assumption stand behind this model/)).toBeTruthy();
  });

  test('without evidence shared, no evidence line', async () => {
    getPublishedSimulator.mockResolvedValue({
      data: payload({ includesEvidence: false, model: { ...payload().model, model_json: { ...modelJson, evidence: [{ id: 'e1' }] } } }),
      error: null,
    });
    render(<SimulatorPage modelId="m1" />);
    await screen.findByText('Pathways simulator');
    expect(screen.queryByText(/stand behind this model/)).toBeNull();
  });

  test('no notes, no “About this model”', async () => {
    getPublishedSimulator.mockResolvedValue({ data: payload(), error: null });
    render(<SimulatorPage modelId="m1" />);
    await screen.findByText('Pathways simulator');
    expect(screen.queryByText(/About this model/)).toBeNull();
  });

  test('the documentation is built from what was published, without empty evidence sections', async () => {
    stubPrintWindow();
    getPublishedSimulator.mockResolvedValue({ data: payload(), error: null });
    render(<SimulatorPage modelId="m1" />);
    fireEvent.click(await screen.findByText('Model documentation'));
    fireEvent.click(screen.getByText('Open as web page'));
    await waitFor(() => expect(opened).toHaveLength(1));
    const html = opened[0].document.html;
    expect(html).toContain('Pathways simulator');
    expect(html).toContain('Capacity');
    expect(html).not.toContain('Backing');
    expect(html).not.toContain('elements backed');
  });

  test('with the evidence shared, the documentation shows what backs each variable', async () => {
    stubPrintWindow();
    const mj = {
      ...modelJson,
      evidence: [{ id: 'e1', type: 'data', description: 'Grid statistics 2025', dataPointCount: 12 }],
      backingLinks: [{ id: 'b1', recordType: 'evidence', recordId: 'e1', targetType: 'stock', targetId: 's1' }],
    };
    getPublishedSimulator.mockResolvedValue({ data: payload({ includesEvidence: true, model: { ...payload().model, model_json: mj } }), error: null });
    render(<SimulatorPage modelId="m1" />);
    fireEvent.click(await screen.findByText('Model documentation'));
    fireEvent.click(screen.getByText('Open as web page'));
    await waitFor(() => expect(opened).toHaveLength(1));
    expect(opened[0].document.html).toContain('Grid statistics 2025');
  });

  test('the owner can switch the downloads off', async () => {
    getPublishedSimulator.mockResolvedValue({
      data: payload({ offerDownloads: false, exposedScenarios: [{ id: 'sc1', name: 'High demand', overrides: { c1: 4 } }] }),
      error: null,
    });
    render(<SimulatorPage modelId="m1" />);
    await screen.findByText('How the cases compare');
    expect(screen.queryByText('Model documentation')).toBeNull();
    expect(screen.queryByText('Download the comparison (PDF)')).toBeNull();
  });

  test('the comparison downloads with its cases, goals and charts', async () => {
    stubPrintWindow();
    getPublishedSimulator.mockResolvedValue({
      data: payload({ exposedScenarios: [{ id: 'sc1', name: 'High demand', description: 'Demand grows 20%.', overrides: { c1: 4 } }] }),
      error: null,
    });
    render(<SimulatorPage modelId="m1" />);
    fireEvent.click(await screen.findByText('Download the comparison (PDF)'));
    const html = opened[0].document.html;
    expect(html).toContain('High demand');
    expect(html).toContain('Build rate = 4');
    expect(html).toContain('Capacity above 40');
    expect(html).toContain('<polyline');
  });

  test('a blocked print window downloads the document instead, and says so', async () => {
    window.open = () => null;
    const created = [];
    const origCreate = URL.createObjectURL;
    URL.createObjectURL = (b) => { created.push(b); return 'blob:x'; };
    URL.revokeObjectURL = () => {};
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    getPublishedSimulator.mockResolvedValue({ data: payload(), error: null });
    render(<SimulatorPage modelId="m1" />);
    fireEvent.click(await screen.findByText('Model documentation'));
    fireEvent.click(screen.getByText('Open as web page'));
    await waitFor(() => expect(created).toHaveLength(1));
    expect(await screen.findByText(/blocked the new window/)).toBeTruthy();
    URL.createObjectURL = origCreate;
    click.mockRestore();
  });
});

describe('SimulatorPage — outputs grouped by sub-model', () => {
  const grouped = {
    ...modelJson,
    subModels: [{ id: 'sm1', name: 'Supply', color: '#2563eb' }, { id: 'sm2', name: 'Demand' }],
    stocks: [
      { id: 's1', name: 'Capacity', units: 'GW', initialEquation: '10', subModelId: 'sm1' },
      { id: 's2', name: 'Load', units: 'GW', initialEquation: '5', subModelId: 'sm2' },
    ],
    goals: [],
  };
  const groupedPayload = () => payload({
    exposedOutputs: ['s1', 's2'],
    model: { id: 'm1', name: 'Energy pathways', is_public: true, model_json: grouped },
  });

  test('each sub-model is a collapsible section of the results', async () => {
    getPublishedSimulator.mockResolvedValue({ data: groupedPayload(), error: null });
    render(<SimulatorPage modelId="m1" />);
    const supply = await screen.findByRole('button', { name: /Supply/ });
    expect(screen.getByRole('button', { name: /Demand/ })).toBeTruthy();
    expect(supply.getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(supply);
    expect(supply.getAttribute('aria-expanded')).toBe('false');
  });

  test('a model without sub-models is not grouped', async () => {
    getPublishedSimulator.mockResolvedValue({ data: payload(), error: null });
    render(<SimulatorPage modelId="m1" />);
    await screen.findByText('Pathways simulator');
    expect(screen.queryByRole('button', { name: /Ungrouped/ })).toBeNull();
    expect(gridProps.current.seriesList.map(s => s.id)).toEqual(['s1']);
  });
});

// The financial table on the public page: the owner's sections as rows, the
// periods across, and only the outputs the owner exposed. The CSV follows the
// page's download switch, like the documentation and case-comparison PDFs.
describe('SimulatorPage — financial table', () => {
  const sectionedModel = () => ({
    ...modelJson,
    stocks: [
      { id: 's1', name: 'Capacity', units: 'GW', initialEquation: '10' },
      { id: 's2', name: 'Internal', units: 'GW', initialEquation: '0' },
    ],
    outputGroups: [{ id: 'g1', name: 'Plant', variableIds: ['s1', 's2'] }],
  });
  const withSections = (extra = {}) => payload({
    exposedOutputs: ['s1'],
    model: { id: 'm1', name: 'Energy pathways', description: 'A model', is_public: true, model_json: sectionedModel() },
    ...extra,
  });

  test('shows the section, the exposed line and a period picker', async () => {
    getPublishedSimulator.mockResolvedValue({ data: withSections(), error: null });
    render(<SimulatorPage modelId="m1" />);
    fireEvent.click(await screen.findByRole('button', { name: /^(Financial table|Table)$/ }));
    expect(await screen.findByText('The numbers, by period')).toBeTruthy();
    expect(screen.getByRole('columnheader', { name: 'Line' })).toBeTruthy();
    expect(screen.getAllByText(/Capacity/).length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: 'Equal slices' })).toBeTruthy();
  });

  test('a line the owner did not expose is not shown', async () => {
    getPublishedSimulator.mockResolvedValue({ data: withSections(), error: null });
    render(<SimulatorPage modelId="m1" />);
    fireEvent.click(await screen.findByRole('button', { name: /^(Financial table|Table)$/ }));
    await screen.findByText('The numbers, by period');
    expect(screen.queryByText(/Internal/)).toBeNull();
    // The section still shows, because Capacity in it is exposed.
    expect(screen.getByText('Plant')).toBeTruthy();
  });

  test('the CSV is offered with downloads, and withheld when the owner turns them off', async () => {
    getPublishedSimulator.mockResolvedValue({ data: withSections({ offerDownloads: true }), error: null });
    const first = render(<SimulatorPage modelId="m1" />);
    fireEvent.click(await screen.findByRole('button', { name: /^(Financial table|Table)$/ }));
    expect(await screen.findByRole('button', { name: /Download CSV/ })).toBeTruthy();
    first.unmount();

    getPublishedSimulator.mockResolvedValue({ data: withSections({ offerDownloads: false }), error: null });
    render(<SimulatorPage modelId="m1" />);
    fireEvent.click(await screen.findByRole('button', { name: /^(Financial table|Table)$/ }));
    await screen.findByText('The numbers, by period');
    expect(screen.queryByRole('button', { name: /Download CSV/ })).toBeNull();
  });

  test('the table offers the published cases, and their difference from the baseline', async () => {
    const caseFixture = [{ id: 'sc1', name: 'High demand', description: 'Demand grows.', overrides: { c1: 4 } }];
    getPublishedSimulator.mockResolvedValue({ data: withSections({ exposedScenarios: caseFixture }), error: null });
    render(<SimulatorPage modelId="m1" />);
    fireEvent.click(await screen.findByRole('button', { name: /^(Financial table|Table)$/ }));
    await screen.findByText('The numbers, by period');
    const picker = await screen.findByLabelText('Run to show');
    // The comparison view reported its batch before the tab was opened.
    await waitFor(() => expect(picker.querySelectorAll('option').length).toBeGreaterThan(1));
    expect([...picker.querySelectorAll('option')].map(o => o.textContent)).toEqual(['This run', 'High demand']);
    fireEvent.change(picker, { target: { value: 'sc1' } });
    fireEvent.click(screen.getByLabelText('Difference vs this run'));
    expect(screen.getByText('Plant')).toBeTruthy();
  });
});
