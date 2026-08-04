import { describe, test, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import InspectorPanel from '../../src/ui/visual-designer/InspectorPanel.jsx';

afterEach(cleanup);

const baseModel = {
  stocks: [{ id: 's1', name: 'Population' }],
  flows: [{ id: 'f1', name: 'births', sourceStockId: null, destStockId: 's1' }],
  auxiliaries: [{ id: 'a1', name: 'birth_rate' }],
  constants: [{ id: 'c1', name: 'total_population' }],
  tableFunctions: [],
  annotations: [],
  causalLinks: [],
  backingLinks: [],
  referenceModes: [],
  evidence: [],
  graph: { nodes: {}, edges: {} },
  experimentDefaults: {},
};

const onChange = vi.fn();

describe('InspectorPanel pattern chips', () => {
  test('shows pattern chips for a flow', () => {
    render(<InspectorPanel selectedId="f1" selectedType="flow" model={baseModel} onChange={onChange} />);
    expect(screen.getByText('Pattern:')).toBeTruthy();
    expect(screen.getByText('Proportional growth/decay')).toBeTruthy();
  });

  test('clicking a pattern chip opens the slot form', () => {
    render(<InspectorPanel selectedId="f1" selectedType="flow" model={baseModel} onChange={onChange} />);
    fireEvent.click(screen.getByText('Proportional growth/decay'));
    expect(screen.getByText('Rate')).toBeTruthy();
    expect(screen.getByText('Quantity')).toBeTruthy();
  });

  test('inserting a pattern updates the equation', () => {
    render(<InspectorPanel selectedId="f1" selectedType="flow" model={baseModel} onChange={onChange} />);
    fireEvent.click(screen.getByText('Proportional growth/decay'));
    fireEvent.click(screen.getByText('Insert'));
    expect(onChange).toHaveBeenCalled();
    const patch = onChange.mock.calls[0][0];
    const flow = patch.flows.find(f => f.id === 'f1');
    expect(flow.equation).toContain('Population');
    expect(flow.equation).toMatch(/total_population|birth_rate/);
  });

  test('does not show pattern chips for a constant', () => {
    render(<InspectorPanel selectedId="c1" selectedType="constant" model={baseModel} onChange={onChange} />);
    expect(screen.queryByText('Pattern:')).toBeNull();
  });
});
