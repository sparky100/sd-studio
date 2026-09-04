import { describe, test, expect, afterEach } from 'vitest';
import { render, cleanup } from '@testing-library/react';
import { ReactFlowProvider } from '@xyflow/react';
import ConstantNode from '../../src/ui/visual-designer/nodes/ConstantNode.jsx';

afterEach(cleanup);

function renderConstantNode(data, selected = false) {
  return render(<ReactFlowProvider><ConstantNode data={data} selected={selected} /></ReactFlowProvider>);
}

// Regression: a constant's "Display as %" flag (FormsEditor.jsx) was only
// ever honored by ResultsParametersSection.jsx/LiveParameterSliders.jsx —
// the canvas badge (both the full circle and the docked satellite chip)
// showed the raw fraction (e.g. "0.25") instead of "25%".
describe('ConstantNode — percent-flagged badge', () => {
  test('the full-circle badge shows a percent when displayAsPercent is set', () => {
    const { getByText, queryByText } = renderConstantNode({ name: 'discount', value: 0.25, displayAsPercent: true });
    expect(getByText('25%')).toBeTruthy();
    expect(queryByText('0.25')).toBeNull();
  });

  test('the docked chip badge shows a percent too', () => {
    const { getByText } = renderConstantNode({ name: 'discount', value: 0.25, displayAsPercent: true, docked: true });
    expect(getByText('25%')).toBeTruthy();
  });

  test('a non-percent constant is unaffected (still the raw-as-typed badge)', () => {
    const { getByText } = renderConstantNode({ name: 'cap', value: 200 });
    expect(getByText('200')).toBeTruthy();
  });

  test('a subscripted (non-scalar) percent-flagged constant omits the badge line, not "—"', () => {
    const { queryByText } = renderConstantNode({ name: 'discount', value: { North: 0.1, South: 0.2 }, displayAsPercent: true });
    expect(queryByText('—')).toBeNull();
  });
});
