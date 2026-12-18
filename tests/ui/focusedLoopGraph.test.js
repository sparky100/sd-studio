import { describe, test, expect } from 'vitest';
import { detectLoops } from '../../src/engine/loops.js';
import { buildFocusedLoopGraph, loopTargetId, isLoopTargetId, stableIdOfTarget, loopDisplayName, loopsThroughVariable, loopsSharingStep, loopChoiceLabel } from '../../src/ui/visual-designer/focusedLoopGraph.js';
import { layoutLoopRing, loopArcPath } from '../../src/ui/visual-designer/focusedDependencyLayout.js';

// Births reinforce Population, deaths balance it, and crowding shuts births
// off through a switch whose sign the equations can't show.
const model = {
  stocks: [{ id: 'population', name: 'Population', initialEquation: '100' }],
  flows: [
    { id: 'births', name: 'Births', equation: 'Population * birth_rate * Room', destStockId: 'population' },
    { id: 'deaths', name: 'Deaths', equation: 'Population / lifetime', sourceStockId: 'population' },
  ],
  auxiliaries: [
    { id: 'crowding', name: 'Crowding', equation: 'Population / capacity' },
    { id: 'room', name: 'Room', equation: 'IF_THEN_ELSE(Crowding > 1, 0, 1)' },
  ],
  constants: [
    { id: 'birth_rate', name: 'birth_rate', value: 0.1 },
    { id: 'lifetime', name: 'lifetime', value: 50 },
    { id: 'capacity', name: 'capacity', value: 1000 },
  ],
  causalLinks: [{ id: 'l1', fromId: 'crowding', toId: 'room', polarity: '-' }],
  tableFunctions: [],
};
const loops = (() => { const found = detectLoops(model); return [...found.reinforcing, ...found.balancing]; })();
const loopThrough = (...ids) => loops.find(loop => loop.nodeIds.length === ids.length && ids.every(id => loop.nodeIds.includes(id)));

