import { describe, test, expect, vi, beforeAll, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, act, waitFor, within } from '@testing-library/react';

const capture = vi.hoisted(() => ({ author: null, dependency: null, authorInstance: null, dependencyInstance: null }));
const exportImage = vi.hoisted(() => vi.fn());
vi.mock('../../src/ui/visual-designer/canvasExport.js', () => ({ getModelImageDataUrl: (...args) => exportImage(...args) }));
vi.mock('@xyflow/react', async importOriginal => {
  const actual = await importOriginal();
  const { createElement } = await import('react');
  return { ...actual, ReactFlow: props => {
    capture[props.nodeTypes ? 'author' : 'dependency'] = props;
    return createElement(actual.ReactFlow, { ...props, onInit: instance => {
      if (props.nodeTypes) capture.authorInstance = instance;
      else {
        instance.setViewport = vi.fn(instance.setViewport);
        capture.dependencyInstance = instance;
      }
      props.onInit?.(instance);
    } });
  } };
});
import VisualDesigner from '../../src/ui/visual-designer/VisualDesigner.jsx';
import { layoutFocusedDependencies } from '../../src/ui/visual-designer/focusedDependencyLayout.js';
import { buildFocusedDependencyGraph, buildFocusedBothGraph, buildFocusedInfluenceIndex, buildFocusedInfluenceGraph } from '../../src/ui/visual-designer/focusedDependencyGraph.js';
import { PALETTES, ThemeProvider } from '../../src/ui/shared/ThemeContext.jsx';

