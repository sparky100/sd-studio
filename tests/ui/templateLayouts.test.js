import { describe, test, expect } from 'vitest';
import { referenceModels } from '../../src/data/referenceModels.js';
import { prepareNewModelJson } from '../../src/ui/shared/prepareNewModelJson.js';
import { resolveImportPolarities } from '../../src/ui/shared/importPolarities.js';
import { classifySatelliteConstants } from '../../src/ui/visual-designer/satellites.js';
import { buildLayoutMetricsInput, computeLayoutMetrics } from '../../src/ui/visual-designer/layoutMetrics.js';

// Every template, laid out the way a new model made from it is: no node may
// sit on top of another, and no two may nearly touch.
function created(template) {
  const { id, name, description, ...json } = JSON.parse(JSON.stringify(template));
  return prepareNewModelJson(resolveImportPolarities(json).model, { canvasAspectRatio: 1.7 });
}

describe('Template diagrams are laid out cleanly', () => {
  for (const template of referenceModels) {
    test(`${template.name}: no overlapping nodes`, () => {
      const model = created(template);
      const m = computeLayoutMetrics(buildLayoutMetricsInput(model, model.graph.nodes, { satelliteByConstantId: classifySatelliteConstants(model) }));
      expect(m.nodeOverlapCount).toBe(0);
    });
  }

  test('templates that ship a saved layout keep every variable on the canvas', () => {
    for (const template of referenceModels) {
      const model = created(template);
      for (const key of ['stocks', 'flows', 'auxiliaries', 'tableFunctions']) {
        for (const v of model[key] || []) {
          const p = model.graph.nodes[v.id];
          expect(p && Number.isFinite(p.x) && Number.isFinite(p.y), `${template.name}: ${v.id} has no position`).toBe(true);
        }
      }
    }
  });
});