describe('buildFocusedLoopGraph', () => {
  test('draws only the loop: its variables in order and one link per step', () => {
    const graph = buildFocusedLoopGraph(model, loopThrough('population', 'crowding', 'room', 'births'));
    expect(graph.direction).toBe('loop');
    expect(graph.nodes.map(node => node.id)).toEqual(['population', 'crowding', 'room', 'births']);
    expect(graph.nodes.map(node => node.kind)).toEqual(['stock', 'auxiliary', 'auxiliary', 'flow']);
    expect(graph.nodes.every(node => node.expandable === false)).toBe(true);
    expect(graph.edges.map(edge => [edge.source, edge.target])).toEqual([
      ['population', 'crowding'], ['crowding', 'room'], ['room', 'births'], ['births', 'population'],
    ]);
    // Nothing outside the loop, such as the constants it reads.
    expect(graph.nodes.some(node => node.kind === 'constant')).toBe(false);
  });

  test('gives each step its sign and where it comes from', () => {
    const graph = buildFocusedLoopGraph(model, loopThrough('population', 'deaths'));
    expect(graph.edges.map(edge => [edge.type, edge.polarity])).toEqual([['equation', '+'], ['outflow', '-']]);
    expect(graph.uncheckedLinks).toEqual([]);
    const crowding = buildFocusedLoopGraph(model, loopThrough('population', 'crowding', 'room', 'births'));
    const drawn = crowding.edges.find(edge => edge.source === 'crowding');
    expect(drawn).toMatchObject({ type: 'equation', polarity: '-', causalLinkId: 'l1' });
    expect(crowding.edges.at(-1)).toMatchObject({ type: 'inflow', polarity: '+' });
  });

  test('marks the links whose sign the loop search could not check, by name', () => {
    const graph = buildFocusedLoopGraph(model, loopThrough('population', 'crowding', 'room', 'births'));
    expect(graph.uncheckedLinks.map(link => `${link.fromName} → ${link.toName}`)).toEqual(['Crowding → Room', 'Room → Births']);
    // A drawn sign that nobody has confirmed keeps its sign but is still unchecked.
    expect(graph.uncheckedLinks[0]).toMatchObject({ polarity: '-', unchecked: true });
    expect(graph.uncheckedLinks[1].polarity).toBeUndefined();
  });

  test('starts at the loop’s stock whatever order the search found it in', () => {
    const loop = loopThrough('population', 'deaths');
    const graph = buildFocusedLoopGraph(model, { ...loop, nodeIds: ['deaths', 'population'] });
    expect(graph.nodes.map(node => node.id)).toEqual(['population', 'deaths']);
  });

  test('works from a node path alone, as a loop from the full analysis may give', () => {
    const graph = buildFocusedLoopGraph(model, { stableId: 'path', type: 'B', label: 'B', nodeIds: ['population', 'deaths'] });
    expect(graph.edges.map(edge => edge.type)).toEqual(['equation', 'outflow']);
  });

  test('is named by its mechanism name, then its label, then its path', () => {
    const loop = loopThrough('population', 'deaths');
    const nameOf = id => id;
    expect(loopDisplayName({ ...model, loopNames: { [loop.stableId]: 'Mortality' } }, loop, nameOf)).toBe(`Mortality · ${loop.label}`);
    expect(loopDisplayName(model, loop, nameOf)).toBe(loop.label);
    expect(loopDisplayName(model, { ...loop, label: 'B' }, nameOf)).toBe('population → deaths');
    expect(buildFocusedLoopGraph(model, loop).label).toBe(`Loop · ${loop.label}`);
  });

  test('a loop whose variables were deleted, or no loop, draws nothing', () => {
    expect(buildFocusedLoopGraph(model, null)).toBeNull();
    expect(buildFocusedLoopGraph(model, { stableId: 'x', nodeIds: ['population', 'gone'] })).toBeNull();
  });

  test('its view id cannot be mistaken for a variable id', () => {
    const id = loopTargetId({ stableId: 'a|b' });
    expect(isLoopTargetId(id)).toBe(true);
    expect(isLoopTargetId('population')).toBe(false);
    expect(stableIdOfTarget(id)).toBe('a|b');
  });
});

