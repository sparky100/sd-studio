// How an element's name is written inside an equation, and repairing the
// near-misses an AI makes. Loop matches names exactly: a bare identifier
// (letters, digits, underscore) or, for any other name, the quoted form
// "Training load". An interview names elements the way people say them
// ("Training load"), and the AI tends to write Training_load or training_load,
// which the parser rejects as "isn't a variable in this model".
//
// Pure, and deliberately independent of src/engine (the MCP bundle).

const BARE = /^[A-Za-z_][A-Za-z0-9_]*$/;
const KINDS = ['stocks', 'flows', 'auxiliaries', 'constants', 'tableFunctions'];

// The text to put in an equation to refer to `name`.
export const equationRef = name => (BARE.test(name) ? name : `"${name}"`);

// Case, spaces, underscores and hyphens do not distinguish names here.
const nameKey = s => String(s ?? '').toLowerCase().replace(/[\s_\-]+/g, '');

export function modelNames(model, extra = []) {
  const names = [];
  for (const k of KINDS) for (const v of model?.[k] || []) if (v?.name) names.push(v.name);
  return [...names, ...extra];
}

// Map from near-miss key to the exact name, leaving out any key two different
// names share (a guess there would be wrong half the time).
function lookup(names) {
  const exact = new Set(names);
  const byKey = new Map();
  for (const n of exact) {
    const k = nameKey(n);
    byKey.set(k, byKey.has(k) ? null : n);
  }
  return { exact, byKey };
}

export function resolveName(name, names) {
  const { exact, byKey } = lookup(names);
  if (exact.has(name)) return name;
  return byKey.get(nameKey(name)) || null;
}

const PREFIXES = ['const_', 'stock_', 'flow_', 'aux_', 'rate_', 'var_'];

// Rewrite references in one equation that match a model name only up to case,
// spaces/underscores/hyphens or a type prefix. Everything else (spacing,
// numbers, functions, subscript elements, other names) is left as written.
// Returns { equation, fixed: [{from, to}] }.
export function fixEquationNames(equation, names) {
  if (typeof equation !== 'string' || !equation) return { equation, fixed: [] };
  const { exact, byKey } = lookup(names);
  const fixed = [];
  const find = raw => {
    if (exact.has(raw) || raw === 'TIME' || raw === 'DATE') return null;
    const hit = byKey.get(nameKey(raw));
    if (hit) return hit;
    for (const p of PREFIXES) {
      if (raw.startsWith(p)) { const h = byKey.get(nameKey(raw.slice(p.length))); if (h) return h; }
    }
    return null;
  };
  let out = '';
  let depth = 0;
  const re = /"([^"]*)"|([A-Za-z_][A-Za-z0-9_]*)|(\[)|(\])|([\s\S])/g;
  let m;
  while ((m = re.exec(equation))) {
    const [whole, quoted, bare, open, close] = m;
    if (open) depth++;
    if (close) depth = Math.max(0, depth - 1);
    const name = quoted !== undefined ? quoted : bare;
    if (name !== undefined && depth === 0) {
      const isCall = bare !== undefined && /^\s*\(/.test(equation.slice(re.lastIndex));
      const to = isCall ? null : find(name);
      if (to && to !== name) { fixed.push({ from: name, to }); out += equationRef(to); continue; }
    }
    out += whole;
  }
  return { equation: out, fixed };
}

// A block for a prompt: the exact way to write every name in an equation.
export function equationNamesBlock(model, extra = []) {
  const names = modelNames(model, extra);
  if (!names.length) return '';
  const lines = names.slice(0, 200).map(n => `- ${equationRef(n)}`);
  const more = names.length > 200 ? `\n- … ${names.length - 200} more` : '';
  return `EQUATION NAMES — write every reference to a variable EXACTLY as listed here, character for character (same capitals; a name with spaces keeps its spaces and its double quotes; never swap spaces for underscores):\n${lines.join('\n')}${more}`;
}
