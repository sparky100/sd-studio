import { test, expect } from 'vitest';
import topology from '../fixtures/supplier-layout-topology.json';
import { ensureImportedModelLayout } from '../../src/ui/visual-designer/layoutPipeline.js';
import { initialSubModelGeometry } from '../../src/ui/visual-designer/initialSubModelLayout.js';
import { buildGraphFromModel, applySubModelFoldChanges } from '../../src/ui/visual-designer/VisualDesigner.jsx';
import { classifySatelliteConstants, applySatelliteDocking } from '../../src/ui/visual-designer/satellites.js';
import { refitSubModelContainers, containerRects, containerConflicts, fixedSubModels } from '../../src/ui/visual-designer/subModelCollisions.js';

const kinds = ['stocks', 'flows', 'auxiliaries', 'constants', 'tableFunctions'];
function drawn(model, visibleTypes = null) {
  return refitSubModelContainers(applySatelliteDocking(buildGraphFromModel(model).nodes,
    classifySatelliteConstants(model), { visibleTypes }), { boundingKinds: visibleTypes, anchorKinds: null });
}
const expandAll = Object.fromEntries(topology.subModels.map(sm => [sm.id, false]));

test('supplier topology starts compact and collision-free, with identical anchors in planning and rendering', () => {
  expect(kinds.flatMap(k => topology[k])).toHaveLength(385);
  expect(topology.causalLinks).toHaveLength(648);
  expect(classifySatelliteConstants(topology).size).toBe(119);
  const initial = ensureImportedModelLayout(topology);
  const plan = initialSubModelGeometry(initial);
  const rendered = drawn(initial);
  expect(fixedSubModels(plan.nodes, new Set()).size).toBe(0);
  expect(containerConflicts(containerRects(rendered))).toEqual([]);
  expect(plan.rects.map(r => [r.id, r.x, r.y])).toEqual(containerRects(rendered).map(r => [r.id, r.x, r.y]));
  const xs = plan.rects.map(r => r.x), ys = plan.rects.map(r => r.y);
  const width = Math.max(...xs) - Math.min(...xs) + 160;
  const height = Math.max(...ys) - Math.min(...ys) + 64;
  expect(width / height).toBeGreaterThan(0.7);
  expect(width / height).toBeLessThan(3);
  expect(ensureImportedModelLayout(topology)).toEqual(initial);
  expect(initial.graph.ghosts).toBeUndefined();
  expect(initial.graph.pinnedIds).toBeUndefined();
});

test('all supplier positions persist on the first preparation and remain unchanged on reopening', () => {
  const initial = ensureImportedModelLayout(topology);
  expect(Object.keys(initial.graph.nodes)).toHaveLength(385);
  const saved = JSON.parse(JSON.stringify(initial));
  expect(ensureImportedModelLayout(saved)).toBe(saved);
  expect(containerRects(drawn(saved))).toEqual(containerRects(drawn(initial)));
  for (const key of kinds) expect(initial[key]).toBe(topology[key]);
});

test.each([[null], [['stock', 'flow', 'auxiliary', 'tableFunction']], [['stock', 'flow']]])(
  'supplier expansion resolves every movable conflict with visibility %j', visibleTypes => {
    const initial = ensureImportedModelLayout(topology);
    const expanded = applySubModelFoldChanges(initial, expandAll, { visibleTypes });
    const nodes = drawn(expanded, visibleTypes);
    const fixed = fixedSubModels(nodes, new Set(), new Set(), { boundingKinds: visibleTypes });
    const conflicts = containerConflicts(containerRects(nodes));
    expect(conflicts.filter(([a, b]) => !fixed.has(a.id) || !fixed.has(b.id))).toEqual([]);
    expect(conflicts).toEqual([]);
    expect(fixed.size).toBe(0);
    const hosts = new Map(containerRects(nodes).map(r => [r.id, r]));
    const byId = new Map(nodes.map(n => [n.id, n]));
    for (const n of nodes.filter(n => n.data?.docked && !n.hidden && (!visibleTypes || visibleTypes.includes(n.type)))) {
      const host = hosts.get(byId.get(n.data.dockedConsumerId).data.subModelId);
      expect(n.position.x).toBeGreaterThanOrEqual(host.x);
      expect(n.position.y).toBeGreaterThanOrEqual(host.y);
      expect(n.position.x + 64).toBeLessThanOrEqual(host.x + host.width);
      expect(n.position.y + 22).toBeLessThanOrEqual(host.y + host.height);
    }
    const collapsed = applySubModelFoldChanges(expanded, Object.fromEntries(topology.subModels.map(sm => [sm.id, true])), { visibleTypes });
    expect(containerConflicts(containerRects(drawn(collapsed, visibleTypes)))).toEqual([]);
    for (const group of topology.subModels) {
      const members = kinds.flatMap(k => topology[k]).filter(v => v.subModelId === group.id);
      const anchor = members[0].id;
      for (const v of members) for (const axis of ['x', 'y']) {
        expect(collapsed.graph.nodes[v.id][axis] - collapsed.graph.nodes[anchor][axis])
          .toBeCloseTo(initial.graph.nodes[v.id][axis] - initial.graph.nodes[anchor][axis]);
      }
    }
  }, 15000);
