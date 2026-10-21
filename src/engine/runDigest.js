// A digest of a run's results — every recorded value, hashed.
//
// Used by the results baseline (tests/engine/resultsBaseline.test.js) to
// assert that a performance change to the engine has not moved a single
// number. A digest rather than the raw series, so the committed
// expectation file stays small; but a digest of EVERYTHING, so any change
// to any value fails.
//
// Pure: no React, no DOM, no Supabase.
import { createHash } from 'node:crypto';

/**
 * A stable digest of a run's results.
 *
 * Every recorded time-series point and every final value goes in, in a
 * fixed order, with full precision — so the hash changes if any value
 * changes, however slightly. The series are sorted by id, and the time
 * axis by index, so the digest does not depend on object key order.
 */
export function digestRun(result) {
  if (!result) return 'no-result';
  const parts = [];
  const axis = result.timeAxis || [];
  parts.push(`axis:${axis.length}:${axis.join(',')}`);

  const ids = Object.keys(result.timeSeries || {}).sort();
  for (const id of ids) {
    const series = result.timeSeries[id];
    const values = Array.isArray(series)
      ? series
      : Object.keys(series || {}).sort().map(k => `${k}=${series[k]}`);
    parts.push(`${id}:${values.map(v => (v === null || v === undefined ? 'null' : String(v))).join('|')}`);
  }

  const final = result.finalState || {};
  for (const id of Object.keys(final).sort()) {
    const v = final[id];
    parts.push(`final:${id}:${v && typeof v === 'object' ? JSON.stringify(v) : String(v)}`);
  }

  return createHash('sha256').update(parts.join('\n')).digest('hex').slice(0, 32);
}

export default digestRun;
