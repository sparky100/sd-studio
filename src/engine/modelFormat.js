// The model file format's version — what a model needs from whatever reads it.
//
// A model saved by a newer Loop can use something an older reader does not
// know: a new function, chiefly. The Loop MCP server is the reader that
// lags (it is a copy of the engine on the user's computer, updated only
// when they download it again), and without this it would report such a
// model as invalid ("'TREND' is not a function") — a misleading error for
// what is really "this server is out of date".
//
// Export JSON and the MCP's own saves stamp the file with `loopFormat`; a
// reader whose MODEL_FORMAT_VERSION is lower says to update instead.
//
// BUMP MODEL_FORMAT_VERSION whenever a model can contain something an
// older engine cannot read. tests/engine/modelFormat.test.js pins the
// function catalog, so adding a function fails that test until the
// version is bumped and the pin updated together.

import { FUNCTION_CATALOG } from './equations.js';

export const MODEL_FORMAT_VERSION = 7;

// The field a model file carries its format version in. A file-level
// field, like `scenarios`: it is stripped on import and never stored in
// model_json.
export const FORMAT_FIELD = 'loopFormat';

// What MODEL_FORMAT_VERSION currently covers: the functions an equation
// may call, and syntax or behaviour an older engine cannot read correctly:
//   v2: the marked-dimension partial reduction `SUM(x[Region!])`
//   v3: SAMPLE_ON_CHANGE
//   v4: ARCSIN, ARCCOS, ARCTAN, FLOOR
//   v5: PINK_NOISE
//   v6: RAMP's third argument (`end`) stops the rise; older engines parsed it
//       and ignored it, so the same equation produced a different run.
//   v7: DATA(series[, fallback]) reads an imported series held in an evidence
//       record (seriesName, between, unit). An older engine reports DATA as an
//       unknown function.
// (The model's sections are covered too, but new sections are ignored safely
// by older readers, so they do not need a bump.)
export function formatFingerprint() {
  return FUNCTION_CATALOG.map(f => f.name).sort().join(',');
}

// The format version a file says it needs, or null when it does not say
// (a file from before stamping, or written by hand).
export function fileFormatVersion(model) {
  const v = Number(model?.[FORMAT_FIELD]);
  return Number.isInteger(v) && v > 0 ? v : null;
}

// True when the file needs a newer reader than this one.
export function isNewerFormat(model, readerVersion = MODEL_FORMAT_VERSION) {
  const v = fileFormatVersion(model);
  return v !== null && v > readerVersion;
}
