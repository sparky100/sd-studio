import { describe, test, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';

afterEach(cleanup);
afterEach(() => vi.restoreAllMocks());

vi.mock('../../src/llm/apiClient.js', () => ({ callLLM: vi.fn() }));

import AIInsightsPanel from '../../src/ui/execute/AIInsightsPanel.jsx';
import { callLLM } from '../../src/llm/apiClient.js';

// restoreAllMocks doesn't clear a vi.fn()'s call history, so mock.calls[0]
// would leak the previous test's prompt into the next one.
afterEach(() => callLLM.mockReset());

const model = {
  name: 'Test Model',
  stocks: [{ id: 's1', name: 'S', units: '' }],
  flows: [], auxiliaries: [], constants: [], causalLinks: [], goals: [],
  experimentDefaults: { stopTime: 100, dt: 1, integrationMethod: 'euler' },
};

function makeResult(overrides = {}) {
  return {
    timeSeries: { s1: [1, 2, 3] },
    timeAxis: [0, 1, 2],
    warnings: [],
    meta: { stopTime: 50, dt: 0.5, integrationMethod: 'rk4' },
    ...overrides,
  };
}

// Regression: the tab's old bare "Compare" label collided in name with two
// other, broader Run-tab mechanisms also called "Compare..." (RunControls'
// "Compare vs. previous run", RunComparisonPicker's "Compare saved runs ▾"),
// despite this tab being a narrower LLM narrative over Scenario batch
// results specifically.
describe('AIInsightsPanel — Compare tab label disambiguates from Run tab\'s other "Compare" mechanisms', () => {
  test('renders "Compare Scenarios", not the bare "Compare"', () => {
    render(<AIInsightsPanel model={model} result={makeResult()} allRunResults={[{ label: 'A' }, { label: 'B' }]} />);
    expect(screen.getByText('Compare Scenarios')).toBeTruthy();
    expect(screen.queryByText('Compare')).toBeNull();
  });
});

// Regression: the tab's old bare "Loops" label collided in name with the
// Draw canvas's own Loops panel (structure detection, no run needed) and
// the Run tab's own "Loops" sub-tab, itself renamed "Dominance" for the
// same reason -- this tab is an LLM narrative over that same dominance
// data, so matching the name keeps the two connected instead of
// coincidentally homonymous. Internal activeTab/texts/loading/errors key
// stays 'Loops' unchanged (display label only).
describe('AIInsightsPanel — Loops tab label disambiguates from the Draw canvas\'s Loops panel and the Run tab\'s Dominance sub-tab', () => {
  test('renders "Dominance", not the bare "Loops"', () => {
    render(<AIInsightsPanel model={model} result={makeResult()} />);
    expect(screen.getByText('Dominance')).toBeTruthy();
    expect(screen.queryByText('Loops')).toBeNull();
  });
});

describe('AIInsightsPanel — Narrative generation', () => {
  test('clicking Generate Narrative shows the LLM text', async () => {
    callLLM.mockResolvedValue('The stock S grows steadily from 1 to 3 over the run.');
    render(<AIInsightsPanel model={model} result={makeResult()} />);
    fireEvent.click(screen.getByText('Generate Narrative'));
    await waitFor(() => expect(screen.getByText(/grows steadily/)).toBeTruthy());
  });

  // Regression: buildNarrativePrompt used to always be called with
  // model.experimentDefaults (the model's CURRENT settings), even though a
  // scenario/slider run can have executed with different overridden
  // settings — result.meta is the config that actually produced these
  // numbers and should win.
  test('uses result.meta (the config that actually produced this run) over model.experimentDefaults', async () => {
    callLLM.mockResolvedValue('narrative text');
    render(<AIInsightsPanel model={model} result={makeResult({ meta: { stopTime: 50, dt: 0.5, integrationMethod: 'rk4' } })} />);
    fireEvent.click(screen.getByText('Generate Narrative'));
    await waitFor(() => expect(callLLM).toHaveBeenCalled());
    const promptSent = callLLM.mock.calls[0][0];
    expect(promptSent).toContain('Stop time: 50, DT: 0.5, method: rk4');
    expect(promptSent).not.toContain('Stop time: 100, DT: 1, method: euler');
  });
});

describe('AIInsightsPanel — anomaly drill-down', () => {
  const negModel = {
    name: 'Reservoir',
    stocks: [{ id: 's1', name: 'Tank', units: 'litres', initialEquation: '10', nonNegative: false }],
    flows: [], auxiliaries: [], constants: [], causalLinks: [],
    goals: [{ id: 'g1', label: 'Tank stays above 5', metric: 'always', operator: '>', target: 5, variableId: 's1' }],
    experimentDefaults: { timeUnit: 'weeks' },
  };
  const negResult = { timeSeries: { s1: [10, 6, -2] }, timeAxis: [0, 1, 2], warnings: [], meta: {} };

  test('lists a negative stock and a missed goal, each with Explain', () => {
    render(<AIInsightsPanel model={negModel} result={negResult} />);
    expect(screen.getByText('Tank went negative')).toBeTruthy();
    expect(screen.getByText('Goal missed: Tank stays above 5')).toBeTruthy();
    expect(screen.getAllByText('Explain')).toHaveLength(2);
    expect(screen.getByText('2 things to check in this run')).toBeTruthy();
  });

  test('Explain sends that anomaly in the prompt', async () => {
    callLLM.mockResolvedValue('The outflow outran the inflow.');
    render(<AIInsightsPanel model={negModel} result={negResult} />);
    fireEvent.click(screen.getAllByText('Explain')[0]);
    await waitFor(() => expect(screen.getByText(/outran the inflow/)).toBeTruthy());
    const prompt = callLLM.mock.calls[0][0];
    expect(prompt).toContain('Tank went negative');
    expect(prompt).toContain('"firstBelowZero": "week 2"');
  });

  test('no anomaly section when the run is clean', () => {
    render(<AIInsightsPanel model={model} result={makeResult()} />);
    expect(screen.queryByText(/things to check in this run/)).toBeNull();
  });
});

describe('AIInsightsPanel — stale insight is cleared on a new run', () => {
  // A previously generated narrative describes a specific run's numbers —
  // if a new run comes in without this, the old text would keep displaying
  // next to fresh results with nothing indicating it's out of date.
  test('re-rendering with a new result clears the previously generated Narrative text', async () => {
    callLLM.mockResolvedValue('First run: S ends at 3.');
    const { rerender } = render(<AIInsightsPanel model={model} result={makeResult()} />);
    fireEvent.click(screen.getByText('Generate Narrative'));
    await waitFor(() => expect(screen.getByText(/First run/)).toBeTruthy());

    // A genuinely new run — a fresh result object with different numbers.
    rerender(<AIInsightsPanel model={model} result={makeResult({ timeSeries: { s1: [10, 20, 30] } })} />);

    expect(screen.queryByText(/First run/)).toBeNull();
    expect(screen.getByText('Generate Narrative')).toBeTruthy();
  });

  test('re-rendering with the SAME result object does not clear already-generated text', async () => {
    callLLM.mockResolvedValue('Stable narrative.');
    const result = makeResult();
    const { rerender } = render(<AIInsightsPanel model={model} result={result} />);
    fireEvent.click(screen.getByText('Generate Narrative'));
    await waitFor(() => expect(screen.getByText(/Stable narrative/)).toBeTruthy());

    // Same reference, e.g. an unrelated parent re-render (theme toggle, etc.)
    rerender(<AIInsightsPanel model={model} result={result} />);

    expect(screen.getByText(/Stable narrative/)).toBeTruthy();
  });
});

// 5B: the AI proposes runnable experiments; the app resolves them against the
// model and each Run button hands a resolved experiment up to ExecuteShell.
describe('AIInsightsPanel — runnable experiment proposals', () => {
  const expModel = {
    name: 'Bass',
    stocks: [{ id: 's_cust', name: 'Customers', units: 'people' }],
    flows: [{ id: 'f_adopt', name: 'Adoption', units: 'people/week' }],
    auxiliaries: [],
    constants: [{ id: 'c_p', name: 'p', value: 0.03 }],
    causalLinks: [], goals: [],
    experimentDefaults: { stopTime: 100, dt: 1, integrationMethod: 'euler' },
  };
  const expResult = { timeSeries: { s_cust: [0, 1, 2] }, timeAxis: [0, 1, 2], warnings: [], meta: { stopTime: 50, dt: 1 } };

  test('suggesting experiments resolves names to ids and shows a Run button', async () => {
    callLLM.mockResolvedValue(JSON.stringify([
      { kind: 'sensitivity', title: 'Vary p', why: 'p drives take-off', parameter: 'p', min: 0.01, max: 0.06, output: 'Customers' },
    ]));
    render(<AIInsightsPanel model={expModel} result={expResult} onRunExperiment={() => {}} />);
    fireEvent.click(screen.getByText('Suggest experiments'));
    await waitFor(() => expect(screen.getByText('Vary p')).toBeTruthy());
    expect(screen.getByText(/Sweep p over 0.01–0.06/)).toBeTruthy();
  });

  test('the Run button hands the resolved experiment to onRunExperiment', async () => {
    const onRunExperiment = vi.fn();
    callLLM.mockResolvedValue(JSON.stringify([
      { kind: 'scenario', title: 'Fast adoption', why: 'stronger word of mouth', overrides: [{ variable: 'p', value: 0.06 }], description: 'p doubled' },
    ]));
    render(<AIInsightsPanel model={expModel} result={expResult} onRunExperiment={onRunExperiment} />);
    fireEvent.click(screen.getByText('Suggest experiments'));
    await waitFor(() => expect(screen.getByText('Fast adoption')).toBeTruthy());
    fireEvent.click(screen.getByText('Set up & run →'));
    expect(onRunExperiment).toHaveBeenCalledWith(expect.objectContaining({
      kind: 'scenario', name: 'Fast adoption', overridesById: { c_p: 0.06 },
    }));
  });

  test('a proposal naming an unknown variable is skipped with a reason, not run', async () => {
    callLLM.mockResolvedValue(JSON.stringify([
      { kind: 'sensitivity', title: 'Vary q', parameter: 'q', min: 1, max: 2, output: 'Customers' },
    ]));
    render(<AIInsightsPanel model={expModel} result={expResult} onRunExperiment={() => {}} />);
    fireEvent.click(screen.getByText('Suggest experiments'));
    await waitFor(() => expect(screen.getByText(/Skipped "Vary q"/)).toBeTruthy());
    expect(screen.queryByText('Set up & run →')).toBeNull();
  });

  test('no experiment section without an onRunExperiment handler', () => {
    render(<AIInsightsPanel model={expModel} result={expResult} />);
    expect(screen.queryByText('Suggest experiments')).toBeNull();
  });

  test('a new run clears previously suggested experiments', async () => {
    callLLM.mockResolvedValue(JSON.stringify([
      { kind: 'sensitivity', title: 'Vary p', parameter: 'p', min: 0.01, max: 0.06, output: 'Customers' },
    ]));
    const { rerender } = render(<AIInsightsPanel model={expModel} result={expResult} onRunExperiment={() => {}} />);
    fireEvent.click(screen.getByText('Suggest experiments'));
    await waitFor(() => expect(screen.getByText('Vary p')).toBeTruthy());

    rerender(<AIInsightsPanel model={expModel} result={{ ...expResult, timeSeries: { s_cust: [5, 6, 7] } }} onRunExperiment={() => {}} />);
    expect(screen.queryByText('Vary p')).toBeNull();
    expect(screen.getByText('Suggest experiments')).toBeTruthy();
  });
});
