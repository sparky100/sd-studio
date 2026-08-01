// Maps a simulation error message (src/engine/equations.js /
// src/engine/integrator.js — the exact strings thrown there, unmodified,
// end up as ExecutePanel's `error` string) back to the model variable it
// names, so the error banner can link straight to the impacted item instead
// of leaving the user to search the model for a name buried in the text.
//
// Deliberately conservative: a message is only linkable if the captured
// name matches a REAL variable in this model. Several other engine error
// messages also quote a token in single quotes that is not a variable name
// at all (an operator, a token type, a units character — see
// src/engine/equations.js's other throw sites) — matching those against the
// model would either find nothing (safe no-op) or, worse, coincidentally
// match an unrelated same-named variable. The name check is what makes
// broad-looking patterns like PARSE_ERROR_PREFIX safe to keep loose.
const PATTERNS = [
  /^Variable '([^']+)' not found in scope$/,
  /^Unknown variable '([^']+)'$/,
  /^Variable '([^']+)': references unknown subscript range/,
  // integrator.js's per-equation parse-error wrapper: "${varName}: equation
  // parse error — ${r.error}" -- varName here is NOT quoted (it's a raw
  // variable name used as a message prefix), so this is the one pattern
  // that isn't itself proof of a real variable; the model lookup below is
  // what actually validates it.
  /^([^:]+): equation parse error —/,
];

const LIST_KEY = { stock: 'stocks', flow: 'flows', auxiliary: 'auxiliaries', constant: 'constants', tableFunction: 'tableFunctions' };

// Finds the model variable an error message names, if any.
// Returns { id, kind, name } or null.
export function findErrorVariable(model, errorMessage) {
  if (!model || typeof errorMessage !== 'string') return null;

  let candidate = null;
  for (const re of PATTERNS) {
    const m = errorMessage.match(re);
    if (m) { candidate = m[1].trim(); break; }
  }
  if (!candidate) return null;

  for (const kind of Object.keys(LIST_KEY)) {
    const found = (model[LIST_KEY[kind]] || []).find(v => v.name === candidate);
    if (found) return { id: found.id, kind, name: found.name };
  }
  return null;
}
