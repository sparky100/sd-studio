// Pure function — runs the engine over N model/config variants in sequence.
// Shared foundation for sensitivity analysis (item 1) and scenario comparison
// (item 2). No React, no DOM, no Supabase — safe to call from a Web Worker,
// the browser main thread, or Node tests.

import { buildModel } from './index.js';

// runs: [{ label, modelJson, config }]
// onProgress(done, total, label, entry) — optional, called after each run
// completes, with that run's own { label, result, error } entry, so a caller
// can show a result before the whole batch has finished.
// Returns: [{ label, result, error }] — exactly one entry per input run, in order.
export function runBatch(runs, onProgress) {
  const results = [];

  for (let i = 0; i < runs.length; i++) {
    const { label, modelJson, config } = runs[i];
    try {
      const engine = buildModel(modelJson, config);
      // Only the blocking errors: cached per model structure, so a batch
      // of variants validates once (modelCache.js).
      const errors = engine.errors();
      if (errors.length > 0) {
        results.push({ label, error: errors.join('; ') });
      } else {
        results.push({ label, result: engine.run() });
      }
    } catch (e) {
      results.push({ label, error: e.message });
    }
    if (onProgress) onProgress(i + 1, runs.length, label, results[i]);
  }

  return results;
}
