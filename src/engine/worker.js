// Web Worker entry point — runs the simulation engine off the main thread.
// No React, no DOM, no Supabase allowed here.

import { buildModel } from './index.js';
import { runBatch } from './batchRun.js';
import { calibrateModel } from './calibrate.js';
import { computeLoopDominance } from './loopDominance.js';
import { loopRanking } from './loopDominanceSummary.js';

// 4D: a calibration run's cancel is cooperative (checked between
// evaluations), not a hard `worker.terminate()` — a long calibration run
// still has a meaningful "best result so far" worth reporting on cancel,
// unlike terminating mid-RUN_BATCH which just discards everything.
let calibrationCancelled = false;

self.onmessage = async function (event) {
  const { type, modelSnapshot, config } = event.data;

  if (type === 'CANCEL_CALIBRATE') {
    calibrationCancelled = true;
    return;
  }

  if (type === 'RUN') {
    try {
      const engine = buildModel(modelSnapshot, config);
      const result = engine.run();
      self.postMessage({ type: 'RESULT', result });
    } catch (e) {
      self.postMessage({ type: 'ERROR', message: e.message, stack: e.stack });
    }
  }

  // Which loops matter in a finished run, for the Design canvas — scored
  // here so a large model's loop scoring never blocks the canvas. Only the
  // ranking (plain, small) comes back, not the per-interval shares.
  if (type === 'LOOP_RANKING') {
    try {
      const ranking = loopRanking(computeLoopDominance(modelSnapshot, event.data.result));
      self.postMessage({ type: 'LOOP_RANKING_RESULT', ranking });
    } catch (e) {
      self.postMessage({ type: 'ERROR', message: e.message, stack: e.stack });
    }
  }

  if (type === 'RUN_BATCH') {
    const { runs } = event.data;
    try {
      const results = runBatch(runs, (done, total, label) => {
        self.postMessage({ type: 'BATCH_PROGRESS', done, total, label });
      });
      self.postMessage({ type: 'BATCH_RESULT', results });
    } catch (e) {
      self.postMessage({ type: 'ERROR', message: e.message, stack: e.stack });
    }
  }

  if (type === 'CALIBRATE') {
    const { paramSpecs, maxEvaluations, restarts, seed } = event.data;
    calibrationCancelled = false;
    try {
      const outcome = calibrateModel(modelSnapshot, paramSpecs, config, {
        maxEvaluations, restarts, seed,
        isCancelled: () => calibrationCancelled,
        onProgress: (evaluations, total, bestPayoff) => {
          self.postMessage({ type: 'CALIBRATE_PROGRESS', evaluations, total, bestPayoff });
        },
      });
      self.postMessage({ type: 'CALIBRATE_RESULT', outcome, cancelled: calibrationCancelled });
    } catch (e) {
      self.postMessage({ type: 'ERROR', message: e.message, stack: e.stack });
    }
  }

  if (type === 'RUN_ANIMATED') {
    const { batchSize = 50 } = event.data;
    try {
      const engine = buildModel(modelSnapshot, config);
      // Run in batches and post progress
      const allSeries = {};
      const allTimeAxis = [];
      let stepsDone = 0;
      const stepsTotal = Math.round((config.stopTime || 100) / (config.dt || 0.25));

      // Run completely and batch-post (simplified animated mode)
      const result = engine.run();
      self.postMessage({ type: 'RESULT', result });
    } catch (e) {
      self.postMessage({ type: 'ERROR', message: e.message, stack: e.stack });
    }
  }
};
