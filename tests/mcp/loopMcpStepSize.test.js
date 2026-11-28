import { describe, test, expect } from 'vitest';
import { checkStepSize } from '../../mcp/src/tools.js';
import { studyModelConvergence, DT_STUDY_BUDGET } from '../../src/engine/studyModelConvergence.js';
import { referenceModels } from '../../src/data/referenceModels.js';

const bass = referenceModels.find(m => m.id === 'ref-bass-diffusion');
const predatorPrey = (() => { const m = referenceModels.find(m => m.id === 'ref-predator-prey'); return { ...m, experimentDefaults: { ...m.experimentDefaults, stopTime: 200, dt: 0.05 } }; })(); // the template now ships a finer DT; this test needs the coarse one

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

  // Each call intentionally executes 180,000 steps before reaching the budget;
  // checking both text and JSON is a long functional test, not a speed gate.
  test('a run too long to refine within the budget gets no recommendation, and says why', async () => {
    const out = JSON.parse(await checkStepSize({ model: bass, stopTime: 6000, format: 'json' }));
    expect(out.recommendedDt).toBeNull();
    expect(out.reason).toMatch(/execution limit/);
    expect(await checkStepSize({ model: bass, stopTime: 6000 })).toMatch(/No DT recommendation\. The assessment reached its execution limit\./);
  }, 30_000);

  test('reports each halving with the series that moved most and whether it passed', async () => {
    const out = JSON.parse(await checkStepSize({ model: predatorPrey, format: 'json' }));
    expect(out.halvings).toHaveLength(2);
    // The study judges the stocks only, so the series that moved most is a
    // stock (the flows that feed it are not compared).
    expect(out.halvings[0]).toMatchObject({ coarseDt: 0.05, fineDt: 0.025, withinTolerance: false, variable: 'predator' });
    expect(out.halvings[0].relative).toBeGreaterThan(0.01);
    expect(out.tolerance).toBe(0.01);
    expect(out.stoppedAtStepLimit).toBe(false);
  });

  test('says when it stopped at the step limit, and still reports the halvings it ran', async () => {
    const out = JSON.parse(await checkStepSize({ model: bass, stopTime: 6000, format: 'json' }));
    expect(out.stoppedAtStepLimit).toBe(true);
    expect(out.stepLimit).toBe(DT_STUDY_BUDGET.maxTotalSteps);
    expect(out.halvings.length).toBeGreaterThan(0);
    expect(await checkStepSize({ model: bass, stopTime: 6000 })).toMatch(/200,000 steps across its runs/);
  }, 30_000);

  test('a model with errors is not checked', async () => {
    const text = await checkStepSize({ model: { name: 'bad', stocks: [{ id: 's', name: 'S', initialEquation: 'foo' }] } });
    expect(text).toMatch(/error/i);
  });
});
