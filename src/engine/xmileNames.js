// XMILE identifier rules, shared by import and export (xmile.js).
// Pure JS: no React, no DOM.
//
// XMILE v1.0 (section 3.2.2) treats a variable's name as case-insensitive,
// and treats spaces, underscores and the "\n" line breaks Stella writes into
// long names as the same character. So "Birth Rate" in a name attribute is
// the variable an equation writes as birth_rate, BIRTH_RATE or
// "Birth Rate". Loop matches names exactly, so the importer resolves every
// reference through canonicalXmileName before it reaches Loop.

// The matching key: lower case, quotes removed, and any run of spaces,
// underscores or line breaks (real or the two-character "\n") made one "_".
export function canonicalXmileName(name) {
  return String(name ?? '')
    .trim()
    .replace(/^"(.*)"$/s, '$1')
    .replace(/\\n/g, ' ')
    .replace(/[\s_]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .toLowerCase();
}

// The name Loop shows for an XMILE name attribute: line breaks become a
// space (or an underscore, when the name is written with underscores
// throughout), and runs of white space collapse. Case and underscores are
// kept, so a name round-trips as written.
export function displayXmileName(name) {
  const raw = String(name ?? '').trim();
  const usesUnderscores = raw.includes('_') && !/ /.test(raw.replace(/\\n|\n/g, ''));
  return raw
    .replace(/\\n|\r?\n/g, usesUnderscores ? '_' : ' ')
    .replace(/[ \t]+/g, ' ')
    .trim();
}

// XMILE names that are also built-ins. A Loop variable with one of these
// names is quoted on export so another tool does not read it as the
// built-in.
const XMILE_RESERVED = new Set([
  'time', 'dt', 'starttime', 'stoptime', 'pi', 'inf', 'nan',
  'if', 'then', 'else', 'and', 'or', 'not', 'mod',
]);

// How a Loop variable name is written inside an exported XMILE equation:
// spaces become underscores when that gives a plain identifier (the form
// Stella itself writes), otherwise the name is quoted.
export function xmileEquationName(name) {
  const s = String(name);
  const underscored = s.trim().replace(/\s+/g, '_');
  if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(underscored) && !XMILE_RESERVED.has(underscored.toLowerCase())) return underscored;
  return `"${s.replace(/"/g, '\\"')}"`;
}

// A collision report for export: Loop names that are different to Loop but
// the same variable to XMILE ("Rate" and "rate", "a b" and "a_b").
export function xmileNameCollisions(names) {
  const seen = new Map();
  const clashes = [];
  for (const n of names) {
    const key = canonicalXmileName(n);
    if (seen.has(key) && seen.get(key) !== n) clashes.push([seen.get(key), n]);
    else seen.set(key, n);
  }
  return clashes;
}
