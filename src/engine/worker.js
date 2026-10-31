// Web Worker entry point — runs the simulation engine off the main thread.
// No React, no DOM, no Supabase allowed here.

import { buildModel } from './index.js';
import { runBatch } from './batchRun.js';
import { calibrateModel } from './calibrate.js';
import { computeLoopDominance } from './loopDominance.js';
import { loopRanking } from './loopDominanceSummary.js';
import { runFullLoopAnalysis } from './fullLoopAnalysis.js';
import { validateModel } from './validator.js';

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
    // The page keeps this worker between runs and drops any reply whose id
    // is not its latest run, so every reply to a run echoes that run's id.
    const runId = event.data.id;
    try {
      // RUN_PROGRESS lets the page show a long run's progress and time
      // left. At most every 200 ms: a quick run posts none before its
      // RESULT.
      const startedAt = Date.now();
      let last = startedAt;
      const onProgress = (done, total) => {
        const now = Date.now();
        if (now - last < 200 || done >= total) return;
        last = now;
        self.postMessage({ type: 'RUN_PROGRESS', id: runId, done, total, elapsedMs: now - startedAt });
      };
      const engine = buildModel(modelSnapshot, { ...config, onProgress });
      const result = engine.run();
      self.postMessage({ type: 'RESULT', id: runId, result });
    } catch (e) {
      self.postMessage({ type: 'ERROR', id: runId, message: e.message, stack: e.stack });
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

  // Full loop analysis (ADR-040): a special run that records the model's
  // delays, then the strongest-path loop search. Only the dominance comes
  // back (not the run's recorded call trace).
  if (type === 'FULL_LOOP_ANALYSIS') {
    try {
      let last = 0;
      const out = runFullLoopAnalysis(modelSnapshot, config, {
        target: event.data.target || null,
        onProgress: (phase, done, total) => {
          const now = Date.now();
          if (now - last < 150 && done < total) return;
          last = now;
          self.postMessage({ type: 'FULL_LOOP_ANALYSIS_PROGRESS', phase, done, total });
        },
      });
      self.postMessage({ type: 'FULL_LOOP_ANALYSIS_RESULT', dominance: out.dominance, run: out.run });
    } catch (e) {
      self.postMessage({ type: 'ERROR', message: e.message, stack: e.stack });
    }
  }

  // A model library card's counts and health, worked out off the page so
  // opening the library never waits on validating large models.
  if (type === 'MODEL_SUMMARY') {
    try {
      const { errors, warnings } = validateModel(modelSnapshot);
      self.postMessage({
        type: 'MODEL_SUMMARY_RESULT', id: event.data.id,
        summary: { stocks: (modelSnapshot.stocks || []).length, flows: (modelSnapshot.flows || []).length, errors: errors.length, warnings: warnings.length },
      });
    } catch (e) {
      self.postMessage({ type: 'MODEL_SUMMARY_RESULT', id: event.data.id, summary: null, message: e.message });
    }
  }

  if (type === 'RUN_BATCH') {
    const { runs, streamItems } = event.data;
    try {
      // With streamItems, each finished run is posted as it lands
      // (BATCH_ITEM), so the page can draw the first result while the rest
      // are still running — and the closing BATCH_RESULT then carries no
      // results, because the caller already has every one of them and a
      // big model's results are not worth copying across twice.
      const results = runBatch(runs, (done, total, label, entry) => {
        if (streamItems) self.postMessage({ type: 'BATCH_ITEM', index: done - 1, entry });
        self.postMessage({ type: 'BATCH_PROGRESS', done, total, label });
      });
      self.postMessage({ type: 'BATCH_RESULT', results: streamItems ? null : results });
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
