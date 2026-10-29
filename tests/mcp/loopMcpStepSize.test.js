import { describe, test, expect } from 'vitest';
import { checkStepSize } from '../../mcp/src/tools.js';
import { studyModelConvergence, DT_STUDY_BUDGET } from '../../src/engine/studyModelConvergence.js';
import { referenceModels } from '../../src/data/referenceModels.js';

const bass = referenceModels.find(m => m.id === 'ref-bass-diffusion');
const predatorPrey = referenceModels.find(m => m.id === 'ref-predator-prey');

describe('loop_check_step_size', () => {
  test('a model that settles gets a suggested DT and the DTs tested', async () => {
    const text = await checkStepSize({ model: bass });
    expect(text).toMatch(/^Checked the step size of "Bass Diffusion" \(DT 0\.1\)/);
    expect(text).toMatch(/Suggested DT: 0\.05\./);
    expect(text).toMatch(/already agrees with half of it within 1%/);
    expect(text).toMatch(/Tested DTs: 0\.1, 0\.05, 0\.025\./);
  });

  test('says when the run\'s own DT moves the results', async () => {
    const text = await checkStepSize({ model: predatorPrey });
    expect(text).toMatch(/move by more than 1% when it is halved/);
    expect(text).toMatch(/\(over 1%\)/);
  });

  test('gives the same answer as Run Settings\' DT assessment', async () => {
    const out = JSON.parse(await checkStepSize({ model: predatorPrey, format: 'json' }));
    const app = await studyModelConvergence(predatorPrey, DT_STUDY_BUDGET);
    expect(out.status).toBe(app.status);
    expect(out.recommendedDt).toBe(app.recommendedDt);
    expect(out.testedDts).toEqual(app.runs.map(r => r.dt));
    expect(out.currentDt).toBe(0.05);
  });

  test('a run too long to refine within the budget gets no recommendation, and says why', async () => {
    const out = JSON.parse(await checkStepSize({ model: bass, stopTime: 6000, format: 'json' }));
    expect(out.recommendedDt).toBeNull();
    expect(out.reason).toMatch(/execution limit/);
    expect(await checkStepSize({ model: bass, stopTime: 6000 })).toMatch(/No DT recommendation\. The assessment reached its execution limit\./);
  });

  test('a model with errors is not checked', async () => {
    const text = await checkStepSize({ model: { name: 'bad', stocks: [{ id: 's', name: 'S', initialEquation: 'foo' }] } });
    expect(text).toMatch(/error/i);
  });
});
