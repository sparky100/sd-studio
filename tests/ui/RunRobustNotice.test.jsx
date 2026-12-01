import React from 'react';
import { describe, test, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import RunRobustNotice from '../../src/ui/execute/RunRobustNotice.jsx';

afterEach(cleanup);

function model() {
  return {
    stocks: [{ id: 's', name: 'balance', initialEquation: '10' }],
    flows: [], auxiliaries: [], constants: [],
    experimentDefaults: { startTime: 0, stopTime: 12, dt: 1, outputVariables: ['s'] },
  };
}

const axis = Array.from({ length: 13 }, (_, i) => i);

describe('RunRobustNotice — the Robust verdict on the Run page', () => {
  test('an oscillation alone says nothing — ringing needs the half-step comparison', () => {
    // A single run cannot tell an integrator artefact from a data-driven wave,
    // so the Run page no longer claims ringing from the run alone (the old
    // period-vs-DT heuristic false-positived on externally-driven stocks).
    const oscillating = { timeAxis: axis, timeSeries: { s: axis.map(i => (i % 2 ? 0 : 10)) } };
    render(<RunRobustNotice model={model()} result={oscillating} />);
    expect(screen.queryByTestId('run-robust-notice')).toBeNull();
  });

  test('flags a clamped stock', () => {
    const clamped = { timeAxis: [0, 1, 2], timeSeries: { s: [10, 5, 0] }, warnings: ["Stock 'balance' clamped at zero (nonNegative)"] };
    render(<RunRobustNotice model={model()} result={clamped} />);
    expect(screen.getByText(/a value held at zero/)).toBeTruthy();
    expect(screen.getByText(/went below zero/)).toBeTruthy();
  });

  test('says nothing when the run holds up, or before a run', () => {
    const smooth = { timeAxis: axis, timeSeries: { s: axis.map(i => 10 - i * 0.5) } };
    const { rerender } = render(<RunRobustNotice model={model()} result={smooth} />);
    expect(screen.queryByTestId('run-robust-notice')).toBeNull();
    rerender(<RunRobustNotice model={model()} result={null} />);
    expect(screen.queryByTestId('run-robust-notice')).toBeNull();
  });
});
