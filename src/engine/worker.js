// Web Worker entry point — runs the simulation engine off the main thread.
// No React, no DOM, no Supabase allowed here.

import { buildModel } from './index.js';
import { runBatch } from './batchRun.js';

self.onmessage = async function (event) {
  const { type, modelSnapshot, config } = event.data;

  if (type === 'RUN') {
    try {
      const engine = buildModel(modelSnapshot, config);
      const result = engine.run();
      self.postMessage({ type: 'RESULT', result });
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
