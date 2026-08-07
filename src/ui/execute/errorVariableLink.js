// Maps a simulation error (src/engine/equations.js / integrator.js) or a
// model validation message (src/engine/validator.js) back to the model
// variable it names, so an error/warning banner can link straight to the
// impacted item instead of leaving the user to search the model for a name
// buried in the text.
//
// Deliberately conservative throughout: a message is only linkable if the
// captured name matches a REAL variable in this model. Several engine error
// messages also quote a token in single quotes that is not a variable name
// at all (an operator, a token type, a units character — see
// src/engine/equations.js's other throw sites) — matching those against the
// model would either find nothing (safe no-op) or, worse, coincidentally
// match an unrelated same-named variable. The name check is what makes the
// broad-looking patterns below safe to keep loose.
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
  // integrator.js's non-finite (NaN/Infinity) guard: "Variable 'name' [or
  // 'name[element]' for a subscripted variable] evaluated to NaN at
  // TIME=... — check for ...". The optional [element] suffix is stripped
  // ([^'[]+ stops before it) so the captured candidate is the bare
  // variable name the model lookup below expects.
  /^Variable '([^'[]+)(?:\[[^\]]*\])?' evaluated to /,
  // integrator.js's non-finite guard for a stock's own initial equation:
  // "Stock 'name' [or 'name[element]'] initial equation evaluated to ...".
  /^Stock '([^'[]+)(?:\[[^\]]*\])?' initial equation evaluated to /,
];

// validator.js's messages almost always lead with the variable/item the
// message is ABOUT, quoted, before anything else -- e.g. "Flow 'disposal':
// equation parse error — ...", "'ownerName': 'x[Bad]' — 'Bad' is not an
// element of subscript range...". Every such lead-in is immediately
// followed by ': ' (see validator.js's own `'${name}': ...` construction),
// so matching up to the LAST "':'" in the message (greedy .+, not [^']+)
// finds the real closing quote even if the name itself contains an
// apostrophe (nothing stops a variable from being named e.g. "Bob's
// Rate") -- [^']+ would stop at that embedded apostrophe and truncate the
// match. Messages that don't name a single variable at all (e.g. "Circular
// dependency among auxiliaries, flows, or table functions: a, b, c",
// "Experiment: DT must be positive.") have no quote-colon pair, so no
// candidate name is produced -- same real-variable cross-check below then
// makes this safe either way.
const VALIDATION_MESSAGE_RE = /'(.+)':/;

const LIST_KEY = { stock: 'stocks', flow: 'flows', auxiliary: 'auxiliaries', constant: 'constants', tableFunction: 'tableFunctions' };

function resolveCandidate(model, candidate) {
  if (!candidate) return null;
  for (const kind of Object.keys(LIST_KEY)) {
    const found = (model[LIST_KEY[kind]] || []).find(v => v.name === candidate);
    if (found) return { id: found.id, kind, name: found.name };
  }
  return null;
}

// Finds the model variable a simulation error message names, if any.
// Returns { id, kind, name } or null.
export function findErrorVariable(model, errorMessage) {
  if (!model || typeof errorMessage !== 'string') return null;
  let candidate = null;
  for (const re of PATTERNS) {
    const m = errorMessage.match(re);
    if (m) { candidate = m[1].trim(); break; }
  }
  return resolveCandidate(model, candidate);
}

// Finds the model variable a validator.js error/warning message is about,
// if any. Returns { id, kind, name } or null.
export function findValidationMessageVariable(model, message) {
  if (!model || typeof message !== 'string') return null;
  const m = message.match(VALIDATION_MESSAGE_RE);
  return resolveCandidate(model, m ? m[1].trim() : null);
}
