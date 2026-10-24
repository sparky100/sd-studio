import { describe, test, expect } from 'vitest';
import { computeAutoGhostCandidates, applyAutoGhostPolicy, DENSE_REFERENCE_THRESHOLD } from '../../src/ui/visual-designer/autoGhosting.js';

function baseModel(overrides = {}) {
  return {
    stocks: [], flows: [], auxiliaries: [], constants: [], tableFunctions: [],
    causalLinks: [], subModels: [],
    ...overrides,
  };
}

describe('computeAutoGhostCandidates — cross-sub-model rule', () => {
  test('a variable referenced only within its own sub-model is never a candidate', () => {
    const model = baseModel({
      auxiliaries: [{ id: 'a1', name: 'rate', equation: '1', subModelId: 'smA' }],
      flows: [{ id: 'f1', name: 'flow', equation: 'rate', sourceStockId: null, destStockId: null, subModelId: 'smA' }],
    });
    expect(computeAutoGhostCandidates(model)).toEqual([]);
  });

  test('a single remote-sub-model consumer is enough to trigger — no 3+ threshold needed', () => {
    const model = baseModel({
      auxiliaries: [{ id: 'a1', name: 'rate', equation: '1', subModelId: 'smA' }],
      flows: [{ id: 'f1', name: 'flow', equation: 'rate', sourceStockId: null, destStockId: null, subModelId: 'smB' }],
    });
    const candidates = computeAutoGhostCandidates(model);
    expect(candidates).toEqual([{ variableId: 'a1', groupKey: 'smB', consumerIds: ['f1'] }]);
  });

  test('a variable with no subModelId, referenced by a consumer in a real sub-model, still counts as crossing', () => {
    const model = baseModel({
      constants: [{ id: 'c1', name: 'k', value: 1 }], // no subModelId
      auxiliaries: [{ id: 'a1', name: 'aux', equation: 'k', subModelId: 'smA' }],
    });
    expect(computeAutoGhostCandidates(model)).toEqual([{ variableId: 'c1', groupKey: 'smA', consumerIds: ['a1'] }]);
  });

  test('two remote sub-models each get their own candidate', () => {
    const model = baseModel({
      auxiliaries: [
        { id: 'a1', name: 'rate', equation: '1', subModelId: 'smA' },
        { id: 'a2', name: 'x', equation: 'rate', subModelId: 'smB' },
      ],
      flows: [{ id: 'f1', name: 'flow', equation: 'rate', sourceStockId: null, destStockId: null, subModelId: 'smC' }],
    });
    const candidates = computeAutoGhostCandidates(model).sort((x, y) => x.groupKey.localeCompare(y.groupKey));
    expect(candidates).toEqual([
      { variableId: 'a1', groupKey: 'smB', consumerIds: ['a2'] },
      { variableId: 'a1', groupKey: 'smC', consumerIds: ['f1'] },
    ]);
  });

  test('a causal-link-only reference (no backing equation) never counts', () => {
    const model = baseModel({
      auxiliaries: [{ id: 'a1', name: 'rate', equation: '1', subModelId: 'smA' }],
      flows: [{ id: 'f1', name: 'flow', equation: '1', sourceStockId: null, destStockId: null, subModelId: 'smB' }],
      causalLinks: [{ id: 'cl1', fromId: 'a1', toId: 'f1' }],
    });
    expect(computeAutoGhostCandidates(model)).toEqual([]);
  });

  test('a stock read from another sub-model is a candidate (value-only alias, ADR-043)', () => {
    const model = baseModel({
      stocks: [{ id: 's1', name: 'reservoir', initialEquation: '1', subModelId: 'smA' }],
      flows: [{ id: 'f1', name: 'flow', equation: 'reservoir', sourceStockId: null, destStockId: null, subModelId: 'smB' }],
    });
    expect(computeAutoGhostCandidates(model)).toEqual([{ variableId: 's1', groupKey: 'smB', consumerIds: ['f1'] }]);
  });

  test('stockAliases: false leaves stocks out entirely (the pre-ADR-043 policy)', () => {
    const model = baseModel({
      stocks: [{ id: 's1', name: 'reservoir', initialEquation: '1', subModelId: 'smA' }],
      flows: [{ id: 'f1', name: 'flow', equation: 'reservoir', sourceStockId: null, destStockId: null, subModelId: 'smB' }],
    });
    expect(computeAutoGhostCandidates(model, { stockAliases: false })).toEqual([]);
  });

  test('a flow is never a candidate, even when read from another sub-model', () => {
    const model = baseModel({
      flows: [{ id: 'f1', name: 'inflow', equation: '1', sourceStockId: null, destStockId: null, subModelId: 'smA' }],
      auxiliaries: [{ id: 'a1', name: 'x', equation: 'inflow', subModelId: 'smB' }],
    });
    expect(computeAutoGhostCandidates(model)).toEqual([]);
  });
});

