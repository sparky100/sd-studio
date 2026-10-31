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
  test('flags ringing near the step size from the run alone', () => {
    const onOpenAssess = vi.fn();
    const ringing = { timeAxis: axis, timeSeries: { s: axis.map(i => (i % 2 ? 0 : 10)) } };
    render(<RunRobustNotice model={model()} result={ringing} onOpenAssess={onOpenAssess} />);
    expect(screen.getByTestId('run-robust-notice').textContent).toMatch(/Robustness: worth a look/);
    expect(screen.getByText(/ringing near the step size/)).toBeTruthy();
    expect(screen.getByText(/balance reverses direction every/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Open Assess' }));
    expect(onOpenAssess).toHaveBeenCalledTimes(1);
  });

  test('flags a clamped stock', () => {
    const clamped = { timeAxis: [0, 1, 2], timeSeries: { s: [10, 0, 0] }, warnings: ['stock balance was held at zero by the non-negative clamp'] };
    render(<RunRobustNotice model={model()} result={clamped} />);
    expect(screen.getByText(/a value held at zero/)).toBeTruthy();
  });

  test('says nothing when the run holds up, or before a run', () => {
    const smooth = { timeAxis: axis, timeSeries: { s: axis.map(i => 10 - i * 0.5) } };
    const { rerender } = render(<RunRobustNotice model={model()} result={smooth} />);
    expect(screen.queryByTestId('run-robust-notice')).toBeNull();
    rerender(<RunRobustNotice model={model()} result={null} />);
    expect(screen.queryByTestId('run-robust-notice')).toBeNull();
  });
});
