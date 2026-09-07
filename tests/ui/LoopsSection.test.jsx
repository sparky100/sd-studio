import { describe, test, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import LoopsSection, { isFirstOrderStockLoop } from '../../src/ui/visual-designer/panels/LoopsSection.jsx';

afterEach(cleanup);

const nameOf = id => ({ s1: 'Population', a1: 'births', s2: 'Inventory', a2: 'adjustment', f1: 'outflow' }[id] || id);

describe('isFirstOrderStockLoop', () => {
  const model = {
    stocks: [{ id: 's1', name: 'Reservoir' }],
    flows: [{ id: 'f1', name: 'Outflow', sourceStockId: 's1', destStockId: null }, { id: 'f2', name: 'Unrelated', sourceStockId: 'sX', destStockId: null }],
  };

  test('true for a 2-node stock+its-own-flow loop', () => {
    expect(isFirstOrderStockLoop({ nodeIds: ['s1', 'f1'] }, model)).toBe(true);
    expect(isFirstOrderStockLoop({ nodeIds: ['f1', 's1'] }, model)).toBe(true); // order-independent
  });

  test('false for a loop longer than 2 nodes', () => {
    expect(isFirstOrderStockLoop({ nodeIds: ['s1', 'a1', 'f1'] }, model)).toBe(false);
  });

  test('false for a 2-node loop between a stock and a flow NOT wired to it', () => {
    expect(isFirstOrderStockLoop({ nodeIds: ['s1', 'f2'] }, model)).toBe(false);
  });

  test('false for a 2-node loop with no stock at all (e.g. two auxiliaries)', () => {
    expect(isFirstOrderStockLoop({ nodeIds: ['a1', 'a2'] }, model)).toBe(false);
  });
});

describe('LoopsSection', () => {
  const allLoops = [
    { id: 'R1', label: 'R1', nodeIds: ['s1', 'a1'], stableId: 'stable-r1', type: 'R' },
    { id: 'B1', label: 'B1', nodeIds: ['s2', 'a2'], stableId: 'stable-b1', type: 'B' },
  ];
  const model = { stocks: [], flows: [] }; // no first-order loops in this fixture

  test('renders each loop as a collapsed "label · N variables" summary, not the full path', () => {
    render(<LoopsSection allLoops={allLoops} model={model} nameOf={nameOf} />);
    expect(screen.getByText('R1 · 2 variables')).toBeTruthy();
    expect(screen.queryByText(/Population → births/)).toBeNull(); // path not shown until expanded
  });

  test('expanding a row reveals its full path', () => {
    render(<LoopsSection allLoops={allLoops} model={model} nameOf={nameOf} />);
    fireEvent.click(screen.getByLabelText("Expand R1's full path"));
    expect(screen.getByText('Population → births')).toBeTruthy();
    fireEvent.click(screen.getByLabelText("Collapse R1's full path"));
    expect(screen.queryByText('Population → births')).toBeNull();
  });

  test('falls back to bare node ids when nameOf is absent', () => {
    render(<LoopsSection allLoops={allLoops} model={model} />);
    fireEvent.click(screen.getByLabelText("Expand R1's full path"));
    expect(screen.getByText('s1 → a1')).toBeTruthy();
  });

  test('clicking a row\'s summary calls onSelectLoop with its stableId', () => {
    const onSelectLoop = vi.fn();
    render(<LoopsSection allLoops={allLoops} model={model} nameOf={nameOf} onSelectLoop={onSelectLoop} />);
    fireEvent.click(screen.getByText('R1 · 2 variables'));
    expect(onSelectLoop).toHaveBeenCalledWith('stable-r1');
  });

  test('hovering a row calls onHoverLoop with the loop id, then null on leave', () => {
    const onHoverLoop = vi.fn();
    render(<LoopsSection allLoops={allLoops} model={model} nameOf={nameOf} onHoverLoop={onHoverLoop} />);
    const row = screen.getByText('R1 · 2 variables').closest('div').parentElement;
    fireEvent.mouseEnter(row);
    expect(onHoverLoop).toHaveBeenCalledWith('R1');
    fireEvent.mouseLeave(row);
    expect(onHoverLoop).toHaveBeenCalledWith(null);
  });

  test('shows an empty state when there are no loops at all', () => {
    render(<LoopsSection allLoops={[]} model={model} nameOf={nameOf} />);
    expect(screen.getByText(/No feedback loops detected/)).toBeTruthy();
  });

  describe('first-order stock loop grouping', () => {
    const firstOrderModel = {
      stocks: [{ id: 's3', name: 'Tank' }],
      flows: [{ id: 'f3', name: 'Drain', sourceStockId: 's3', destStockId: null }],
    };
    const withFirstOrder = [
      ...allLoops,
      { id: 'B2', label: 'B2', nodeIds: ['s3', 'f3'], stableId: 'stable-b2', type: 'B' },
    ];

    test('a first-order stock loop is pulled into a collapsed "N first-order stock loops" row, not listed individually', () => {
      render(<LoopsSection allLoops={withFirstOrder} model={firstOrderModel} nameOf={nameOf} />);
      expect(screen.getByText('R1 · 2 variables')).toBeTruthy(); // real loop still shown directly
      expect(screen.queryByText('B2 · 2 variables')).toBeNull(); // grouped away
      expect(screen.getByText('1 first-order stock loop')).toBeTruthy();
    });

    test('expanding the group row reveals the individual first-order loop', () => {
      render(<LoopsSection allLoops={withFirstOrder} model={firstOrderModel} nameOf={nameOf} />);
      fireEvent.click(screen.getByText('1 first-order stock loop'));
      expect(screen.getByText('B2 · 2 variables')).toBeTruthy();
    });

    test('pluralizes correctly for more than one', () => {
      const two = [...withFirstOrder, { id: 'B3', label: 'B3', nodeIds: ['s3', 'f3'], stableId: 'stable-b3', type: 'B' }];
      render(<LoopsSection allLoops={two} model={firstOrderModel} nameOf={nameOf} />);
      expect(screen.getByText('2 first-order stock loops')).toBeTruthy();
    });
  });
});
