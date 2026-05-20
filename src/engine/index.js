// Public interface to the SD Studio simulation engine.
// buildModel(modelJson, config) is the ONLY entry point for UI code and tests.

import { validateModel } from './validator.js';
import { parseEquation } from './equations.js';
import { runModel } from './integrator.js';

export function buildModel(modelJson, config = {}) {
  // 1. Validate
  const validationResult = validateModel(modelJson);

  // 2. Build AST cache for all equations (parsed once, not per step)
  const {
    stocks = [],
    flows = [],
    auxiliaries = [],
    constants = [],
    tableFunctions = [],
    experimentDefaults = {},
  } = modelJson || {};

  const mergedConfig = { ...experimentDefaults, ...config };

  return {
    validate() {
      return validationResult;
    },

    run() {
      if (validationResult.errors.length > 0) {
        throw new Error(
          `Model has validation errors. Call validate() first.\n` +
          validationResult.errors.join('\n')
        );
      }
      return runModel(modelJson, mergedConfig);
    },
  };
}
