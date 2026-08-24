import { describe, test, expect } from 'vitest';
import { runSDAwareLayoutPipeline, hasMeaningfulLayout, ensureImportedModelLayout } from '../../src/ui/visual-designer/layoutPipeline.js';
import { normalizeSubModels } from '../../src/engine/modelNormalize.js';
import { backfillCausalLinks } from '../../src/ui/shared/equationCausalLinks.js';
import { classifySatelliteConstants } from '../../src/ui/visual-designer/satellites.js';
import { computeLayoutMetrics, buildLayoutMetricsInput } from '../../src/ui/visual-designer/layoutMetrics.js';
import tableFnClinicRaw from '../fixtures/table-fn-clinic.json';

// ADR-030 — the shared pipeline behind BOTH the manual "Layout → Tidy
// unpinned" menu item
// (VisualDesigner.jsx's handleSDAwareLayout, refactored to call
// runSDAwareLayoutPipeline directly) and every import/open entry point
// (via ensureImportedModelLayout below). "Import layout == button layout"
// is a property of this file existing at all, not something re-verified
// per call site.

function barModel(overrides = {}) {
  return {
    stocks: [{ id: 's1' }],
    flows: [{ id: 'f1', sourceStockId: null, destStockId: 's1' }],
    auxiliaries: [{ id: 'a1', equation: 's1' }],
    constants: [], tableFunctions: [],
    causalLinks: [{ id: 'cl1', fromId: 's1', toId: 'a1' }],
    ...overrides,
  };
}

describe('hasMeaningfulLayout', () => {
  test('an empty model (no variables at all) is vacuously meaningful', () => {
    expect(hasMeaningfulLayout({})).toBe(true);
  });

  test('a model with variables but NO graph.nodes at all is not meaningful', () => {
    expect(hasMeaningfulLayout(barModel())).toBe(false);
  });

  test('a model whose graph.nodes is present but empty is not meaningful', () => {
    expect(hasMeaningfulLayout(barModel({ graph: { nodes: {} } }))).toBe(false);
  });

  test('a fully positioned model with SPREAD coordinates is meaningful', () => {
    const model = barModel({ graph: { nodes: { s1: { x: 0, y: 0 }, f1: { x: 100, y: 0 }, a1: { x: 0, y: -100 } } } });
    expect(hasMeaningfulLayout(model)).toBe(true);
  });

  test('a fully positioned model where every entry is the exact same point is degenerate — not meaningful', () => {
    const model = barModel({ graph: { nodes: { s1: { x: 0, y: 0 }, f1: { x: 0, y: 0 }, a1: { x: 0, y: 0 } } } });
    expect(hasMeaningfulLayout(model)).toBe(false);
  });

  test('a PARTIALLY positioned model (some missing) is meaningful — preserve what exists, gently backfill the rest', () => {
    const model = barModel({ graph: { nodes: { s1: { x: 11, y: 22 } } } });
    expect(hasMeaningfulLayout(model)).toBe(true);
  });

  test('a single-variable model with one real position is meaningful (spread is undefined for one point)', () => {
    const model = { stocks: [{ id: 's1' }], flows: [], auxiliaries: [], constants: [], tableFunctions: [], graph: { nodes: { s1: { x: 5, y: 5 } } } };
    expect(hasMeaningfulLayout(model)).toBe(true);
  });

  test('a non-finite entry (NaN/Infinity, or missing x/y) counts as unpositioned, not a crash', () => {
    const model = barModel({ graph: { nodes: { s1: { x: NaN, y: 0 }, f1: {}, a1: { x: 0, y: 0 } } } });
    // Only a1 counts as genuinely positioned here -- partial, meaningful.
    expect(hasMeaningfulLayout(model)).toBe(true);
  });
});

