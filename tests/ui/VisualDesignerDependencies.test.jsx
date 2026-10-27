import { describe, test, expect, vi, beforeAll, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, act, waitFor, within } from '@testing-library/react';

const capture = vi.hoisted(() => ({ author: null, dependency: null }));
vi.mock('@xyflow/react', async importOriginal => {
  const actual = await importOriginal();
  const { createElement } = await import('react');
  return { ...actual, ReactFlow: props => {
    capture[props.nodeTypes ? 'author' : 'dependency'] = props;
    return createElement(actual.ReactFlow, props);
  } };
});
import VisualDesigner from '../../src/ui/visual-designer/VisualDesigner.jsx';
import { layoutFocusedDependencies } from '../../src/ui/visual-designer/focusedDependencyLayout.js';
import { buildFocusedDependencyGraph } from '../../src/ui/visual-designer/focusedDependencyGraph.js';

beforeAll(() => {
  global.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
  window.matchMedia = query => ({ matches: false, media: query, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
  Element.prototype.scrollIntoView = () => {};
});
afterEach(() => { cleanup(); localStorage.clear(); capture.author = null; capture.dependency = null; });

const model = {
  id: 'dependency-view-test', stocks: [], flows: [], tableFunctions: [], causalLinks: [],
  auxiliaries: [
    { id: 'target', name: 'Target', equation: 'Input * 2' },
    { id: 'input', name: 'Input', equation: 'Base + 1' },
    { id: 'other', name: 'Other', equation: '1' },
  ], constants: [{ id: 'base', name: 'Base', value: 3 }],
  graph: { nodes: { target: { x: 530, y: 260 }, input: { x: 110, y: 90 }, other: { x: 850, y: 500 }, base: { x: 30, y: 400 } }, edges: [] },
  experimentDefaults: {},
};
function selectTarget() {
  act(() => capture.author.onNodeClick({}, { id: 'target' }));
}
function enter() { selectTarget(); fireEvent.click(screen.getByRole('button', { name: 'Focus dependencies' })); }

describe('Design dependency view', () => {
  test('requires an explicit action and shows only immediate upstream nodes using compact layout', () => {
    render(<VisualDesigner model={model} onChange={vi.fn()} />);
    expect(screen.queryByRole('region', { name: 'Dependency view' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Focus dependencies' })).toBeNull();
    selectTarget();
    expect(screen.queryByRole('region', { name: 'Dependency view' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Focus dependencies' }));
    expect(capture.dependency.nodes.map(n => n.id).sort()).toEqual(['input', 'target']);
    const layout = layoutFocusedDependencies(buildFocusedDependencyGraph(model, 'target'));
    for (const node of capture.dependency.nodes) expect(node.position).toEqual(layout.positions[node.id]);
    expect(capture.dependency.edges.map(e => [e.source, e.target])).toEqual([['input', 'target']]);
  });

  test('node clicks select the existing Inspector without changing the focus target', () => {
    const onSelect = vi.fn();
    render(<VisualDesigner model={model} onChange={vi.fn()} onCanvasNodeSelect={onSelect} />);
    enter();
    const region = screen.getByRole('region', { name: 'Dependency view' });
    fireEvent.click(region.querySelector('.react-flow__node[data-id="input"]'));
    expect(onSelect).toHaveBeenLastCalledWith('input', 'auxiliary');
    expect(screen.getByRole('tab', { name: 'Variable' }).getAttribute('aria-selected')).toBe('true');
    expect(capture.dependency.nodes.find(n => n.id === 'input').selected).toBe(true);
    expect(within(region).getByText('Dependencies of Target')).toBeTruthy();
    expect(capture.dependency.nodes.map(n => n.id).sort()).toEqual(['input', 'target']);
  });

  test('exit restores the authoring canvas and viewport without model or position writes', async () => {
    const onChange = vi.fn();
    const before = JSON.stringify(model);
    render(<VisualDesigner model={model} onChange={onChange} />);
    await waitFor(() => expect(capture.author?.onInit).toBeTruthy());
    const viewport = { x: 123, y: -47, zoom: 0.7 };
    const instance = { getViewport: () => viewport, getZoom: () => viewport.zoom, fitView: vi.fn(), setViewport: vi.fn() };
    await act(async () => capture.author.onInit(instance));
    const positions = capture.author.nodes.map(n => [n.id, n.position]);
    onChange.mockClear();
    enter();
    expect(capture.dependency.nodesDraggable).toBe(false);
    expect(capture.dependency.nodesConnectable).toBe(false);
    expect(capture.dependency.deleteKeyCode).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Exit dependency view' }));
    expect(screen.queryByRole('region', { name: 'Dependency view' })).toBeNull();
    expect(instance.setViewport).toHaveBeenCalledWith(viewport);
    expect(capture.author.nodes.map(n => [n.id, n.position])).toEqual(positions);
    expect(onChange).not.toHaveBeenCalled();
    expect(JSON.stringify(model)).toBe(before);
  });

  test('existing Focus dimming survives entry, Inspector selection, and exit', () => {
    render(<VisualDesigner model={model} onChange={vi.fn()} focusVariableId="target" />);
    const opacity = () => capture.author.nodes.find(n => n.id === 'other').style.opacity;
    expect(opacity()).toBe(0.08);
    enter();
    act(() => capture.dependency.onNodeClick({}, capture.dependency.nodes.find(n => n.id === 'input')));
    fireEvent.click(screen.getByRole('button', { name: 'Exit dependency view' }));
    expect(opacity()).toBe(0.08);
  });

  test('read-only Run diagrams do not offer dependency entry', () => {
    render(<VisualDesigner model={model} readOnly focusVariableId="target" />);
    expect(screen.queryByRole('button', { name: 'Focus dependencies' })).toBeNull();
    expect(screen.queryByRole('region', { name: 'Dependency view' })).toBeNull();
  });
});
