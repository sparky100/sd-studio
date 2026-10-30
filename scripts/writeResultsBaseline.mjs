// Regenerate the engine's results baseline.
//
//   node scripts/writeResultsBaseline.mjs
//
// ONLY run this deliberately. It records what the engine currently
// produces, so a later change can be checked against it. Running it
// after a change would destroy the very guarantee it exists to provide.
//
// The output is a digest per model — every recorded value, hashed — so
// the file stays small while covering every number the engine produces.
import { writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildModel } from '../src/engine/index.js';
import { referenceModels } from '../src/data/referenceModels.js';
import { digestRun } from '../src/engine/runDigest.js';
import { buildStressModel } from '../tests/engine/stressModel.js';
import { loadSupplierModel, supplierConfig } from '../tests/engine/supplierModel.js';
import { fixtureBaselineEntries } from '../tests/engine/baselineFixtures.js';

const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, '..', 'tests', 'engine', 'fixtures', 'results-baseline.json');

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

const digest = {};
for (const model of referenceModels) {
  const result = buildModel(model, configFor(model)).run();
  digest[model.id] = digestRun(result);
  console.log(`${model.id}: ${digest[model.id]}`);
}
const stress = buildStressModel({ stopTime: 200 });
digest.__stress__ = digestRun(buildModel(stress, configFor(stress)).run());
console.log(`__stress__: ${digest.__stress__}`);
const supplier = loadSupplierModel();
digest.__supplier_v3__ = digestRun(buildModel(supplier, supplierConfig(supplier)).run());
console.log(`__supplier_v3__: ${digest.__supplier_v3__}`);
for (const { key, model: fixture, config } of fixtureBaselineEntries(configFor)) {
  digest[key] = digestRun(buildModel(fixture, config).run());
  console.log(`${key}: ${digest[key]}`);
}

mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, `${JSON.stringify(digest, null, 2)}\n`);
console.log(`\nWritten to ${out}`);
