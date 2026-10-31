// The simulation worker is kept between runs (src/ui/execute/useSimulation.js),
// so its per-model caches (modelCache.js) live on across runs. A cache must not
// change a result. This runs one worker through model A, model B and model A
// again, and checks each reply against the results baseline, which is recorded
// from a fresh engine.
import { describe, test, expect, vi, afterAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { digestRun } from '../../src/engine/runDigest.js';
import { fixtureBaselineEntries } from './baselineFixtures.js';

const BASELINE = join(__dirname, 'fixtures', 'results-baseline.json');
const expected = JSON.parse(readFileSync(BASELINE, 'utf8'));

// The same run settings the results baseline uses.
function configFor(model) {
  const ed = model.experimentDefaults || {};
  return {
    stopTime: ed.stopTime ?? 100,
    dt: ed.dt ?? 0.25,
    integrationMethod: ed.integrationMethod || 'rk4',
    warmupPeriod: ed.warmupPeriod ?? 0,
    seed: ed.seed ?? 12345,
    stochasticTerms: !!ed.stochasticTerms,
    outputVariables: ed.outputVariables || [],
    timeUnit: ed.timeUnit,
    startDate: ed.startDate,
  };
}

// Load the worker's message handler into a stand-in `self`, as a browser
// worker would have it. The worker is loaded once, so every run below goes
// through the same module instance and its caches.
async function startWorker() {
  const posted = [];
  const fakeSelf = { postMessage: (msg) => posted.push(msg) };
  vi.stubGlobal('self', fakeSelf);
  await import('../../src/engine/worker.js');
  return {
    // Like postMessage, the model is copied, not shared.
    async send(data) {
      posted.length = 0;
      await fakeSelf.onmessage({ data: structuredClone(data) });
      return posted;
    },
  };
}

afterAll(() => { vi.unstubAllGlobals(); });

describe('one simulation worker, kept between runs', () => {
  const entries = Object.fromEntries(fixtureBaselineEntries(configFor).map(e => [e.key, e]));

  test('A, B, then A again on one worker gives the baseline digests', async () => {
    const worker = await startWorker();
    const sequence = ['fx-sir-minimal', 'fx-small-predator-prey', 'fx-sir-minimal'];
    for (const [i, key] of sequence.entries()) {
      const { model, config } = entries[key];
      const replies = await worker.send({ type: 'RUN', id: i + 1, modelSnapshot: model, config });
      const result = replies.find(m => m.type === 'RESULT');
      expect(result.id).toBe(i + 1);
      expect(digestRun(result.result)).toBe(expected[key]);
    }
  });
});