describe('computeAutoGhostCandidates — dense (3+ equations) rule', () => {
  test(`fewer than ${DENSE_REFERENCE_THRESHOLD} local consumers in the same sub-model never triggers`, () => {
    const model = baseModel({
      constants: [{ id: 'c1', name: 'k', value: 1, subModelId: 'smA' }],
      auxiliaries: [
        { id: 'a1', name: 'x', equation: 'k', subModelId: 'smA' },
        { id: 'a2', name: 'y', equation: 'k', subModelId: 'smA' },
      ],
    });
    expect(computeAutoGhostCandidates(model)).toEqual([]);
  });

  test(`${DENSE_REFERENCE_THRESHOLD}+ local consumers, all in the SAME sub-model as the variable, triggers a home-group candidate`, () => {
    const model = baseModel({
      constants: [{ id: 'c1', name: 'k', value: 1, subModelId: 'smA' }],
      auxiliaries: [
        { id: 'a1', name: 'x', equation: 'k', subModelId: 'smA' },
        { id: 'a2', name: 'y', equation: 'k', subModelId: 'smA' },
        { id: 'a3', name: 'z', equation: 'k', subModelId: 'smA' },
      ],
    });
    const candidates = computeAutoGhostCandidates(model);
    expect(candidates).toEqual([{ variableId: 'c1', groupKey: 'smA', consumerIds: ['a1', 'a2', 'a3'] }]);
  });

  test('a stock with many readers in its own sub-model never gets a home-lane alias', () => {
    const model = baseModel({
      stocks: [{ id: 's1', name: 'reservoir', initialEquation: '1', subModelId: 'smA' }],
      auxiliaries: [
        { id: 'a1', name: 'x', equation: 'reservoir', subModelId: 'smA' },
        { id: 'a2', name: 'y', equation: 'reservoir', subModelId: 'smA' },
        { id: 'a3', name: 'z', equation: 'reservoir', subModelId: 'smA' },
      ],
    });
    expect(computeAutoGhostCandidates(model)).toEqual([]);
  });

  test('dense rule also applies with no sub-model structure at all (every group is null)', () => {
    const model = baseModel({
      constants: [{ id: 'c1', name: 'k', value: 1 }],
      auxiliaries: [
        { id: 'a1', name: 'x', equation: 'k' },
        { id: 'a2', name: 'y', equation: 'k' },
        { id: 'a3', name: 'z', equation: 'k' },
      ],
    });
    expect(computeAutoGhostCandidates(model)).toEqual([{ variableId: 'c1', groupKey: null, consumerIds: ['a1', 'a2', 'a3'] }]);
  });
});

describe('applyAutoGhostPolicy', () => {
  function crossModel() {
    return baseModel({
      auxiliaries: [{ id: 'a1', name: 'rate', equation: '1', subModelId: 'smA' }],
      flows: [{ id: 'f1', name: 'flow', equation: 'rate', sourceStockId: null, destStockId: null, subModelId: 'smB' }],
    });
  }
  const idGen = (() => { let n = 0; return () => `ghost_test_${n++}`; })();

  test('creates a ghost entry centered on the consumer cluster, offset from it', () => {
    const model = crossModel();
    const positions = { a1: { x: 0, y: 0 }, f1: { x: 400, y: 400 } };
    const result = applyAutoGhostPolicy(model, positions, idGen);
    expect(result.ghosts.length).toBe(1);
    expect(result.ghosts[0].variableId).toBe('a1');
    // Anchored near f1 (the only consumer in the remote group), not a1's own position.
    expect(result.ghosts[0].x).toBeGreaterThan(300);
    expect(result.ghosts[0].y).toBeGreaterThan(300);
  });

  test('records a seen key so a second call never recreates the same ghost', () => {
    const model = crossModel();
    const positions = { a1: { x: 0, y: 0 }, f1: { x: 400, y: 400 } };
    const first = applyAutoGhostPolicy(model, positions, idGen);
    const modelAfter = { ...model, graph: { ghosts: first.ghosts, autoGhostSeen: first.autoGhostSeen } };
    expect(applyAutoGhostPolicy(modelAfter, positions, idGen)).toBeNull();
  });

  test('a ghost the user manually deleted is never recreated — autoGhostSeen persists independent of the ghosts array', () => {
    const model = crossModel();
    const positions = { a1: { x: 0, y: 0 }, f1: { x: 400, y: 400 } };
    const first = applyAutoGhostPolicy(model, positions, idGen);
    // Simulate the user deleting the auto-created ghost: ghosts empties out,
    // but autoGhostSeen (never touched by a manual delete) is untouched.
    const modelAfterDelete = { ...model, graph: { ghosts: [], autoGhostSeen: first.autoGhostSeen } };
    expect(applyAutoGhostPolicy(modelAfterDelete, positions, idGen)).toBeNull();
  });

  test('returns null (no-op) when there are no candidates at all', () => {
    const model = baseModel({ auxiliaries: [{ id: 'a1', name: 'x', equation: '1', subModelId: 'smA' }] });
    expect(applyAutoGhostPolicy(model, {}, idGen)).toBeNull();
  });

  test('a candidate whose consumers have no known position is skipped, not crashed on, and stays unseen for a later retry', () => {
    const model = crossModel();
    expect(applyAutoGhostPolicy(model, {}, idGen)).toBeNull();
  });

  test('two ghosts placed in the same call never overlap each other', () => {
    const model = baseModel({
      auxiliaries: [
        { id: 'a1', name: 'x', equation: '1', subModelId: 'smA' },
        { id: 'a2', name: 'y', equation: '1', subModelId: 'smA' },
      ],
      flows: [
        { id: 'f1', name: 'flowX', equation: 'x', sourceStockId: null, destStockId: null, subModelId: 'smB' },
        { id: 'f2', name: 'flowY', equation: 'y', sourceStockId: null, destStockId: null, subModelId: 'smB' },
      ],
    });
    // Both candidates centroid to the exact same point (f1 and f2 share a position).
    const positions = { a1: { x: 0, y: 0 }, a2: { x: 0, y: 0 }, f1: { x: 200, y: 200 }, f2: { x: 200, y: 200 } };
    const result = applyAutoGhostPolicy(model, positions, idGen);
    expect(result.ghosts.length).toBe(2);
    const [g1, g2] = result.ghosts;
    expect(g1.x === g2.x && g1.y === g2.y).toBe(false);
  });
});
