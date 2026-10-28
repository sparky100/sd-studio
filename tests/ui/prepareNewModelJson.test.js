import { describe, test, expect } from 'vitest';
import { prepareNewModelJson } from '../../src/ui/shared/prepareNewModelJson.js';
import { referenceModels } from '../../src/data/referenceModels.js';
import { classifySatelliteConstants } from '../../src/ui/visual-designer/satellites.js';

// Every "create a model from existing content" path in ModelLibrary.jsx
// (JSON file import, JSON paste, XMILE import, reference template) funnels
// through createFromJson, which runs exactly this. The guarantee under test:
// an imported model always opens on a real layout, never on
// buildGraphFromModel's uncoordinated autoPosition() fallback, and whatever
// layout the import DID define survives untouched.

const importedModel = {
  stocks: [{ id: 's1', name: 'Population', initialEquation: '1000' }],
  flows: [{ id: 'f1', name: 'births', equation: '0.1*Population', sourceStockId: null, destStockId: 's1' }],
  auxiliaries: [{ id: 'a1', name: 'birth rate', equation: '0.1' }],
  constants: [{ id: 'c1', name: 'capacity', value: 5000 }],
  tableFunctions: [], causalLinks: [],
};

describe('prepareNewModelJson — imported/created models always get a layout', () => {
  test('a model with no graph at all gets a position for every variable', () => {
    const prepared = prepareNewModelJson(importedModel);
    for (const id of ['s1', 'f1', 'a1', 'c1']) {
      expect(prepared.graph.nodes[id]).toEqual({ x: expect.any(Number), y: expect.any(Number) });
    }
  });

  test('the laid-out positions are distinct — not the overlapping pile autoPosition would produce', () => {
    const { graph } = prepareNewModelJson(importedModel);
    const points = Object.values(graph.nodes).map(p => `${p.x},${p.y}`);
    expect(new Set(points).size).toBe(points.length);
  });

  test('a layout the import already defined is left exactly as it came in', () => {
    const withLayout = {
      ...importedModel,
      graph: { nodes: { s1: { x: 11, y: 22 }, f1: { x: 33, y: 44 }, a1: { x: 55, y: 66 }, c1: { x: 77, y: 88 } } },
    };
    expect(prepareNewModelJson(withLayout).graph.nodes).toEqual(withLayout.graph.nodes);
  });

  test('a partial layout keeps its own positions and only fills in the gaps', () => {
    const partial = { ...importedModel, graph: { nodes: { s1: { x: 11, y: 22 } } } };
    const { graph } = prepareNewModelJson(partial);
    expect(graph.nodes.s1).toEqual({ x: 11, y: 22 });
    expect(graph.nodes.f1).toEqual({ x: expect.any(Number), y: expect.any(Number) });
  });

  test('legacy sectors/sectorId are migrated to subModels/subModelId at the same time', () => {
    const legacy = {
      ...importedModel,
      stocks: [{ id: 's1', name: 'Population', initialEquation: '1000', sectorId: 'sec1' }],
      sectors: [{ id: 'sec1', name: 'Demographics', color: '#3498DB' }],
    };
    const prepared = prepareNewModelJson(legacy);
    expect(prepared.subModels).toEqual([{ id: 'sec1', name: 'Demographics', color: '#3498DB', headlineVariableId: null }]);
    expect(prepared.stocks[0].subModelId).toBe('sec1');
  });

  test('causal links implied by equations are backfilled, and inform the layout', () => {
    const prepared = prepareNewModelJson(importedModel);
    // 'births' references Population, so that link is recorded rather than
    // left for the canvas to infer.
    expect(prepared.causalLinks.some(l => l.fromId === 's1' && l.toId === 'f1')).toBe(true);
  });

  test('a blank new model (no JSON at all) passes straight through as undefined', () => {
    expect(prepareNewModelJson(null)).toBeUndefined();
    expect(prepareNewModelJson(undefined)).toBeUndefined();
  });

  test('the input model object is never mutated', () => {
    const before = JSON.stringify(importedModel);
    prepareNewModelJson(importedModel);
    expect(JSON.stringify(importedModel)).toBe(before);
  });

  // Every built-in template ships with graph.nodes: {} — without this step
  // they'd all open on the autoPosition fallback. A template's own
  // graph.nodes: {} is exactly the "nothing positioned at all" case
  // (layoutPipeline.js's hasMeaningfulLayout), which now runs the SAME
  // SD-aware pipeline the manual "Layout → Tidy unpinned" menu item does — full parity
  // (ADR-030) includes that pipeline's own satellite exclusion: a
  // single-consumer constant renders docked to its consumer (a live
  // position, computed from the consumer every render, never stored) and
  // deliberately gets NO graph.nodes entry of its own, same as it
  // wouldn't after clicking the button. So "every variable has a
  // position" only holds for the variables this pipeline actually
  // positions — every NON-satellite one.
  test.each(referenceModels.map(rm => [rm.name, rm]))('template %s opens with a position for every non-satellite variable', (_name, template) => {
    const { id: _id, name: _n, description: _d, ...modelJson } = template;
    const { graph } = prepareNewModelJson(modelJson);
    const satelliteIds = new Set(classifySatelliteConstants(modelJson).keys());
    const ids = ['stocks', 'flows', 'auxiliaries', 'constants', 'tableFunctions']
      .flatMap(k => (modelJson[k] || []).map(v => v.id))
      .filter(id => !satelliteIds.has(id));
    expect(ids.length).toBeGreaterThan(0);
    for (const id of ids) expect(graph.nodes[id]).toBeDefined();
  });

  // Docking remains a render operation. Persisting the primary anchor avoids
  // a later open backfilling it with a different layout.
  test('a single-consumer constant keeps its docking classification and a stable saved anchor', () => {
    const model = {
      stocks: [{ id: 's1', name: 'Population', initialEquation: '1000' }],
      flows: [{ id: 'f1', name: 'births', equation: 'rate*Population', sourceStockId: null, destStockId: 's1' }],
      auxiliaries: [], constants: [{ id: 'c1', name: 'rate', value: 0.1 }],
      tableFunctions: [], causalLinks: [],
    };
    const prepared = prepareNewModelJson(model);
    const { graph } = prepared;
    expect(graph.nodes.s1).toBeDefined();
    expect(graph.nodes.f1).toBeDefined();
    expect(classifySatelliteConstants(prepared).get('c1')).toBe('f1');
    expect(graph.nodes.c1).toEqual({ x: expect.any(Number), y: expect.any(Number) });
    expect(prepareNewModelJson(JSON.parse(JSON.stringify(prepared))).graph.nodes).toEqual(graph.nodes);
  });
});