describe('layoutLoopRing', () => {
  const ring = count => ({
    nodes: Array.from({ length: count }, (_, i) => ({ id: `v${i}`, order: i })),
    edges: Array.from({ length: count }, (_, i) => ({ id: `e${i}`, source: `v${i}`, target: `v${(i + 1) % count}` })),
  });
  const overlaps = (a, b, w, h) => a.x < b.x + w && b.x < a.x + w && a.y < b.y + h && b.y < a.y + h;

  test.each([2, 3, 4, 5, 8, 12, 13, 20, 32, 57])('places a loop of %i variables with no overlaps', count => {
    const layout = layoutLoopRing(ring(count));
    const placed = Object.values(layout.positions);
    expect(placed).toHaveLength(count);
    for (let i = 0; i < placed.length; i++) for (let j = i + 1; j < placed.length; j++) {
      expect(overlaps(placed[i], placed[j], layout.nodeWidth, layout.nodeHeight)).toBe(false);
    }
  });

  test('reads clockwise from the top, each node facing its neighbours', () => {
    const layout = layoutLoopRing(ring(4));
    const { v0, v1, v2, v3 } = layout.positions;
    expect(v0.y).toBeLessThan(v1.y);
    expect(v1.x).toBeGreaterThan(v3.x);
    expect(v2.y).toBeGreaterThan(v1.y);
    expect(layout.handles).toEqual({
      v0: { source: 'right', target: 'left' },
      v1: { source: 'bottom', target: 'top' },
      v2: { source: 'left', target: 'right' },
      v3: { source: 'top', target: 'bottom' },
    });
  });

  test('a long loop runs clockwise round a rectangle, every node facing both neighbours', () => {
    const layout = layoutLoopRing(ring(20));
    const ids = Array.from({ length: 20 }, (_, i) => `v${i}`);
    const side = (from, to) => {
      const dx = layout.positions[to].x - layout.positions[from].x, dy = layout.positions[to].y - layout.positions[from].y;
      return Math.abs(dx) >= Math.abs(dy) ? (dx >= 0 ? 'right' : 'left') : (dy >= 0 ? 'bottom' : 'top');
    };
    ids.forEach((id, i) => {
      expect(layout.handles[id].source).toBe(side(id, ids[(i + 1) % 20]));
      expect(layout.handles[id].target).toBe(side(id, ids[(i + 19) % 20]));
    });
    // Starts top left and heads right along the top.
    expect(layout.positions.v0).toEqual({ x: 0, y: 0 });
    expect(layout.handles.v0.source).toBe('right');
  });

  test('in a ring of 8 the top and bottom boxes are met from above and below; the rest face the way round', () => {
    const layout = layoutLoopRing(ring(8));
    expect(layout.handles).toEqual({
      v0: { source: 'right', target: 'left' },
      v1: { source: 'right', target: 'top' },
      v2: { source: 'bottom', target: 'top' },
      v3: { source: 'bottom', target: 'right' },
      v4: { source: 'left', target: 'right' },
      v5: { source: 'left', target: 'bottom' },
      v6: { source: 'top', target: 'bottom' },
      v7: { source: 'top', target: 'left' },
    });
  });

  test('a two-variable loop sits side by side, its links arching over the top and back underneath', () => {
    const layout = layoutLoopRing(ring(2));
    const { v0, v1 } = layout.positions;
    expect(v0.y).toBe(v1.y);
    expect(v0.x).toBeLessThan(v1.x);
    expect(v1.x - v0.x).toBeGreaterThan(layout.nodeWidth);
    expect(layout.handles).toEqual({
      v0: { source: 'top', target: 'bottom' },
      v1: { source: 'bottom', target: 'top' },
    });
    expect(layout.arcs).toBe(true);
    // The marker sits between the pair.
    expect(layout.centre.x).toBeGreaterThan(v0.x + layout.nodeWidth);
    expect(layout.centre.x).toBeLessThan(v1.x);
    expect(layout.centre.y).toBeGreaterThan(v0.y);
    expect(layout.centre.y).toBeLessThan(v0.y + layout.nodeHeight);
  });

  test('compact (phone): up to 8 variables are a ring of small boxes that fits a narrow screen', () => {
    for (const n of [2, 4, 5, 8]) {
      const layout = layoutLoopRing(ring(n), { compact: true });
      expect(layout.arcs).toBe(true);
      expect(layout.nodeWidth).toBeLessThan(150);
      expect(layout.centre).toEqual({ x: 0, y: 0 });
    }
    expect(layoutLoopRing(ring(5), { compact: true }).width).toBeLessThan(400);
    // No two boxes overlap.
    const layout = layoutLoopRing(ring(8), { compact: true });
    const ids = Object.keys(layout.positions);
    for (const a of ids) for (const b of ids) if (a < b) {
      const pa = layout.positions[a], pb = layout.positions[b];
      expect(Math.abs(pa.x - pb.x) >= layout.nodeWidth || Math.abs(pa.y - pb.y) >= layout.nodeHeight).toBe(true);
    }
  });

  test('compact (phone): a longer loop is a closed two-column racetrack, clockwise', () => {
    for (const n of [9, 12, 13, 20]) {
      const layout = layoutLoopRing(ring(n), { compact: true });
      expect(layout.arcs).toBe(true);
      expect(layout.width).toBeLessThan(340);
      const right = Math.ceil(n / 2);
      const ids = Array.from({ length: n }, (_, i) => `v${i}`);
      // Down the right column, then up the left.
      ids.slice(0, right).forEach((id, i) => { expect(layout.positions[id].x).toBeGreaterThan(0); if (i) expect(layout.positions[id].y).toBeGreaterThan(layout.positions[ids[i - 1]].y); });
      ids.slice(right).forEach((id, i) => { expect(layout.positions[id].x).toBeLessThan(0); if (i) expect(layout.positions[id].y).toBeLessThan(layout.positions[ids[right + i - 1]].y); });
      // Closed: the last box feeds the first across the top, the first left box takes the bottom.
      expect(layout.handles[ids[0]].target).toBe('left');
      expect(layout.handles[ids[n - 1]].source).toBe('right');
      expect(layout.handles[ids[right - 1]].source).toBe('left');
      expect(layout.handles[ids[right]].target).toBe('right');
    }
  });

  test('ring and rectangle layouts draw arcs and carry the centre marker; the phone column does not', () => {
    expect(layoutLoopRing(ring(5)).arcs).toBe(true);
    expect(layoutLoopRing(ring(20)).arcs).toBe(true);
    expect(layoutLoopRing(ring(20)).centre).toBeTruthy();
    expect(layoutLoopRing(ring(5), { vertical: true }).arcs).toBeUndefined();
  });

  test('on a narrow screen it is one column, closing back up the side', () => {
    const layout = layoutLoopRing(ring(5), { vertical: true });
    const xs = new Set(Object.values(layout.positions).map(p => p.x));
    expect(xs.size).toBe(1);
    const ys = ['v0', 'v1', 'v2', 'v3', 'v4'].map(id => layout.positions[id].y);
    expect([...ys].sort((a, b) => a - b)).toEqual(ys);
    expect(layout.closingEdgeId).toBe('e4');
    expect(layout.handles.v2).toEqual({ source: 'bottom', target: 'top' });
    expect(layout.handles.v4).toEqual({ source: 'right', target: 'top' });
    expect(layout.handles.v0).toEqual({ source: 'bottom', target: 'right' });
  });
});

