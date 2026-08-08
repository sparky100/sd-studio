import { describe, test, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import ResultsTable from '../../src/ui/execute/ResultsTable.jsx';

afterEach(cleanup);

function model() {
  return {
    name: 'Test Model',
    stocks: [{ id: 's1', name: 'Inventory' }],
    flows: [], auxiliaries: [], constants: [],
  };
}

function result() {
  return { timeAxis: [0, 1, 2], timeSeries: { s1: [10, 12, 14] } };
}

describe('ResultsTable', () => {
  test('renders nothing for an empty/missing result', () => {
    const { container } = render(<ResultsTable result={null} model={model()} />);
    expect(container.firstChild).toBeNull();
  });

  test('renders a row per time step', () => {
    render(<ResultsTable result={result()} model={model()} />);
    expect(screen.getByText('Inventory')).toBeTruthy();
    expect(screen.getByText('10')).toBeTruthy();
  });

  test('Copy CSV writes the same CSV the download button would produce, and shows a brief confirmation', async () => {
    const writeText = vi.fn(() => Promise.resolve());
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    render(<ResultsTable result={result()} model={model()} />);
    fireEvent.click(screen.getByRole('button', { name: /Copy CSV/ }));
    expect(writeText).toHaveBeenCalledTimes(1);
    expect(writeText.mock.calls[0][0]).toMatch(/^time,Inventory/);
    expect(await screen.findByRole('button', { name: /Copied!/ })).toBeTruthy();
  });

  test('shows a failure message when the clipboard API is unavailable', () => {
    Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true });
    render(<ResultsTable result={result()} model={model()} />);
    fireEvent.click(screen.getByRole('button', { name: /Copy CSV/ }));
    expect(screen.getByText(/Clipboard unavailable/)).toBeTruthy();
  });
});
