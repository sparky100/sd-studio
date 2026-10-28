import { test, expect, vi, beforeAll, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, act, within } from '@testing-library/react';

const canvas = vi.hoisted(() => ({ authoring: null, focus: null }));
vi.mock('@xyflow/react', async importOriginal => {
  const actual = await importOriginal();
  const { createElement } = await import('react');
  return { ...actual, ReactFlow: props => {
    if (props.nodeTypes) canvas.authoring = props; else canvas.focus = props;
    return createElement(actual.ReactFlow, props);
  } };
});
import VisualDesigner from '../../src/ui/visual-designer/VisualDesigner.jsx';

beforeAll(() => {
  global.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
  window.matchMedia = query => ({ matches: false, media: query, addEventListener() {}, removeEventListener() {} });
  Element.prototype.scrollIntoView = () => {};
});
afterEach(() => { cleanup(); localStorage.clear(); });

test('closing Focus restores the authoring viewport, selection and keyboard trigger after exploring another variable', () => {
  const model = {
    id: 'focus-return', stocks: [], flows: [], tableFunctions: [],
    constants: [{ id: 'cost', name: 'Cost', value: 2 }],
    auxiliaries: [{ id: 'total', name: 'Total', equation: 'Cost * 2' }],
    causalLinks: [{ id: 'link', fromId: 'cost', toId: 'total', polarity: '+' }],
    graph: { nodes: { cost: { x: 50, y: 50 }, total: { x: 400, y: 50 } }, structureNodes: {} },
  };
  const onChange = vi.fn();
  localStorage.setItem('sd.viewPrefs.focus-return', JSON.stringify({ visibleTypes: ['stock', 'flow', 'auxiliary', 'constant', 'tableFunction'] }));
  render(<VisualDesigner model={model} onChange={onChange} />);
  const viewport = { x: 120, y: -40, zoom: 0.6 };
  const instance = { getViewport: () => viewport, getZoom: () => 0.6, setViewport: vi.fn(), fitView: vi.fn() };
  act(() => canvas.authoring.onInit(instance));
  act(() => canvas.authoring.onNodeClick({}, { id: 'total' }));
  act(() => canvas.authoring.onNodesChange([{ id: 'total', type: 'select', selected: true }]));
  const trigger = within(screen.getByTestId('design-canvas')).getByRole('button', { name: 'Focus', exact: true });
  trigger.focus();
  fireEvent.click(trigger);
  act(() => canvas.focus.onNodeClick({}, { id: 'cost', data: { kind: 'constant' } }));
  expect(screen.getByDisplayValue('Cost')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Exit dependency view' }));
  expect(screen.getByDisplayValue('Total')).toBeTruthy();
  expect(canvas.authoring.nodes.find(node => node.id === 'total').selected).toBe(true);
  expect(canvas.authoring.nodes.find(node => node.id === 'cost').selected).not.toBe(true);
  expect(instance.setViewport).toHaveBeenCalledWith(viewport);
  expect(document.activeElement).toBe(trigger);
  expect(onChange).not.toHaveBeenCalled();
});
