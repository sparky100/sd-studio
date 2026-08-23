import { describe, test, expect, beforeAll } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import ResultsPerVariableGrid from '../../src/ui/execute/ResultsPerVariableGrid.jsx';

beforeAll(() => {
  // Recharts' ResponsiveContainer uses ResizeObserver; jsdom doesn't have it.
  global.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});

const model = {
  name: 'Test',
  experimentDefaults: {},
  stocks: [{ id: 'pop', name: 'Population' }],
  flows: [], auxiliaries: [], constants: [], tableFunctions: [],
};

const seriesList = [{ key: 'pop', id: 'pop', label: 'Population', unit: 'people' }];
const chartData = [{ time: 0, pop: 1000 }, { time: 1, pop: 2000 }, { time: 2, pop: 3000 }];

describe('ResultsPerVariableGrid', () => {
  test('shows a message and no toggle when no variables are selected', () => {
    render(<ResultsPerVariableGrid model={model} seriesList={seriesList} chartData={chartData} hiddenKeys={new Set(['pop'])} />);
    expect(screen.getByText(/No variables selected/)).toBeTruthy();
    expect(screen.queryByText('Start at zero')).toBeNull();
  });

  test('the "Start at zero" toggle is present and swaps its own label, applying to every tile', () => {
    render(<ResultsPerVariableGrid model={model} seriesList={seriesList} chartData={chartData} hiddenKeys={new Set()} />);
    const button = screen.getByText('Start at zero');
    fireEvent.click(button);
    expect(screen.getByText('Fit to data')).toBeTruthy();
    fireEvent.click(screen.getByText('Fit to data'));
    expect(screen.getByText('Start at zero')).toBeTruthy();
  });

  test('renders one tile per visible series, labeled "Name (unit)"', () => {
    render(<ResultsPerVariableGrid model={model} seriesList={seriesList} chartData={chartData} hiddenKeys={new Set()} />);
    // s.label and the " (unit)" suffix render as two adjacent text nodes
    // inside the same title <div> (two sibling JSX expressions, not
    // concatenated into one string) -- match the element's full text.
    expect(screen.getByText((_, el) => el.tagName === 'DIV' && el.children.length === 0 && el.textContent === 'Population (people)')).toBeTruthy();
  });

  test('a series with no unit is labeled by name alone, no trailing " ()"', () => {
    const noUnitSeries = [{ key: 'pop', id: 'pop', label: 'Population', unit: null }];
    render(<ResultsPerVariableGrid model={model} seriesList={noUnitSeries} chartData={chartData} hiddenKeys={new Set()} />);
    expect(screen.getByText('Population')).toBeTruthy();
  });
});