describe('loopArcPath', () => {
  const control = path => path.match(/C(-?[\d.]+),(-?[\d.]+) (-?[\d.]+),(-?[\d.]+)/).slice(1).map(Number);

  test('two handles facing up at the same height arch over the top, not a straight line', () => {
    const { path, labelX, labelY } = loopArcPath({ sourceX: 0, sourceY: 0, sourcePosition: 'top', targetX: 300, targetY: 0, targetPosition: 'top' });
    const [, c1y, , c2y] = control(path);
    expect(c1y).toBeLessThan(-100);
    expect(c2y).toBeLessThan(-100);
    expect(labelX).toBe(150);
    expect(labelY).toBeLessThan(-80);
  });

  test('the return link underneath bows down', () => {
    const { labelY } = loopArcPath({ sourceX: 300, sourceY: 64, sourcePosition: 'bottom', targetX: 0, targetY: 64, targetPosition: 'bottom' });
    expect(labelY).toBeGreaterThan(64 + 80);
  });

  test('handles side by side still get a minimum pull', () => {
    const { path } = loopArcPath({ sourceX: 0, sourceY: 0, sourcePosition: 'right', targetX: 10, targetY: 0, targetPosition: 'left' });
    const [c1x, , c2x] = control(path);
    expect(c1x).toBe(40);
    expect(c2x).toBe(-30);
  });
});

