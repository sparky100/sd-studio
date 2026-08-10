import { describe, test, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import TimeAxisToggle from '../../src/ui/shared/charts/TimeAxisToggle.jsx';
import { useTimeAxisMode } from '../../src/ui/shared/charts/useTimeAxisMode.js';

afterEach(cleanup);

// The toggle control itself — segmented "Simulation time | Actual dates".
describe('TimeAxisToggle', () => {
  test('renders both options with the active one marked aria-pressed', () => {
    render(<TimeAxisToggle dateMode onChange={() => {}} />);
    const sim = screen.getByRole('button', { name: 'Simulation time' });
    const dates = screen.getByRole('button', { name: 'Actual dates' });
    expect(sim.getAttribute('aria-pressed')).toBe('false');
    expect(dates.getAttribute('aria-pressed')).toBe('true');
  });

  test('clicking Simulation time reports false; clicking Actual dates reports true', () => {
    const onChange = vi.fn();
    render(<TimeAxisToggle dateMode={false} onChange={onChange} />);
    fireEvent.click(screen.getByRole('button', { name: 'Actual dates' }));
    expect(onChange).toHaveBeenLastCalledWith(true);
    fireEvent.click(screen.getByRole('button', { name: 'Simulation time' }));
    expect(onChange).toHaveBeenLastCalledWith(false);
  });

  test('uses a labelled group so the segmented control is announced as one unit', () => {
    render(<TimeAxisToggle dateMode onChange={() => {}} />);
    expect(screen.getByRole('group', { name: 'Time axis' })).toBeTruthy();
  });
});

// useTimeAxisMode — the state behind the toggle, in a tiny harness that
// mirrors how ExecutePanel/ResultsSummaryPanel drive it.
function Harness({ experimentDefaults }) {
  const { dateMode, canToggle, setShowDates } = useTimeAxisMode(experimentDefaults);
  if (!canToggle) return <div>no calendar</div>;
  return <TimeAxisToggle dateMode={dateMode} onChange={setShowDates} />;
}

describe('useTimeAxisMode', () => {
  test('defaults to actual dates for a calendar-capable config, and the toggle flips back to simulation time', () => {
    render(<Harness experimentDefaults={{ startDate: '2026-01-01', timeUnit: 'years' }} />);
    expect(screen.getByRole('button', { name: 'Actual dates' }).getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: 'Simulation time' }));
    expect(screen.getByRole('button', { name: 'Simulation time' }).getAttribute('aria-pressed')).toBe('true');
  });

  test('never offers the toggle for a unitless model, even with a Start Date set', () => {
    render(<Harness experimentDefaults={{ startDate: '2026-01-01', timeUnit: 'unitless' }} />);
    expect(screen.getByText('no calendar')).toBeTruthy();
  });

  test('never offers the toggle when no Start Date is set', () => {
    render(<Harness experimentDefaults={{ timeUnit: 'years' }} />);
    expect(screen.getByText('no calendar')).toBeTruthy();
  });
});
