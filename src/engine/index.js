// Public interface to the Loop simulation engine.
// buildModel(modelJson, config) is the ONLY entry point for UI code and tests.

import { validateModel } from './validator.js';
import { cachedValidationErrors } from './modelCache.js';
import { runModel } from './integrator.js';

export function buildModel(modelJson, config = {}) {
  const { experimentDefaults = {} } = modelJson || {};
  const mergedConfig = { ...experimentDefaults, ...config };

  // The full validation (errors AND warnings) is computed only if a caller
  // asks for it. Running needs only the blocking errors, which are cached
  // per model structure (modelCache.js) — the same errors, without the
  // warnings pass, and computed once for every variant of a batch.
  let fullValidation = null;

  return {
    validate() {
      if (!fullValidation) fullValidation = validateModel(modelJson);
      return fullValidation;
    },

    // The errors that stop the model running.
    errors() {
      return cachedValidationErrors(modelJson);
    },

    run() {
      const errors = cachedValidationErrors(modelJson);
      if (errors.length > 0) {
        throw new Error(
          `Model has validation errors. Call validate() first.\n` +
          errors.join('\n')
        );
      }
      return runModel(modelJson, mergedConfig);
    },
  };
}
