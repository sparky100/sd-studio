import { describe, test, expect } from 'vitest';
import { detectLoops } from '../../src/engine/loops.js';
import {
  buildLoopLabelOverlay, loopLabelNodeId, parseLoopLabelNodeId,
  selectLabelledLoops, normalizeLoopLabelMode, normalizeLoopLabelTopN,
} from '../../src/ui/visual-designer/loopLabelOverlay.js';

function liveNode(id, x, y, type = 'auxiliary') {
  return { id, type, position: { x, y }, measured: { width: 84, height: 84 } };
}

describe('loopLabelNodeId / parseLoopLabelNodeId', () => {
  test('round-trips a stableId through the id scheme', () => {
    expect(parseLoopLabelNodeId(loopLabelNodeId('c1|c2'))).toBe('c1|c2');
  });

  test('parseLoopLabelNodeId returns null for anything else', () => {
    expect(parseLoopLabelNodeId('s1')).toBeNull();
    expect(parseLoopLabelNodeId('cloud-src-f1')).toBeNull();
    expect(parseLoopLabelNodeId(undefined)).toBeNull();
  });
});

describe('buildLoopLabelOverlay', () => {
  test('places a chip at the centroid of its loop members\' live centers', () => {
    const loops = {
      reinforcing: [{ stableId: 'x', nodeIds: ['a', 'b'] }],
      balancing: [],
    };
    // Centers: a at (0,0)+(42,42)=(42,42); b at (100,0)+(42,42)=(142,42).
    // Centroid: (92, 42).
    const liveNodes = [liveNode('a', 0, 0), liveNode('b', 100, 0)];
    const [chip] = buildLoopLabelOverlay(loops, liveNodes);
    expect(chip).toBeTruthy();
    expect(chip.type).toBe('loopLabel');
    expect(chip.id).toBe(loopLabelNodeId('x'));
    // position is top-left of a 28px chip centered on the centroid.
    expect(chip.position.x).toBeCloseTo(92 - 14, 5);
    expect(chip.position.y).toBeCloseTo(42 - 14, 5);
  });

  test('numbers chips by per-type detection order: R1, R2, ... / B1, B2, ...', () => {
    const loops = {
      reinforcing: [{ stableId: 'r1', nodeIds: ['a'] }, { stableId: 'r2', nodeIds: ['a'] }],
      balancing: [{ stableId: 'b1', nodeIds: ['a'] }],
    };
    const liveNodes = [liveNode('a', 0, 0)];
    const chips = buildLoopLabelOverlay(loops, liveNodes);
    const labelByStableId = Object.fromEntries(chips.map(c => [c.data.stableId, c.data.label]));
    expect(labelByStableId.r1).toBe('R1');
    expect(labelByStableId.r2).toBe('R2');
    expect(labelByStableId.b1).toBe('B1');
  });

  test('members hidden in a hidden or collapsed sub-model don\'t place a chip', () => {
    const loops = { reinforcing: [{ stableId: 'x', nodeIds: ['a', 'b'] }], balancing: [] };
    expect(buildLoopLabelOverlay(loops, [{ ...liveNode('a', 0, 0), hidden: true }, { ...liveNode('b', 100, 0), hidden: true }])).toEqual([]);
    const [chip] = buildLoopLabelOverlay(loops, [{ ...liveNode('a', 0, 0), hidden: true }, liveNode('b', 100, 0)]);
    expect(chip.position.x).toBeCloseTo(142 - 14, 5);
  });

  test('a loop with none of its members on screen this frame is skipped, not crashed on', () => {
    const loops = { reinforcing: [{ stableId: 'x', nodeIds: ['ghost-only'] }], balancing: [] };
    expect(buildLoopLabelOverlay(loops, [liveNode('a', 0, 0)])).toEqual([]);
  });

  test('chips are never draggable, selectable, or focusable -- their position is derived, not owned', () => {
    const loops = { reinforcing: [{ stableId: 'x', nodeIds: ['a'] }], balancing: [] };
    const [chip] = buildLoopLabelOverlay(loops, [liveNode('a', 0, 0)]);
    expect(chip.draggable).toBe(false);
    expect(chip.selectable).toBe(false);
    expect(chip.focusable).toBe(false);
  });

  test('empty loops (no reinforcing/balancing) produces no chips', () => {
    expect(buildLoopLabelOverlay({ reinforcing: [], balancing: [] }, [liveNode('a', 0, 0)])).toEqual([]);
  });

  // Regression guard for the plan's own acceptance criterion: chip count
  // must match detectLoops' own output for a real model, end to end (not
  // just against a hand-built `loops` fixture).
  test('chip count matches detectLoops(model) for a real model with both loop types, when every member is on screen', () => {
    const model = {
      stocks: [{ id: 's', name: 'S' }],
      flows: [], auxiliaries: [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }], constants: [],
      causalLinks: [
        // Reinforcing: a -> b -> a, both +.
        { id: 'c1', fromId: 'a', toId: 'b', polarity: '+' },
        { id: 'c2', fromId: 'b', toId: 'a', polarity: '+' },
        // Balancing: b -> s -> b, one negative.
        { id: 'c3', fromId: 'b', toId: 's', polarity: '+' },
        { id: 'c4', fromId: 's', toId: 'b', polarity: '-' },
      ],
    };
    const loops = detectLoops(model);
    expect(loops.reinforcing.length).toBeGreaterThan(0);
    expect(loops.balancing.length).toBeGreaterThan(0);
    const liveNodes = [liveNode('s', 0, 0, 'stock'), liveNode('a', 100, 0), liveNode('b', 200, 0)];
    const chips = buildLoopLabelOverlay(loops, liveNodes);
    expect(chips.length).toBe(loops.reinforcing.length + loops.balancing.length);
  });
});

