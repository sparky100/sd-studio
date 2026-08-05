import { describe, test, expect, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import LeveragePointsPanel from '../../src/ui/visual-designer/panels/LeveragePointsPanel.jsx';

afterEach(cleanup);

function modelWithLeverage() {
  return {
    stocks: [{ id: 's1', name: 'reservoir' }],
    flows: [{ id: 'f1', name: 'outflow', sourceStockId: 's1' }],
    auxiliaries: [{ id: 'a1', name: 'rate', equation: '0.1' }],
    constants: [{ id: 'c1', name: 'cap', value: 100 }],
    causalLinks: [{ id: 'cl1', fromId: 'a1', toId: 'f1', polarity: '+' }],
    backingLinks: [], referenceModes: [], goals: [], tableFunctions: [],
  };
}

const emptyModel = {
  stocks: [], flows: [], auxiliaries: [], constants: [], tableFunctions: [],
  annotations: [], causalLinks: [], backingLinks: [], referenceModes: [],
  graph: { nodes: {}, edges: {} }, experimentDefaults: {},
};

describe('LeveragePointsPanel', () => {
  test('embedded mode shows a titled header and a plain-language explanation before any tier rows', () => {
    render(<LeveragePointsPanel model={modelWithLeverage()} embedded />);
    expect(screen.getByText('Leverage points')).toBeTruthy();
    expect(screen.getByText(/Where your model intervenes/)).toBeTruthy();
    // The tiers come AFTER the header so the user knows what they're reading.
    expect(screen.getByText('Numbers & parameters')).toBeTruthy();
  });

  test('standalone mode reveals the same header after the Leverage pill is tapped', () => {
    render(<LeveragePointsPanel model={modelWithLeverage()} />);
    expect(screen.queryByText('Leverage points')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /^Leverage/ }));
    expect(screen.getByText('Leverage points')).toBeTruthy();
    expect(screen.getByText(/Where your model intervenes/)).toBeTruthy();
  });

  test('collapse toggle hides the audit body but keeps the header as a label', () => {
    render(<LeveragePointsPanel model={modelWithLeverage()} embedded />);
    expect(screen.getByText('Numbers & parameters')).toBeTruthy();
    expect(screen.getByText(/No goals defined/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Collapse audit' }));
    expect(screen.queryByText('Numbers & parameters')).toBeNull();
    expect(screen.queryByText(/No goals defined/)).toBeNull();
    expect(screen.getByText('Leverage points')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Expand audit' }));
    expect(screen.getByText('Numbers & parameters')).toBeTruthy();
  });

  test('renders nothing when the model has no leverage data at all', () => {
    const { container } = render(<LeveragePointsPanel model={emptyModel} embedded />);
    expect(container.firstChild).toBeNull();
  });
});
