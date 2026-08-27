import { describe, test, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';

afterEach(cleanup);
afterEach(() => vi.restoreAllMocks());

vi.mock('../../src/llm/apiClient.js', () => ({ callLLM: vi.fn() }));

import AIInsightsPanel from '../../src/ui/execute/AIInsightsPanel.jsx';
import { callLLM } from '../../src/llm/apiClient.js';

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