describe('selectLabelledLoops (ADR-050)', () => {
  const R = (id) => ({ stableId: id, type: 'R', nodeIds: [id] });
  const B = (id) => ({ stableId: id, type: 'B', nodeIds: [id] });
  const structuralLoops = [R('r1'), R('r2'), B('b1'), B('b2'), B('b3')];
  const namedLoops = [R('r2'), B('b9')];
  const ranked = [B('b3'), R('r1'), B('b1')];
  const ids = sel => [...sel.reinforcing, ...sel.balancing].map(l => l.stableId).sort();

  test('auto: top ranked loops when ranked, named loops otherwise (the old default)', () => {
    expect(ids(selectLabelledLoops({ mode: 'auto', structuralLoops, namedLoops, ranked, autoTopN: 2 }))).toEqual(['b3', 'r1']);
    expect(ids(selectLabelledLoops({ mode: 'auto', structuralLoops, namedLoops, ranked: null }))).toEqual(['b9', 'r2']);
  });

  test('named: only named loops, ranking or not', () => {
    expect(ids(selectLabelledLoops({ mode: 'named', structuralLoops, namedLoops, ranked }))).toEqual(['b9', 'r2']);
  });

  test('top: the first N ranked loops, and nothing without a ranking', () => {
    expect(ids(selectLabelledLoops({ mode: 'top', topN: 1, structuralLoops, namedLoops, ranked }))).toEqual(['b3']);
    expect(ids(selectLabelledLoops({ mode: 'top', topN: 2, structuralLoops, namedLoops, ranked }))).toEqual(['b3', 'r1']);
    expect(ids(selectLabelledLoops({ mode: 'top', topN: 5, structuralLoops, namedLoops, ranked: null }))).toEqual([]);
  });

  test('namedTop: named plus top N, without duplicates', () => {
    const sel = selectLabelledLoops({ mode: 'namedTop', topN: 2, structuralLoops, namedLoops: [R('r1'), B('b9')], ranked });
    expect(ids(sel)).toEqual(['b3', 'b9', 'r1']);
  });

  test('all: every detected loop plus named ones the search did not reach', () => {
    expect(ids(selectLabelledLoops({ mode: 'all', structuralLoops, namedLoops, ranked }))).toEqual(['b1', 'b2', 'b3', 'b9', 'r1', 'r2']);
  });

  test('unknown modes and out-of-range counts are healed', () => {
    expect(normalizeLoopLabelMode('bogus')).toBe('auto');
    expect(normalizeLoopLabelTopN(0)).toBe(1);
    expect(normalizeLoopLabelTopN(99)).toBe(20);
    expect(normalizeLoopLabelTopN('abc')).toBe(5);
    expect(ids(selectLabelledLoops({ mode: 'bogus', namedLoops, ranked: null }))).toEqual(['b9', 'r2']);
  });
});
