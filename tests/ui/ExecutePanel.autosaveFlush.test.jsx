import React from 'react';
import { describe, test, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, act } from '@testing-library/react';

// Same controllable-fake pattern as ExecutePanel.runSaved.test.jsx — a real
// Web Worker is unavailable in jsdom.
const runSpy = vi.fn();
vi.mock('../../src/ui/execute/useSimulation.js', () => ({
  useSimulation: () => ({ status: 'idle', result: null, error: null, cancel: () => {}, run: runSpy }),
}));

vi.mock('../../src/db/models.js', () => ({
  createRun: vi.fn(() => Promise.resolve({ error: null })),
  createScenario: vi.fn(() => Promise.resolve({})),
}));

// RunControls stays real (it's what renders the "Run & Save" button under
// test) — everything else heavy is stubbed out, same set as
// ExecutePanel.runSaved.test.jsx.
vi.mock('../../src/ui/execute/RunSettingsPanel.jsx', () => ({ default: () => null }));
vi.mock('../../src/ui/execute/GoalsPanel.jsx', () => ({ default: () => null, evaluateGoals: () => [] }));
vi.mock('../../src/ui/execute/LiveParameterSliders.jsx', () => ({ default: () => null }));
vi.mock('../../src/ui/execute/ResultsOverlayChart.jsx', () => ({ default: () => null }));
vi.mock('../../src/ui/execute/ResultsPerVariableGrid.jsx', () => ({ default: () => null }));
vi.mock('../../src/ui/execute/ResultsFlowReplay.jsx', () => ({ default: () => null }));
vi.mock('../../src/ui/execute/ResultsMetricCards.jsx', () => ({ default: () => null }));
vi.mock('../../src/ui/execute/ResultsTable.jsx', () => ({ default: () => null }));
vi.mock('../../src/ui/execute/ResultsSection.jsx', () => ({ default: ({ children }) => <div>{children}</div> }));

const { default: ExecutePanel } = await import('../../src/ui/execute/ExecutePanel.jsx');

afterEach(() => { cleanup(); runSpy.mockClear(); });

function model() {
  return {
    id: 'm1', name: 'Test',
    stocks: [{ id: 's1', name: 'S' }], flows: [], auxiliaries: [], constants: [],
    experimentDefaults: { stopTime: 1, dt: 1, integrationMethod: 'euler', outputVariables: ['s1'] },
  };
}

// Regression (PR 2E2/D4): "a run should never execute against unsaved
// structure" — the run itself already simulates the live in-memory model
// regardless of persistence, but the plan's actual concern is that the
// PERSISTED record matches what ran, for Run History later. ModelDetail
// wires onBeforeRun down through ExecuteShell to flush a pending autosave;
// ExecutePanel's own job is just to call it, and to call it first.
describe('ExecutePanel — onBeforeRun flush ordering (D4)', () => {
  test('onBeforeRun fires before the simulation itself runs', () => {
    const calls = [];
    const onBeforeRun = vi.fn(() => calls.push('flush'));
    runSpy.mockImplementation(() => calls.push('run'));
    render(<ExecutePanel model={model()} userId="u1" onResult={() => {}} onChange={() => {}} onBeforeRun={onBeforeRun} />);
    act(() => { screen.getByRole('button', { name: /Run & Save/ }).click(); });
    expect(onBeforeRun).toHaveBeenCalledTimes(1);
    expect(runSpy).toHaveBeenCalledTimes(1);
    expect(calls).toEqual(['flush', 'run']);
  });

  test('running without an onBeforeRun prop still runs fine (optional call)', () => {
    render(<ExecutePanel model={model()} userId="u1" onResult={() => {}} onChange={() => {}} />);
    expect(() => { act(() => { screen.getByRole('button', { name: /Run & Save/ }).click(); }); }).not.toThrow();
    expect(runSpy).toHaveBeenCalledTimes(1);
  });
});
