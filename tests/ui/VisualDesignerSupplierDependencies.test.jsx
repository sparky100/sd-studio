import { test, expect, vi, afterEach } from 'vitest';
import { render, fireEvent, screen, act, cleanup, within } from '@testing-library/react';
import { readFileSync } from 'node:fs';
// Real supplier fixture: preserve the temporary-view contract on a large model.
const cap = vi.hoisted(() => ({ author: null, dependency: null }));
vi.mock('@xyflow/react', async original => {
  const actual = await original();
  const { createElement } = await import('react');
  return { ...actual, ReactFlow: props => {
    cap[props.nodeTypes ? 'author' : 'dependency'] = props;
    return createElement(actual.ReactFlow, props);
  } };
});
import VisualDesigner from '../../src/ui/visual-designer/VisualDesigner.jsx';
import { buildFocusedDependencyGraph } from '../../src/ui/visual-designer/focusedDependencyGraph.js';
afterEach(cleanup);
test('supplier model: real Design entry, expansion, Inspector selection, types, collapse, and restoration are read-only', async () => {
  global.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
  window.matchMedia = query => ({ matches: false, media: query, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
  Element.prototype.scrollIntoView = () => {};
  const model = JSON.parse(readFileSync('tests/engine/fixtures/uk-electricity-supplier-gap3.json', 'utf8'));
  const before = JSON.stringify(model);
  const onChange = vi.fn();
  render(<VisualDesigner model={model} onChange={onChange} />);
  const viewport = { x: 100, y: -80, zoom: 0.6 };
  const instance = { getViewport: () => viewport, getZoom: () => viewport.zoom, setViewport: vi.fn(), fitView: vi.fn() };
  await act(async () => cap.author.onInit(instance));
  const positions = cap.author.nodes.map(n => [n.id, n.position]);
  const target = model.auxiliaries.find(v => v.name === 'free_cash');
  act(() => cap.author.onNodeClick({}, { id: target.id }));
  onChange.mockClear();
  fireEvent.click(screen.getByRole('button', { name: 'Focus dependencies' }));
  const graph = buildFocusedDependencyGraph(model, target.id);
  expect(cap.dependency.nodes.map(n => n.id).sort()).toEqual(graph.nodes.map(n => n.id).sort());
  const dependency = graph.nodes.find(n => n.id !== target.id && n.expandable);
  act(() => cap.dependency.onNodeClick({}, cap.dependency.nodes.find(n => n.id === dependency.id)));
  fireEvent.click(within(screen.getByRole('region', { name: 'Dependency view' })).getByRole('button', { name: `Expand ${dependency.name}` }));
  expect(screen.getByText(`Dependencies of ${target.name}`)).toBeTruthy();
  const expanded = buildFocusedDependencyGraph(model, target.id, [dependency.id]);
  expect(cap.dependency.nodes.map(n => n.id).sort()).toEqual(expanded.nodes.map(n => n.id).sort());
  const region = screen.getByRole('region', { name: 'Dependency view' });
  const labels = { stock: 'Stock', flow: 'Flow', auxiliary: 'Auxiliary', constant: 'Constant', tableFunction: 'Table Function' };
  for (const n of expanded.nodes) {
    const element = region.querySelector(`.react-flow__node[data-id="${n.id}"]`);
    expect(within(element).getByText(labels[n.kind])).toBeTruthy();
    expect(element.querySelector('svg')).toBeTruthy();
  }
  fireEvent.click(within(region).getByRole('button', { name: `Collapse ${dependency.name}` }));
  expect(cap.dependency.nodes.map(n => n.id).sort()).toEqual(graph.nodes.map(n => n.id).sort());
  fireEvent.click(screen.getByRole('button', { name: 'Exit dependency view' }));
  expect(instance.setViewport).toHaveBeenCalledWith(viewport);
  expect(cap.author.nodes.map(n => [n.id, n.position])).toEqual(positions);
  expect(onChange).not.toHaveBeenCalled();
  expect(JSON.stringify(model)).toBe(before);
}, 60000);
