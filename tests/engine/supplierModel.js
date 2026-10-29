// The electricity supplier v3 model (models/uk-electricity-supplier), the
// largest arrayed model in the repo: 89 of its 203 variables are
// subscripted over four customer segments. Shared by the results baseline
// and the benchmark register so both run it the same way.
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const MODEL = join(here, '..', '..', 'models', 'uk-electricity-supplier', 'uk_electricity_supplier_v3.json');

export function loadSupplierModel() {
  return JSON.parse(readFileSync(MODEL, 'utf8'));
}

// The model's own run settings over a shorter horizon. Its full five years
// is 8,320 steps; a quarter-year (416 steps) covers the same structure in
// a test's time budget.
export function supplierConfig(model, stopTime = 0.25) {
  const ed = model.experimentDefaults || {};
  return {
    stopTime,
    dt: ed.dt,
    integrationMethod: ed.integrationMethod,
    warmupPeriod: ed.warmupPeriod ?? 0,
    seed: ed.seed ?? 12345,
    stochasticTerms: !!ed.stochasticTerms,
    outputVariables: ed.outputVariables || [],
    timeUnit: ed.timeUnit,
    startDate: ed.startDate,
    savePer: ed.savePer,
  };
}