describe('finding other loops', () => {
  test('the loops through a variable: ranked ones first, then the shortest, capped', () => {
    const through = loopsThroughVariable(model, 'population');
    expect(through.loops.map(loop => loop.nodeIds.length)).toEqual([2, 2, 4]);
    expect(through.more).toBe(false);
    const ranked = [{ ...loopThrough('population', 'crowding', 'room', 'births'), order: 0 }];
    expect(loopsThroughVariable(model, 'population', ranked).loops[0].nodeIds).toHaveLength(4);
    const capped = loopsThroughVariable(model, 'population', [], 2);
    expect(capped.loops).toHaveLength(2);
    expect(capped.more).toBe(true);
    expect(loopsThroughVariable(model, 'birth_rate').loops).toEqual([]);
  });

  test('other loops that take the same link', () => {
    const current = loopThrough('population', 'crowding', 'room', 'births');
    const shared = loopsSharingStep(model, { source: 'births', target: 'population' }, current);
    expect(shared.loops.map(loop => loop.nodeIds.length)).toEqual([2]);
    expect(shared.nameOf(shared.loops[0])).toBe('Population → Births');
    expect(loopsSharingStep(model, { source: 'crowding', target: 'room' }, current).loops).toEqual([]);
  });

  test('a picker line names the loop by number or type, then by name or path', () => {
    const numbered = loopThrough('population', 'deaths');
    expect(loopChoiceLabel(model, numbered)).toBe(`Population → Deaths · ${numbered.label}`);
    expect(loopChoiceLabel({ ...model, loopNames: { [numbered.stableId]: 'Mortality' } }, numbered)).toBe(`Mortality · ${numbered.label}`);
    expect(loopChoiceLabel(model, { ...numbered, label: 'B' })).toBe('Balancing · Population → Deaths');
  });
});

describe('layoutLoopRing is a circle', () => {
  const ring = count => ({
    nodes: Array.from({ length: count }, (_, i) => ({ id: `v${i}`, order: i })),
    edges: Array.from({ length: count }, (_, i) => ({ id: `e${i}`, source: `v${i}`, target: `v${(i + 1) % count}` })),
  });
  test.each([3, 4, 5, 6, 7, 8, 9, 10, 11, 12])('the %i box centres sit on one circle', count => {
    const layout = layoutLoopRing(ring(count));
    const radii = Object.values(layout.positions).map(p =>
      Math.hypot(p.x + layout.nodeWidth / 2, p.y + layout.nodeHeight / 2));
    const mean = radii.reduce((a, b) => a + b, 0) / radii.length;
    radii.forEach(r => expect(Math.abs(r - mean)).toBeLessThan(1.5));
  });
  test('a ring is no wider than it is tall once the box size is taken out', () => {
    for (const count of [4, 8, 10, 12]) {
      const layout = layoutLoopRing(ring(count));
      const xs = Object.values(layout.positions).map(p => p.x + layout.nodeWidth / 2);
      const ys = Object.values(layout.positions).map(p => p.y + layout.nodeHeight / 2);
      const across = Math.max(...xs) - Math.min(...xs), up = Math.max(...ys) - Math.min(...ys);
      expect(across / up).toBeLessThan(1.15);
    }
  });
});

describe('layoutLoopRing leaves room for a side box to be reached without a hook', () => {
  const ring = count => ({
    nodes: Array.from({ length: count }, (_, i) => ({ id: `v${i}`, order: i })),
    edges: Array.from({ length: count }, (_, i) => ({ id: `e${i}`, source: `v${i}`, target: `v${(i + 1) % count}` })),
  });
  test.each([4, 8, 12])('in a ring of %i a step from a box side into a top or bottom handle clears the box edge by 40px', count => {
    const layout = layoutLoopRing(ring(count));
    const w = layout.nodeWidth;
    const hooks = Object.entries(layout.handles).flatMap(([id, h], i, all) => {
      const next = all[(i + 1) % all.length];
      return ['left', 'right'].includes(h.source) && ['top', 'bottom'].includes(next[1].target) ? [[id, next[0], h.source]] : [];
    });
    hooks.forEach(([from, to, out]) => {
      const sign = out === 'right' ? 1 : -1;
      const edge = layout.positions[from].x + w / 2 + sign * w / 2;
      expect(sign * (layout.positions[to].x + w / 2 - edge)).toBeGreaterThanOrEqual(40);
    });
  });
});