describe('ensureImportedModelLayout', () => {
  test('a model with a real (meaningful) layout is returned with EXACTLY the same positions', () => {
    const nodes = { s1: { x: 10, y: 20 }, f1: { x: 130, y: 20 }, a1: { x: 10, y: -80 } };
    const model = barModel({ graph: { nodes } });
    const result = ensureImportedModelLayout(model);
    expect(result.graph.nodes).toEqual(nodes);
  });

  test('a model with no layout gets positions matching runSDAwareLayoutPipeline exactly (the actual "== button" guarantee)', () => {
    const model = barModel();
    const result = ensureImportedModelLayout(model);
    const { mergedNodes } = runSDAwareLayoutPipeline(model);
    expect(result.graph.nodes).toEqual(mergedNodes);
  });

  test('a degenerate (all-identical) layout is replaced by a real one, not left as-is', () => {
    const model = barModel({ graph: { nodes: { s1: { x: 0, y: 0 }, f1: { x: 0, y: 0 }, a1: { x: 0, y: 0 } } } });
    const result = ensureImportedModelLayout(model);
    const points = Object.values(result.graph.nodes).map(p => `${p.x},${p.y}`);
    expect(new Set(points).size).toBeGreaterThan(1);
  });

  test('full parity includes auto-ghosting — a variable eligible for an auto-ghost gets one on a fresh full-pipeline layout', () => {
    // c1 referenced from 3+ equations (the "densely-referenced" trigger,
    // autoGhosting.js) — DENSE_REFERENCE_THRESHOLD is 3. Equations
    // reference variables by NAME, not id (see satellites.js's own
    // classifySatelliteConstants tests for the same convention).
    const model = {
      stocks: [{ id: 's1', name: 'pop' }],
      flows: [{ id: 'f1', name: 'flow', sourceStockId: null, destStockId: 's1' }],
      auxiliaries: [
        { id: 'a1', name: 'a1', equation: 'rate' }, { id: 'a2', name: 'a2', equation: 'rate' }, { id: 'a3', name: 'a3', equation: 'rate' },
      ],
      constants: [{ id: 'c1', name: 'rate' }], tableFunctions: [],
      causalLinks: [{ id: 'l1', fromId: 'c1', toId: 'a1' }, { id: 'l2', fromId: 'c1', toId: 'a2' }, { id: 'l3', fromId: 'c1', toId: 'a3' }],
    };
    const result = ensureImportedModelLayout(model);
    expect((result.graph.ghosts || []).length).toBeGreaterThan(0);
  });

  test('never throws on an empty model', () => {
    expect(() => ensureImportedModelLayout({})).not.toThrow();
  });
});

describe('runSDAwareLayoutPipeline', () => {
  test('returns positions, mergedNodes (positions merged over existing), and an autoGhostResult (possibly null)', () => {
    const model = barModel({ graph: { nodes: { s1: { x: 999, y: 999 } } } });
    const { positions, mergedNodes } = runSDAwareLayoutPipeline(model);
    // s1 gets recomputed (this function always lays out everything
    // unpinned, unlike ensureImportedModelLayout's gentler backfill path)
    expect(positions.s1).toBeDefined();
    expect(mergedNodes.s1).toEqual(positions.s1);
  });

  test('a pinned node keeps its existing merged-in position, absent from the fresh positions map', () => {
    const model = barModel({ graph: { nodes: { s1: { x: 42, y: 42 } } } });
    const { positions, mergedNodes } = runSDAwareLayoutPipeline(model, { pinnedIds: new Set(['s1']) });
    expect(positions.s1).toBeUndefined();
    expect(mergedNodes.s1).toEqual({ x: 42, y: 42 });
  });
});

// ADR-030 — end-to-end check against the real table-fn-clinic fixture
// (tests/fixtures/README.md): the exact scenario the whole amendment
// series targets — table functions, a 2-chip satellite consumer, and a
// bundlable cross-lane edge pair, all through the SAME import prep path
// (normalizeSubModels -> backfillCausalLinks -> ensureImportedModelLayout)
// prepareNewModelJson.js actually runs.
describe('table-fn-clinic fixture — end-to-end import parity', () => {
  function prepare() {
    const normalized = normalizeSubModels(tableFnClinicRaw);
    return ensureImportedModelLayout({ ...normalized, causalLinks: backfillCausalLinks(normalized) });
  }

  test('every non-satellite variable — including both table functions — gets a position', () => {
    const prepared = prepare();
    const satelliteIds = new Set(classifySatelliteConstants(prepared).keys());
    const allIds = ['stocks', 'flows', 'auxiliaries', 'constants', 'tableFunctions']
      .flatMap(k => (prepared[k] || []).map(v => v.id));
    expect(satelliteIds.size).toBe(4); // c_base_rate, c_util_gain, c_util_gain2, c_price_sens
    for (const id of allIds) {
      if (satelliteIds.has(id)) continue;
      expect(prepared.graph.nodes[id]).toBeDefined();
    }
  });

  test('the resulting layout has zero overlaps and healthy clearance under the new chip/measured-size-aware metric', () => {
    const prepared = prepare();
    const satelliteByConstantId = classifySatelliteConstants(prepared);
    const chipCountByConsumerId = new Map();
    for (const consumerId of satelliteByConstantId.values()) chipCountByConsumerId.set(consumerId, (chipCountByConsumerId.get(consumerId) || 0) + 1);
    const metrics = computeLayoutMetrics(buildLayoutMetricsInput(prepared, prepared.graph.nodes, { satelliteByConstantId, chipCountByConsumerId }));
    expect(metrics.nodeOverlapCount).toBe(0);
    expect(metrics.minNodeClearance).toBeGreaterThanOrEqual(0);
  });
});
