// The runs a published simulator makes, and the fingerprint of them. The
// owner's publish step and the visitor's page both build the same runs from the
// same payload, so a stored result matches a visitor's run exactly.

import { runConfigFor } from '../execute/FitToDataPanel.jsx';
import { applyOverrides } from '../../engine/applyOverrides.js';
import { fingerprintOf } from './precomputed.js';

// The seed every published run uses, so a visitor's run and the one the owner
// precomputed are the same run.
export const PUBLISHED_SEED = 12345;

// The run config for a published model: what the page uses for every run.
export function publishedConfig(model) {
  const ed = model?.experimentDefaults || {};
  return { ...runConfigFor(model), seed: ed.seed ?? PUBLISHED_SEED };
}

// The runs the page makes: the baseline first, then one per case. `key` is the
// name the stored file uses ('baseline' or the case id).
export function publishedRuns(model, cases) {
  const config = publishedConfig(model);
  const clone = m => JSON.parse(JSON.stringify(m));
  return [
    { key: 'baseline', label: 'Baseline', modelJson: clone(model), config },
    ...(cases || []).map(c => ({
      key: c.id,
      label: c.name,
      modelJson: applyOverrides(clone(model), c.overrides || {}).model,
      config,
    })),
  ];
}

// The fingerprint for a published model's runs: the model, the config and the
// cases' overrides. The owner stores it at publish time; the page computes the
// same from the same payload, and uses the stored results only when they match.
export function publishedFingerprint(model, cases) {
  return fingerprintOf({
    model,
    config: publishedConfig(model),
    cases: (cases || []).map(c => ({ id: c.id, overrides: c.overrides || {} })),
  });
}
