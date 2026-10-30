// The fixture models in the results baseline, shared by the baseline test
// and scripts/writeResultsBaseline.mjs so both run them the same way.
//
// Every tests/fixtures/*.json model that runs is in the baseline. Keys are
// `fx-<file name without .json>`. Some fixtures are skipped:
//   - supplier-layout-topology.json: a layout-only topology. It has no
//     runnable equations and fails validation (an initial value depends on
//     an auxiliary), so it is only used by the layout tests.
//
// A few fixtures also run under the other integration method, because
// RK4 and Euler are separate code paths:
//   - small-predator-prey (RK4 by default) runs as `__euler`
//   - sir-minimal (Euler by default) runs as `__rk4`
//   - table-fn-clinic (RK4 by default) runs as `__euler`
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const FIXTURE_DIR = join(here, '..', 'fixtures');

const LAYOUT_ONLY = new Set(['supplier-layout-topology.json']);

const OTHER_METHOD = {
  'small-predator-prey': 'euler',
  'sir-minimal': 'rk4',
  'table-fn-clinic': 'euler',
};

function readFixture(file) {
  return JSON.parse(readFileSync(join(FIXTURE_DIR, file), 'utf8'));
}

/**
 * The baseline entries for the fixture models, in a stable order.
 * `configFor` is the caller's own run-config builder, so the baseline
 * and the writer keep using the same one.
 */
export function fixtureBaselineEntries(configFor) {
  const entries = [];
  const files = readdirSync(FIXTURE_DIR).filter(f => f.endsWith('.json')).sort();
  for (const file of files) {
    if (LAYOUT_ONLY.has(file)) continue;
    const name = file.replace(/\.json$/, '');
    const model = readFixture(file);
    entries.push({ key: `fx-${name}`, model, config: configFor(model) });
    if (OTHER_METHOD[name]) {
      const other = readFixture(file);
      entries.push({
        key: `fx-${name}__${OTHER_METHOD[name]}`,
        model: other,
        config: { ...configFor(other), integrationMethod: OTHER_METHOD[name] },
      });
    }
  }
  return entries;
}