beforeAll(() => {
  global.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
  window.matchMedia = query => ({ matches: false, media: query, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
  Element.prototype.scrollIntoView = () => {};
});
afterEach(() => { cleanup(); localStorage.clear(); capture.author = null; capture.dependency = null; capture.authorInstance = null; capture.dependencyInstance = null; exportImage.mockReset(); });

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
function enterBoth() { selectTarget(); fireEvent.click(within(screen.getByTestId('design-canvas')).getByRole('button', { name: 'Explore connections', exact: true })); }
// The product default is Both; most of these cases exercise one direction, so
// they select Dependencies explicitly after opening.
function enter() { enterBoth(); setDirection('dependencies'); }
function choose(id) {
  act(() => capture.dependency.onNodeClick({}, capture.dependency.nodes.find(node => node.id === id)));
}
const visibleIds = () => capture.dependency.nodes.map(node => node.id).sort();
const branched = { ...model, auxiliaries: [
  { id: 'target', name: 'Target', equation: 'Left + Right' },
  { id: 'left', name: 'Left', equation: 'Shared' },
  { id: 'right', name: 'Right', equation: 'Shared' },
  { id: 'shared', name: 'Shared', equation: 'Deep' },
  { id: 'deep', name: 'Deep', equation: 'Base' },
] };
const downstream = { ...branched, auxiliaries: branched.auxiliaries.map(node => ({ ...node,
  equation: node.id === 'target' ? 'Base' : ['left', 'right'].includes(node.id) ? 'Target' : node.id === 'shared' ? 'Left + Right' : 'Shared',
})) };
function setDirection(direction) {
  fireEvent.change(screen.getByRole('combobox', { name: 'Exploration direction' }), { target: { value: direction } });
}
function setArrangement(arrangeBy) {
  fireEvent.change(screen.getByRole('combobox', { name: 'Arrange by' }), { target: { value: arrangeBy } });
}

describe('Design dependency view', () => {
  test('requires an explicit action and shows only immediate upstream nodes using compact layout', () => {
    render(<VisualDesigner model={model} onChange={vi.fn()} />);
    expect(screen.queryByRole('region', { name: 'Dependency view' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Explore connections', exact: true })).toBeNull();
    selectTarget();
    expect(screen.queryByRole('region', { name: 'Dependency view' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Focus dependencies', exact: true })).toBeNull();
    expect(within(screen.getByTestId('design-canvas')).getAllByRole('button', { name: 'Explore connections', exact: true })).toHaveLength(1);
    fireEvent.click(within(screen.getByTestId('design-canvas')).getByRole('button', { name: 'Explore connections', exact: true }));
    setDirection('dependencies');
    expect(screen.getByRole('combobox', { name: 'Arrange by' }).value).toBe('alphabetical');
    expect(capture.dependency.nodes.map(n => n.id).sort()).toEqual(['input', 'target']);
    const layout = layoutFocusedDependencies(buildFocusedDependencyGraph(model, 'target'));
    for (const node of capture.dependency.nodes) expect(node.position).toEqual(layout.positions[node.id]);
    expect(capture.dependency.edges.map(e => [e.source, e.target])).toEqual([['input', 'target']]);
  });

  test('opens a variable on Both: dependencies left, influences right', () => {
    render(<VisualDesigner model={downstream} onChange={vi.fn()} />);
    enterBoth();
    expect(screen.getByRole('combobox', { name: 'Exploration direction' }).value).toBe('both');
    expect(screen.getByTitle('Dependencies and influences of Target')).toBeTruthy();
    expect(visibleIds()).toEqual(['base', 'left', 'right', 'target']);
    expect(capture.dependency.nodes.find(node => node.id === 'base').position.x).toBeLessThan(0);
    expect(capture.dependency.nodes.find(node => node.id === 'left').position.x).toBeGreaterThan(0);
    expect(capture.dependency.nodes.find(node => node.id === 'right').position.x).toBeGreaterThan(0);
  });

  test('expanding a right-side node grows influences away from the target', async () => {
    render(<VisualDesigner model={downstream} onChange={vi.fn()} />);
    enterBoth();
    fireEvent.click(await screen.findByLabelText('Expand influences of Left'));
    expect(visibleIds()).toEqual(['base', 'left', 'right', 'shared', 'target']);
    expect(capture.dependency.nodes.find(node => node.id === 'shared').position.x).toBeGreaterThan(0);
  });

  test('a variable that both feeds and reads the target sits in a row below it', () => {
    const cyclic = { ...model, auxiliaries: [
      { id: 'target', name: 'Target', equation: 'Input' },
      { id: 'input', name: 'Input', equation: 'Target' },
      { id: 'other', name: 'Other', equation: '1' },
    ] };
    render(<VisualDesigner model={cyclic} onChange={vi.fn()} />);
    enterBoth();
    expect(visibleIds()).toEqual(['input', 'target']);
    expect(capture.dependency.nodes.find(node => node.id === 'input').position.y)
      .toBeGreaterThan(capture.dependency.nodes.find(node => node.id === 'target').position.y);
    expect(screen.getByLabelText('Expand dependencies and influences of Input')).toBeTruthy();
    // Its two links with the target are a lens between the boxes, not loops
    // round the target's sides (which crossed when there were two partners).
    const links = capture.dependency.edges.filter(edge => [edge.source, edge.target].includes('input'));
    expect(links).toHaveLength(2);
    expect(links.every(edge => edge.type === 'feedbackLens')).toBe(true);
    const input = capture.dependency.nodes.find(node => node.id === 'input');
    expect([input.sourcePosition, input.targetPosition]).toEqual(['right', 'left']);
  });

  test('Inspector separates Locate, Explore connections and Highlight neighbours', () => {
    render(<VisualDesigner model={downstream} onChange={vi.fn()} />);
    selectTarget();
    const inspector = screen.getByRole('tabpanel', { name: 'Variable inspector' });
    fireEvent.click(within(inspector).getByRole('button', { name: 'Locate' }));
    expect(screen.queryByRole('region', { name: 'Dependency view' })).toBeNull();
    fireEvent.click(within(inspector).getByRole('button', { name: 'Explore connections' }));
    expect(screen.getByRole('region', { name: 'Dependency view' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Exit dependency view' }));
    fireEvent.click(within(inspector).getByRole('button', { name: 'More' }));
    const menu = screen.getByRole('menu');
    expect(within(menu).getByRole('menuitem', { name: 'Highlight neighbours' })).toBeTruthy();
    expect(within(menu).queryByRole('menuitem', { name: 'Locate on canvas' })).toBeNull();
    expect(within(menu).queryByRole('menuitem', { name: 'Explore connections' })).toBeNull();
    expect(within(menu).queryByRole('menuitem', { name: 'Focus' })).toBeNull();
    fireEvent.click(within(menu).getByRole('menuitem', { name: 'Highlight neighbours' }));
    expect(screen.getByTitle('Clear focus')).toBeTruthy();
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
    expect(within(region).getByTitle('Dependencies of Target')).toBeTruthy();
    expect(capture.dependency.nodes.map(n => n.id).sort()).toEqual(['input', 'target']);
  });

  test.each([
    ['stock', 'stock', 'Amount'], ['flow', 'flow', 'Rate'], ['target', 'auxiliary', 'Target'],
    ['base', 'constant', 'Base'], ['curve', 'tableFunction', 'Curve'], ['ghost:alias', 'stock', 'Amount'],
  ])('context-menu Focus opens the same explorer for %s and restores the canvas', async (nodeId, kind, name) => {
    const typed = { ...model,
      stocks: [{ id: 'stock', name: 'Amount', initialEquation: 'Base' }],
      flows: [{ id: 'flow', name: 'Rate', equation: 'Amount', destStockId: 'stock' }],
      tableFunctions: [{ id: 'curve', name: 'Curve', xyData: [[0, 0], [1, 1]] }],
      graph: { ...model.graph, ghosts: [{ id: 'alias', variableId: 'stock', x: 700, y: 250 }] },
    };
    const onChange = vi.fn(), onSelect = vi.fn();
    const before = JSON.stringify(typed);
    const { container } = render(<VisualDesigner model={typed} onChange={onChange} onCanvasNodeSelect={onSelect} />);
    await waitFor(() => expect(capture.authorInstance).toBeTruthy());
    const author = capture.authorInstance;
    const viewport = { x: 91, y: -37, zoom: 0.64 };
    vi.spyOn(author, 'getViewport').mockReturnValue(viewport);
    vi.spyOn(author, 'setViewport');
    selectTarget();
    onSelect.mockClear();
    const positions = capture.author.nodes.map(node => [node.id, node.position]);
    const node = container.querySelector(`.react-flow__node[data-id="${nodeId}"]`);
    if (node) fireEvent.contextMenu(node);
    else act(() => capture.author.onNodeContextMenu({ preventDefault() {}, clientX: 20, clientY: 20 }, { id: nodeId }));
    const menu = screen.getByRole('menu');
    expect(within(menu).getAllByRole('menuitem', { name: 'Explore connections', exact: true })).toHaveLength(1);
    expect(within(menu).queryByRole('menuitem', { name: 'Focus full chain' })).toBeNull();
    expect(within(menu).getByRole('menuitem', { name: 'Add causal link…' })).toBeTruthy();
    expect(within(menu).getByRole('menuitem', { name: nodeId.startsWith('ghost:') ? 'Delete ghost' : 'Delete', exact: true })).toBeTruthy();
    fireEvent.click(within(menu).getByRole('menuitem', { name: 'Explore connections', exact: true }));
    const targetId = nodeId === 'ghost:alias' ? 'stock' : nodeId;
    expect(screen.getByTitle(`Dependencies and influences of ${name}`)).toBeTruthy();
    expect(screen.getByRole('combobox', { name: 'Arrange by' }).value).toBe(kind === 'stock' ? 'relationship' : 'alphabetical');
    expect(screen.queryByRole('menu')).toBeNull();
    expect(capture.dependency.nodes.find(node => node.id === targetId)?.selected).toBe(true);
    if (targetId !== 'target') expect(onSelect).toHaveBeenLastCalledWith(targetId, kind);
    expect(capture.dependency.nodes.map(node => node.id).sort()).toEqual(buildFocusedBothGraph(typed, targetId, [], { index: buildFocusedInfluenceIndex(typed) }).nodes.map(node => node.id).sort());
    setDirection('influences');
    expect(screen.getByRole('combobox', { name: 'Arrange by' }).value).toBe('sub-model');
    expect(screen.getByTitle(`Influences of ${name}`)).toBeTruthy();
    expect(capture.dependency.nodes.map(node => node.id).sort()).toEqual(buildFocusedInfluenceGraph(buildFocusedInfluenceIndex(typed), targetId).nodes.map(node => node.id).sort());
    fireEvent.click(screen.getByRole('button', { name: 'Exit dependency view' }));
    expect(author.setViewport).toHaveBeenCalledWith(viewport);
    expect(capture.author.nodes.map(node => [node.id, node.position])).toEqual(positions);
    expect(onChange).not.toHaveBeenCalled();
    expect(JSON.stringify(typed)).toBe(before);
  });

  test('non-variable context menus do not offer an unusable Focus action', () => {
    render(<VisualDesigner model={{ ...model, subModels: [{ id: 'group', name: 'Group' }] }} onChange={vi.fn()} />);
    act(() => capture.author.onNodeContextMenu({ preventDefault() {}, clientX: 20, clientY: 20 }, { id: 'subModel:group' }));
    const menu = screen.getByRole('menu');
    expect(within(menu).queryByRole('menuitem', { name: /Focus/ })).toBeNull();
    expect(within(menu).getByRole('menuitem', { name: 'Add causal link…' })).toBeTruthy();
    expect(within(menu).getByRole('menuitem', { name: 'Ungroup & delete sub-model' })).toBeTruthy();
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
    choose('input');
    fireEvent.click(within(screen.getByRole('region', { name: 'Dependency view' })).getByRole('button', { name: 'Expand Input' }));
    fireEvent.click(screen.getByRole('button', { name: 'Refocus on Input' }));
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
    expect(screen.queryByRole('button', { name: 'Explore connections', exact: true })).toBeNull();
    expect(screen.queryByRole('region', { name: 'Dependency view' })).toBeNull();
  });

  test('expands only the selected immediate inputs and recalculates compact layout', () => {
    render(<VisualDesigner model={branched} onChange={vi.fn()} />);
    enter();
    choose('left');
    fireEvent.click(within(screen.getByRole('region', { name: 'Dependency view' })).getByRole('button', { name: 'Expand Left' }));
    expect(visibleIds()).toEqual(['left', 'right', 'shared', 'target']);
    const layout = layoutFocusedDependencies(buildFocusedDependencyGraph(branched, 'target', ['left']));
    for (const node of capture.dependency.nodes) expect(node.position).toEqual(layout.positions[node.id]);
    expect(screen.getByTitle('Dependencies of Target')).toBeTruthy();
  });

  test('collapse preserves shared expanded dependencies until the last branch is removed', () => {
    render(<VisualDesigner model={branched} onChange={vi.fn()} />);
    enter();
    for (const [id, name] of [['left', 'Left'], ['right', 'Right'], ['shared', 'Shared']]) {
      choose(id); fireEvent.click(within(screen.getByRole('region', { name: 'Dependency view' })).getByRole('button', { name: `Expand ${name}` }));
    }
    choose('left'); fireEvent.click(within(screen.getByRole('region', { name: 'Dependency view' })).getByRole('button', { name: 'Collapse Left' }));
    expect(visibleIds()).toContain('deep');
    choose('right'); fireEvent.click(within(screen.getByRole('region', { name: 'Dependency view' })).getByRole('button', { name: 'Collapse Right' }));
    expect(visibleIds()).toEqual(['left', 'right', 'target']);
    choose('left'); fireEvent.click(within(screen.getByRole('region', { name: 'Dependency view' })).getByRole('button', { name: 'Expand Left' }));
    expect(visibleIds()).toEqual(['left', 'right', 'shared', 'target']);
  });

  test('explicit refocus resets expansions, while node selection keeps the target', () => {
    render(<VisualDesigner model={branched} onChange={vi.fn()} />);
    enter();
    choose('left'); fireEvent.click(within(screen.getByRole('region', { name: 'Dependency view' })).getByRole('button', { name: 'Expand Left' }));
    choose('shared'); fireEvent.click(within(screen.getByRole('region', { name: 'Dependency view' })).getByRole('button', { name: 'Expand Shared' }));
    expect(visibleIds()).toContain('deep');
    choose('left');
    expect(screen.getByTitle('Dependencies of Target')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Refocus on Left' }));
    expect(screen.getByRole('combobox', { name: 'Exploration direction' }).value).toBe('both');
    setDirection('dependencies');
    expect(screen.getByTitle('Dependencies of Left')).toBeTruthy();
    expect(visibleIds()).toEqual(['left', 'shared']);
    choose('shared');
    expect(within(screen.getByRole('region', { name: 'Dependency view' })).getByRole('button', { name: 'Expand Shared' })).toBeTruthy();
  });

  test('inline expansion controls reveal and collapse inputs without selecting or refocusing', async () => {
    const onSelect = vi.fn();
    render(<VisualDesigner model={model} onChange={vi.fn()} onCanvasNodeSelect={onSelect} />);
    enter();
    onSelect.mockClear();
    const region = screen.getByRole('region', { name: 'Dependency view' });
    // jsdom cannot measure Flow nodes; their labels remain queryable while hidden.
    const expand = await within(region).findByLabelText('Expand dependencies of Input');
    expect(expand.textContent).toBe('+');
    expect(expand.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(expand);
    expect(visibleIds()).toEqual(['base', 'input', 'target']);
    expect(capture.dependency.nodes.find(node => node.id === 'target').selected).toBe(true);
    expect(onSelect).not.toHaveBeenCalled();
    expect(region.querySelector('[data-id="base"] button')).toBeNull();
    expect(region.querySelector('[data-id="target"] button')).toBeNull();
    const collapse = within(region).getByLabelText('Collapse dependencies of Input');
    expect(collapse.textContent).toBe('−');
    expect(collapse.getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(collapse);
    expect(visibleIds()).toEqual(['input', 'target']);
    expect(screen.getByTitle('Dependencies of Target')).toBeTruthy();
  });

  test('Back restores expansions, selection and viewport through multiple focuses, and Exit clears history', async () => {
    const onChange = vi.fn();
    render(<VisualDesigner model={branched} onChange={onChange} />);
    enter();
    setArrangement('sub-model');
    expect(screen.queryByRole('button', { name: '← Back' })).toBeNull();
    fireEvent.click(await screen.findByLabelText('Expand dependencies of Left'));
    fireEvent.click(await screen.findByLabelText('Expand dependencies of Shared'));
    choose('left');
    const viewport = { x: 123, y: -45, zoom: 0.73 };
    await act(async () => capture.dependency.onInit({ getViewport: () => viewport, fitView: vi.fn(), setViewport: vi.fn() }));
    fireEvent.click(screen.getByRole('button', { name: 'Refocus on Left' }));
    setDirection('dependencies');
    expect(visibleIds()).toEqual(['left', 'shared']);
    expect(screen.getByRole('combobox', { name: 'Arrange by' }).value).toBe('alphabetical');
    setArrangement('relationship');
    fireEvent.click(await screen.findByLabelText('Expand dependencies of Shared'));
    choose('shared');
    fireEvent.click(screen.getByRole('button', { name: 'Refocus on Shared' }));
    setDirection('dependencies');
    fireEvent.click(screen.getByRole('button', { name: '← Back' }));
    expect(screen.getByTitle('Dependencies and influences of Left')).toBeTruthy();
    expect(screen.getByRole('combobox', { name: 'Arrange by' }).value).toBe('relationship');
    expect(visibleIds()).toEqual(['deep', 'left', 'shared', 'target']);
    expect(capture.dependency.nodes.find(node => node.id === 'shared').selected).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: '← Back' }));
    expect(screen.getByTitle('Dependencies and influences of Target')).toBeTruthy();
    expect(screen.getByRole('combobox', { name: 'Arrange by' }).value).toBe('sub-model');
    expect(capture.dependency.nodes.map(node => node.id).sort()).toEqual(['deep', 'left', 'right', 'shared', 'target']);
    expect(capture.dependency.nodes.find(node => node.id === 'left').selected).toBe(true);
    expect(capture.dependency.fitView).toBe(false);
    await waitFor(() => expect(capture.dependencyInstance.setViewport).toHaveBeenCalledWith(viewport));
    expect(screen.queryByRole('button', { name: '← Back' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Refocus on Left' }));
    expect(screen.getByRole('button', { name: '← Back' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Exit dependency view' }));
    enter();
    expect(screen.queryByRole('button', { name: '← Back' })).toBeNull();
    expect(visibleIds()).toEqual(['left', 'right', 'target']);
    expect(onChange).not.toHaveBeenCalled();
  });

  test('Back skips deleted targets and rebuilds saved expansions against the current model', async () => {
    const onChange = vi.fn();
    const { rerender } = render(<VisualDesigner model={branched} onChange={onChange} />);
    enter();
    fireEvent.click(await screen.findByLabelText('Expand dependencies of Left'));
    choose('left'); fireEvent.click(screen.getByRole('button', { name: 'Refocus on Left' }));
    choose('shared'); fireEvent.click(screen.getByRole('button', { name: 'Refocus on Shared' }));
    const edited = { ...branched, auxiliaries: branched.auxiliaries.filter(node => node.id !== 'left').map(node =>
      node.id === 'target' ? { ...node, equation: 'Right + Base' } : node) };
    rerender(<VisualDesigner model={edited} onChange={onChange} />);
    fireEvent.click(screen.getByRole('button', { name: '← Back' }));
    expect(screen.getByTitle('Dependencies and influences of Target')).toBeTruthy();
    expect(visibleIds()).toEqual(['base', 'right', 'target']);
    expect(capture.dependency.nodes.find(node => node.id === 'target').selected).toBe(true);
    expect(screen.queryByRole('button', { name: '← Back' })).toBeNull();
  });

  test('equation refresh retains reachable expanded branches and removes obsolete dependencies', () => {
    const { rerender } = render(<VisualDesigner model={branched} onChange={vi.fn()} />);
    enter();
    choose('left'); fireEvent.click(within(screen.getByRole('region', { name: 'Dependency view' })).getByRole('button', { name: 'Expand Left' }));
    choose('shared'); fireEvent.click(within(screen.getByRole('region', { name: 'Dependency view' })).getByRole('button', { name: 'Expand Shared' }));
    const edited = { ...branched, auxiliaries: branched.auxiliaries.map(node =>
      node.id === 'shared' ? { ...node, equation: 'Base' } : node) };
    rerender(<VisualDesigner model={edited} onChange={vi.fn()} />);
    expect(visibleIds()).toEqual(['base', 'left', 'right', 'shared', 'target']);
    choose('shared');
    expect(within(screen.getByRole('region', { name: 'Dependency view' })).getByRole('button', { name: 'Collapse Shared' })).toBeTruthy();
    const layout = layoutFocusedDependencies(buildFocusedDependencyGraph(edited, 'target', ['left', 'shared']));
    for (const node of capture.dependency.nodes) expect(node.position).toEqual(layout.positions[node.id]);
  });

  test('stock-flow relationship refresh removes the old inflow and adds the new inflow', () => {
    const stockModel = { ...model,
      auxiliaries: [{ id: 'target', name: 'Target', equation: 'Stock' }],
      stocks: [{ id: 'stock', name: 'Stock', initialEquation: '0' }],
      flows: [{ id: 'old', name: 'Old', equation: '1', destStockId: 'stock' },
        { id: 'new', name: 'New', equation: '1' }],
    };
    const { rerender } = render(<VisualDesigner model={stockModel} onChange={vi.fn()} />);
    enter(); choose('stock'); fireEvent.click(within(screen.getByRole('region', { name: 'Dependency view' })).getByRole('button', { name: 'Expand Stock' }));
    expect(visibleIds()).toEqual(['old', 'stock', 'target']);
    const edited = { ...stockModel, flows: stockModel.flows.map(flow => ({ ...flow, destStockId: flow.id === 'new' ? 'stock' : null })) };
    rerender(<VisualDesigner model={edited} onChange={vi.fn()} />);
    expect(visibleIds()).toEqual(['new', 'stock', 'target']);
    expect(capture.dependency.edges.find(edge => edge.source === 'new')).toMatchObject({ target: 'stock', contributionSign: 1 });
  });

  test('equation refresh forgets unreachable expansions rather than reopening them later', () => {
    const onChange = vi.fn();
    const { rerender } = render(<VisualDesigner model={branched} onChange={onChange} />);
    enter();
    choose('left'); fireEvent.click(within(screen.getByRole('region', { name: 'Dependency view' })).getByRole('button', { name: 'Expand Left' }));
    choose('shared'); fireEvent.click(within(screen.getByRole('region', { name: 'Dependency view' })).getByRole('button', { name: 'Expand Shared' }));
    const edited = { ...branched, auxiliaries: branched.auxiliaries.map(node =>
      node.id === 'left' ? { ...node, equation: '1' } : node) };
    rerender(<VisualDesigner model={edited} onChange={onChange} />);
    expect(visibleIds()).toEqual(['left', 'right', 'target']);
    rerender(<VisualDesigner model={branched} onChange={onChange} />);
    choose('left');
    expect(within(screen.getByRole('region', { name: 'Dependency view' })).getByRole('button', { name: 'Expand Left' })).toBeTruthy();
    expect(visibleIds()).toEqual(['left', 'right', 'target']);
  });

  test.each([
    ['dark', PALETTES.dark], ['light', PALETTES.light], ['high-contrast-dark', PALETTES.highContrastDark],
  ])('every variable type keeps its icon and Design colours in %s, including expanded dependencies and selection', (themeId, palette) => {
    const typed = { ...model,
      stocks: [{ id: 'stock', name: 'Amount', initialEquation: '0' }],
      flows: [{ id: 'flow', name: 'Rate', equation: '1' }],
      auxiliaries: [{ id: 'target', name: 'Target', equation: 'Amount + Rate + Input' },
        { id: 'input', name: 'Input', equation: 'Base + Curve' }],
      tableFunctions: [{ id: 'curve', name: 'Curve', xyData: [[0, 0], [1, 1]] }],
    };
    render(<ThemeProvider themeId={themeId}><VisualDesigner model={typed} onChange={vi.fn()} /></ThemeProvider>);
    enter(); choose('input');
    fireEvent.click(within(screen.getByRole('region', { name: 'Dependency view' })).getByRole('button', { name: 'Expand Input' }));
    const region = screen.getByRole('region', { name: 'Dependency view' });
    for (const [id, name, type, colorKey] of [
      ['stock', 'Amount', 'Stock', 'sdStock'], ['flow', 'Rate', 'Flow', 'sdFlow'], ['input', 'Input', 'Auxiliary', 'sdAux'],
      ['base', 'Base', 'Constant', 'sdConstant'], ['curve', 'Curve', 'Table Function', 'sdTable'],
    ]) {
      const node = region.querySelector(`.react-flow__node[data-id="${id}"]`);
      expect(within(node).getByText(type)).toBeTruthy();
      expect(within(node).getByText(name).tagName).toBe('STRONG');
      expect(node.querySelector('svg')).toBeTruthy();
      if (id !== 'input') expect(node.querySelector('button')).toBeNull();
      const colors = palette[colorKey];
      const rendered = capture.dependency.nodes.find(node => node.id === id);
      expect(rendered.style.background).toBe(colors.fill);
      expect(rendered.style.borderColor).toBe(colors.border);
      expect(rendered.style.color).toBe(palette.text);
      const styled = rendered.data.label.props.children.find(child => child?.props?.style?.color);
      expect(styled.props.style.color).toBe(colors.text);
      // Selection keeps the type fill/border and uses Design's visible ring.
      choose(id);
      expect(node.classList.contains('selected')).toBe(true);
      expect(node.style.getPropertyValue('--xy-node-boxshadow-selected')).toBe(`0 0 0 2px ${colors.border}, 0 0 12px ${colors.border}44`);
      expect(capture.dependency.nodes.find(node => node.id === id).style).toEqual(rendered.style);
    }
    choose('target');
    const target = region.querySelector('.react-flow__node[data-id="target"]');
    expect(target.classList.contains('selected')).toBe(true);
    expect(target.style.getPropertyValue('--xy-node-boxshadow-selected')).toContain(palette.sdAux.border);
    expect(screen.getByTitle('Dependencies of Target')).toBeTruthy();
  });

  test('feedback cycles are marked, finite, and removable by collapse', () => {
    const cyclic = { ...model, auxiliaries: [
      { id: 'target', name: 'Target', equation: 'A' },
      { id: 'a', name: 'A', equation: 'B' },
      { id: 'b', name: 'B', equation: 'A' },
    ] };
    render(<VisualDesigner model={cyclic} onChange={vi.fn()} />);
    enter(); choose('a'); fireEvent.click(within(screen.getByRole('region', { name: 'Dependency view' })).getByRole('button', { name: 'Expand A' }));
    choose('b'); fireEvent.click(within(screen.getByRole('region', { name: 'Dependency view' })).getByRole('button', { name: 'Expand B' }));
    expect(visibleIds()).toEqual(['a', 'b', 'target']);
    expect(capture.dependency.edges.filter(edge => edge.cycle)).toHaveLength(2);
    expect(capture.dependency.edges.filter(edge => edge.cycle).every(edge => edge.label.includes('feedback') && edge.style.strokeDasharray)).toBe(true);
    expect(screen.getByLabelText(/Dashed edges show feedback/)).toBeTruthy();
    choose('a'); fireEvent.click(within(screen.getByRole('region', { name: 'Dependency view' })).getByRole('button', { name: 'Collapse A' }));
    expect(visibleIds()).toEqual(['a', 'target']);
    expect(capture.dependency.edges.some(edge => edge.cycle)).toBe(false);
    fireEvent.click(within(screen.getByRole('region', { name: 'Dependency view' })).getByRole('button', { name: 'Expand A' }));
    choose('b'); expect(within(screen.getByRole('region', { name: 'Dependency view' })).getByRole('button', { name: 'Expand B' })).toBeTruthy();
  });

  test('Influences starts one level downstream and supports inline expansion, shared branches, collapse and Inspector selection', async () => {
    const onChange = vi.fn(), onSelect = vi.fn();
    const before = JSON.stringify(downstream);
    render(<VisualDesigner model={downstream} onChange={onChange} onCanvasNodeSelect={onSelect} />);
    enter();
    expect(screen.getByRole('combobox', { name: 'Exploration direction' }).value).toBe('dependencies');
    expect(visibleIds()).toEqual(['base', 'target']);
    setDirection('influences');
    expect(screen.getByTitle('Influences of Target')).toBeTruthy();
    expect(visibleIds()).toEqual(['left', 'right', 'target']);
    expect(capture.dependency.edges.map(edge => [edge.source, edge.target]).sort()).toEqual([['target', 'left'], ['target', 'right']]);
    const layout = layoutFocusedDependencies(buildFocusedInfluenceGraph(buildFocusedInfluenceIndex(downstream), 'target'));
    for (const node of capture.dependency.nodes) expect(node.position).toEqual(layout.positions[node.id]);
    onSelect.mockClear();
    fireEvent.click(await screen.findByLabelText('Expand influences of Left'));
    expect(visibleIds()).toEqual(['left', 'right', 'shared', 'target']);
    expect(onSelect).not.toHaveBeenCalled();
    fireEvent.click(await screen.findByLabelText('Expand influences of Right'));
    fireEvent.click(await screen.findByLabelText('Expand influences of Shared'));
    expect(visibleIds()).toEqual(['deep', 'left', 'right', 'shared', 'target']);
    choose('shared');
    expect(onSelect).toHaveBeenLastCalledWith('shared', 'auxiliary');
    expect(screen.getByRole('tab', { name: 'Variable' }).getAttribute('aria-selected')).toBe('true');
    choose('left'); fireEvent.click(within(screen.getByRole('region', { name: 'Dependency view' })).getByRole('button', { name: 'Collapse Left' }));
    expect(visibleIds()).toContain('deep');
    choose('right'); fireEvent.click(within(screen.getByRole('region', { name: 'Dependency view' })).getByRole('button', { name: 'Collapse Right' }));
    expect(visibleIds()).toEqual(['left', 'right', 'target']);
    fireEvent.click(await screen.findByLabelText('Expand influences of Left'));
    expect(visibleIds()).toEqual(['left', 'right', 'shared', 'target']);
    choose('shared'); fireEvent.click(screen.getByRole('button', { name: 'Refocus on Shared' }));
    setDirection('influences');
    expect(screen.getByTitle('Influences of Shared')).toBeTruthy();
    expect(visibleIds()).toEqual(['deep', 'shared']);
    fireEvent.click(screen.getByRole('button', { name: '← Back' }));
    expect(screen.getByTitle('Dependencies and influences of Target')).toBeTruthy();
    expect(visibleIds()).toEqual(['base', 'left', 'right', 'shared', 'target']);
    expect(capture.dependency.nodes.find(node => node.id === 'shared').selected).toBe(true);
    expect(onChange).not.toHaveBeenCalled();
    expect(JSON.stringify(downstream)).toBe(before);
  });

  test('switching direction resets branches around the same target; Back restores each focus direction and viewport', async () => {
    const onChange = vi.fn();
    render(<VisualDesigner model={model} onChange={onChange} />);
    const authorViewport = { x: 90, y: -60, zoom: 0.5 };
    await waitFor(() => expect(capture.authorInstance).toBeTruthy());
    const author = capture.authorInstance;
    vi.spyOn(author, 'getViewport').mockReturnValue(authorViewport);
    vi.spyOn(author, 'setViewport');
    enter(); choose('input');
    fireEvent.click(within(screen.getByRole('region', { name: 'Dependency view' })).getByRole('button', { name: 'Expand Input' }));
    fireEvent.click(screen.getByRole('button', { name: 'Refocus on Input' }));
    const oldInstance = capture.dependencyInstance;
    setDirection('influences');
    expect(screen.getByTitle('Influences of Input')).toBeTruthy();
    expect(visibleIds()).toEqual(['input', 'target']);
    const viewport = { x: -28, y: 45, zoom: 0.8 };
    await waitFor(() => expect(capture.dependencyInstance).not.toBe(oldInstance));
    vi.spyOn(capture.dependencyInstance, 'getViewport').mockReturnValue(viewport);
    choose('target'); fireEvent.click(screen.getByRole('button', { name: 'Refocus on Target' }));
    setDirection('influences');
    expect(screen.getByTitle('Influences of Target')).toBeTruthy();
    expect(visibleIds()).toEqual(['target']);
    setDirection('dependencies');
    expect(screen.getByTitle('Dependencies of Target')).toBeTruthy();
    expect(visibleIds()).toEqual(['input', 'target']);
    choose('input'); fireEvent.click(within(screen.getByRole('region', { name: 'Dependency view' })).getByRole('button', { name: 'Expand Input' }));
    setDirection('influences'); setDirection('dependencies');
    expect(visibleIds()).toEqual(['input', 'target']);
    fireEvent.click(screen.getByRole('button', { name: '← Back' }));
    expect(screen.getByTitle('Dependencies and influences of Input')).toBeTruthy();
    expect(screen.getByRole('combobox', { name: 'Exploration direction' }).value).toBe('both');
    await waitFor(() => expect(capture.dependencyInstance.setViewport).toHaveBeenCalledWith(viewport));
    fireEvent.click(screen.getByRole('button', { name: '← Back' }));
    expect(screen.getByTitle('Dependencies and influences of Target')).toBeTruthy();
    expect(visibleIds()).toEqual(['base', 'input', 'target']);
    fireEvent.click(screen.getByRole('button', { name: 'Exit dependency view' }));
    expect(author.setViewport).toHaveBeenCalledWith(authorViewport);
    enter();
    expect(screen.getByRole('combobox', { name: 'Exploration direction' }).value).toBe('dependencies');
    expect(onChange).not.toHaveBeenCalled();
  });

  test('Influences marks feedback and reacts to equation edits without following manual causal links', async () => {
    const cyclic = { ...model, auxiliaries: [
      { id: 'target', name: 'Target', equation: 'Input' }, { id: 'input', name: 'Input', equation: 'Target' },
      { id: 'other', name: 'Other', equation: '1' },
    ], causalLinks: [{ id: 'manual', fromId: 'target', toId: 'other', polarity: '+' }] };
    const { rerender } = render(<VisualDesigner model={cyclic} onChange={vi.fn()} />);
    enter(); setDirection('influences');
    expect(visibleIds()).toEqual(['input', 'target']);
    fireEvent.click(await screen.findByLabelText('Expand influences of Input'));
    expect(capture.dependency.edges).toHaveLength(2);
    expect(capture.dependency.edges.every(edge => edge.cycle && edge.style.strokeDasharray)).toBe(true);
    expect(screen.getByLabelText(/Dashed edges show feedback/)).toBeTruthy();
    const edited = { ...cyclic, auxiliaries: cyclic.auxiliaries.map(node => node.id === 'input' ? { ...node, equation: '1' } : node) };
    rerender(<VisualDesigner model={edited} onChange={vi.fn()} />);
    expect(visibleIds()).toEqual(['target']);
    expect(capture.dependency.edges).toEqual([]);
    expect(screen.queryByLabelText(/Dashed edges show feedback/)).toBeNull();
  });

  test.each(['dependencies', 'influences'])('%s arrangement preserves selection, expanded branches, colours and relationships', async direction => {
    const source = direction === 'influences' ? downstream : branched;
    const grouped = { ...source, subModels: [{ id: 'z', name: 'Zulu group' }, { id: 'a', name: 'Alpha group' }],
      auxiliaries: source.auxiliaries.map(node => ({ ...node, subModelId: node.id === 'left' ? 'z' : 'a' })) };
    const onChange = vi.fn(), onSelect = vi.fn();
    const before = JSON.stringify(grouped);
    const { rerender } = render(<VisualDesigner model={grouped} onChange={onChange} onCanvasNodeSelect={onSelect} />);
    enter();
    if (direction === 'influences') setDirection(direction);
    expect(screen.getByRole('combobox', { name: 'Arrange by' }).value).toBe(direction === 'influences' ? 'sub-model' : 'alphabetical');
    expect(within(screen.getByRole('combobox', { name: 'Arrange by' })).getAllByRole('option').map(option => option.textContent)).toEqual([
      'By relationship', 'By sub-model', 'Alphabetical',
    ]);
    fireEvent.click(await screen.findByLabelText(`Expand ${direction} of Left`));
    choose('left');
    const ids = visibleIds(), edges = capture.dependency.edges;
    const styles = capture.dependency.nodes.map(node => [node.id, node.style]);
    onSelect.mockClear();
    const graph = direction === 'influences' ? buildFocusedInfluenceGraph(buildFocusedInfluenceIndex(grouped), 'target', ['left'])
      : buildFocusedDependencyGraph(grouped, 'target', ['left']);
    for (const arrangeBy of ['relationship', 'sub-model', 'alphabetical']) {
      setArrangement(arrangeBy);
      expect(visibleIds()).toEqual(ids);
      expect(capture.dependency.edges).toBe(edges);
      expect(capture.dependency.nodes.map(node => [node.id, node.style])).toEqual(styles);
      expect(capture.dependency.nodes.find(node => node.id === 'left').selected).toBe(true);
      expect(screen.getByTitle(`${direction === 'influences' ? 'Influences' : 'Dependencies'} of Target`)).toBeTruthy();
      const positions = Object.fromEntries(capture.dependency.nodes.map(node => [node.id, node.position]));
      expect(positions).toEqual(layoutFocusedDependencies(graph, { arrangeBy, model: grouped }).positions);
      expect(positions.left.y < positions.right.y).toBe(arrangeBy !== 'sub-model');
    }
    setArrangement('sub-model');
    fireEvent.click(await screen.findByLabelText(`Expand ${direction} of Shared`));
    expect(visibleIds()).toContain('deep');
    const positions = capture.dependency.nodes.map(node => [node.id, node.position]);
    rerender(<VisualDesigner model={grouped} onChange={onChange} onCanvasNodeSelect={onSelect} />);
    expect(capture.dependency.nodes.map(node => [node.id, node.position])).toEqual(positions);
    fireEvent.click(within(screen.getByRole('region', { name: 'Dependency view' })).getByRole('button', { name: 'Collapse Left' }));
    expect(visibleIds()).toEqual(['left', 'right', 'target']);
    expect(screen.getByRole('combobox', { name: 'Arrange by' }).value).toBe('sub-model');
    fireEvent.click(await screen.findByLabelText(`Expand ${direction} of Left`));
    expect(visibleIds()).toEqual(ids);
    expect(screen.getByRole('combobox', { name: 'Arrange by' }).value).toBe('sub-model');
    expect(onSelect).not.toHaveBeenCalled();
    expect(onChange).not.toHaveBeenCalled();
    expect(JSON.stringify(grouped)).toBe(before);
  });

  test.each(['dependencies', 'influences'])('%s download captures only the Focus canvas and leaves exploration unchanged', async direction => {
    exportImage.mockResolvedValue('data:image/png;base64,AAA');
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    try {
      const onChange = vi.fn();
      render(<VisualDesigner model={direction === 'influences' ? downstream : branched} onChange={onChange} />);
      enter();
      if (direction === 'influences') setDirection(direction);
      fireEvent.click(await screen.findByLabelText(`Expand ${direction} of Left`));
      setArrangement('sub-model'); choose('left');
      const nodes = capture.dependency.nodes, edges = capture.dependency.edges;
      const region = screen.getByRole('region', { name: 'Dependency view' });
      fireEvent.click(within(region).getByRole('button', { name: 'Download image' }));
      await waitFor(() => expect(click).toHaveBeenCalledOnce());
      const { root, backgroundColor } = exportImage.mock.calls[0][0];
      expect(root.current.closest('[aria-label="Dependency view"]')).toBe(region);
      expect(root.current.querySelectorAll('.react-flow')).toHaveLength(1);
      expect(document.querySelectorAll('.react-flow')).toHaveLength(2);
      expect(backgroundColor).toBe(PALETTES.dark.bg);
      expect(capture.dependency.nodes).toBe(nodes);
      expect(capture.dependency.edges).toBe(edges);
      expect(screen.getByRole('combobox', { name: 'Arrange by' }).value).toBe('sub-model');
      expect(onChange).not.toHaveBeenCalled();
      expect(region.querySelector('.react-flow__node[data-id="left"] button').hasAttribute('data-html2canvas-ignore')).toBe(true);
    } finally { click.mockRestore(); }
  });
});
