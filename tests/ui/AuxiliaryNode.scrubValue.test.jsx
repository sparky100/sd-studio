import { describe, test, expect, afterEach } from 'vitest';
import { render, cleanup } from '@testing-library/react';
import { ReactFlowProvider } from '@xyflow/react';
import AuxiliaryNode from '../../src/ui/visual-designer/nodes/AuxiliaryNode.jsx';

afterEach(cleanup);

// Same ReactFlowProvider-wrapping rationale as FlowNode.test.jsx.
function renderAuxiliaryNode(data, selected = false) {
  return render(<ReactFlowProvider><AuxiliaryNode data={data} selected={selected} /></ReactFlowProvider>);
}

// Regression: same Math.round-loses-fractional-precision bug already
// fixed in VariableExplorer.jsx/FlowNode.jsx/StockNode.jsx.
describe('AuxiliaryNode — scrub-value badge', () => {
  test('a value above 10 rounds to the nearest whole number', () => {
    const { getByText } = renderAuxiliaryNode({ name: 'birth_rate', scrubValue: 42.7 });
    expect(getByText('43')).toBeTruthy();
  });

  test('a fractional value below 1 keeps its precision instead of rounding to 0', () => {
    const { getByText, queryByText } = renderAuxiliaryNode({ name: 'birth_rate', scrubValue: 0.13 });
    expect(getByText('0.13')).toBeTruthy();
    expect(queryByText('0')).toBeNull();
  });
});
