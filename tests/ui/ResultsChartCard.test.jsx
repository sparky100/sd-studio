import { describe, test, expect, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import ResultsChartCard from '../../src/ui/execute/ResultsChartCard.jsx';

afterEach(cleanup);

describe('ResultsChartCard stat items', () => {
  test('rounds an ordinary value to 1 decimal place', () => {
    render(<ResultsChartCard title="Population" statItems={[{ label: 'Peak', value: 20.34 }]} />);
    expect(screen.getByText('20.3')).toBeTruthy();
  });

  // Regression: a genuinely nonzero value that rounds away to 0.0 at one
  // decimal place used to display as bare "0".
  test('a small nonzero value displays in exponential notation instead of a misleading "0"', () => {
    render(<ResultsChartCard title="Rate" statItems={[{ label: 'Peak', value: 0.03 }]} />);
    expect(screen.getByText('3.00e-2')).toBeTruthy();
  });

  test('a true zero still displays as plain 0', () => {
    render(<ResultsChartCard title="Rate" statItems={[{ label: 'Peak', value: 0 }]} />);
    expect(screen.getByText('0')).toBeTruthy();
  });

  test('a huge value displays in exponential notation', () => {
    render(<ResultsChartCard title="Population" statItems={[{ label: 'Peak', value: 50000 }]} />);
    expect(screen.getByText('5.00e+4')).toBeTruthy();
  });
});
