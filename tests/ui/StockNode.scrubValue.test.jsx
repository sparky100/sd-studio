import { describe, test, expect, afterEach } from 'vitest';
import { render, cleanup } from '@testing-library/react';
import { ReactFlowProvider } from '@xyflow/react';
import StockNode from '../../src/ui/visual-designer/nodes/StockNode.jsx';

afterEach(cleanup);

// Same ReactFlowProvider-wrapping rationale as FlowNode.test.jsx (StockNode's
// <Handle>s need a live zustand store from a ReactFlowProvider ancestor).
function renderStockNode(data, selected = false) {
  return render(<ReactFlowProvider><StockNode data={data} selected={selected} /></ReactFlowProvider>);
}

// Regression: StockNode's own live scrub-value badge used a naive
// Math.round(), the same bug class already fixed in VariableExplorer.jsx
// ("Math.round turned every fractional value into 0") and in FlowNode.jsx
// (reported: "the nuclear retirement figure is 0.13" showing as "0").
describe('StockNode — scrub-value badge', () => {
  test('a value above 10 rounds to the nearest whole number', () => {
    const { getByText } = renderStockNode({ name: 'reservoir', scrubValue: 42.7 });
    expect(getByText('43')).toBeTruthy();
  });

  test('a fractional value below 1 keeps its precision instead of rounding to 0', () => {
    const { getByText, queryByText } = renderStockNode({ name: 'reservoir', scrubValue: 0.13 });
    expect(getByText('0.13')).toBeTruthy();
    expect(queryByText('0')).toBeNull();
  });

  test('no badge at all when there is no scrub value', () => {
    const { queryByText } = renderStockNode({ name: 'reservoir' });
    expect(queryByText('0')).toBeNull();
    expect(queryByText('—')).toBeNull();
  });
});
