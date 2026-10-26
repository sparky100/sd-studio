// Phase 5 live-AI evaluation: a human-scored record checker, NOT an AI grader.
// Usage: node scripts/phase5-scorecard.mjs path/to/trials.json
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export const DIMENSIONS = Object.freeze([
  'structure', 'equations', 'behaviour', 'editSafety', 'transparency', 'usability',
]);
export const GATES = Object.freeze([
  'validation', 'simulation', 'conservation', 'curatedDataPreserved', 'noInventedSources',
]);

export function evaluateTrial(trial) {
  if (!trial || typeof trial !== 'object' || Array.isArray(trial)) {
    return { id: null, status: 'invalid', reasons: ['Trial must be a JSON object.'] };
  }
  const reasons = [];
  const required = ['id', 'case', 'workflow', 'prompt', 'providerModel', 'appVersion', 'responsePath', 'modelPath', 'reviewer'];
  for (const field of required) {
    if (typeof trial[field] !== 'string' || !trial[field].trim()) {
      reasons.push(`Missing ${field}.`);
    }
  }
  const scores = trial.scores || {};
  let total = 0;
  let allScored = true;
  let materialFailure = false;
  for (const dimension of DIMENSIONS) {
    const value = scores[dimension];
    if (value === null || value === undefined) {
      allScored = false;
      reasons.push(`Not scored: ${dimension}.`);
    } else if (!Number.isInteger(value) || value < 0 || value > 2) {
      reasons.push(`Invalid ${dimension} score: use integer 0, 1 or 2.`);
      allScored = false;
    } else {
      total += value;
      if (value === 0) materialFailure = true;
    }
  }
  const gates = trial.gates || {};
  let allChecked = true;
  for (const gate of GATES) {
    if (gates[gate] === false) {
      materialFailure = true;
      reasons.push(`Failed gate: ${gate}.`);
    } else if (gates[gate] !== true) {
      allChecked = false;
      reasons.push(`Not checked: ${gate}.`);
    }
  }
  if (allScored && total < 10) {
    materialFailure = true;
    reasons.push(`Score ${total}/12 is below the 10/12 threshold.`);
  }
  // Don't mark malformed or undocumented trials as passed, even if their
  // optional scores look positive. Explicit failures remain failures.
  const invalid = reasons.some(r => r.startsWith('Missing ') || r.startsWith('Invalid '));
  const status = invalid ? 'invalid' : materialFailure ? 'fail' : allScored && allChecked ? 'pass' : 'pending';
  return { id: trial.id || null, case: trial.case || null, workflow: trial.workflow || null,
    status, score: allScored ? total : null, reasons };
}

export function evaluateBatch(trials) {
  if (!Array.isArray(trials)) throw new TypeError('Expected a JSON array of trial records.');
  const results = trials.map(evaluateTrial);
  const counts = Object.fromEntries(['pass', 'fail', 'pending', 'invalid'].map(
    status => [status, results.filter(r => r.status === status).length],
  ));
  return { total: results.length, counts, results };
}

function main() {
  const file = process.argv[2];
  if (!file) {
    console.error('Usage: node scripts/phase5-scorecard.mjs path/to/trials.json');
    process.exitCode = 2;
    return;
  }
  try {
    const batch = evaluateBatch(JSON.parse(readFileSync(file, 'utf8')));
    console.log(JSON.stringify(batch, null, 2));
    if (batch.counts.invalid) process.exitCode = 1;
  } catch (error) {
    console.error(error.message);
    process.exitCode = 2;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
