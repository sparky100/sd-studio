// Tolerant formula tokenizer + span classifier for zero-dependency syntax
// highlighting in EquationEditor's live overlay.
//
// Deliberately NOT the engine's parser tokeniser (equations.js tokenise,
// which throws on malformed input): while typing, an equation is often
// momentarily invalid, and highlighting must degrade gracefully — unknown
// characters become "unknown" tokens (rendered red), never exceptions.
// Identifier classification (variable vs function vs unknown) runs against
// the caller-provided variable set and the engine's own FUNCTION_CATALOG,
// so a typo like "Populaton" is visibly wrong the moment it is typed.

import { FUNCTION_CATALOG } from '../../engine/equations.js';

const IDENT_CHAR = /[A-Za-z0-9_]/;
const IDENT_START = /[A-Za-z_]/;
const DIGIT = /[0-9]/;

// Splits a formula string into raw tokens without ever throwing. Token types:
// space | number | ident | quoted | operator | punct | unknown.
export function tokenizeFormula(src) {
  const tokens = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i];

    if (c === ' ') {
      let j = i;
      while (j < src.length && src[j] === ' ') j++;
      tokens.push({ type: 'space', text: src.slice(i, j) });
      i = j;
      continue;
    }

    if (c === '"') {
      let j = i + 1;
      while (j < src.length && src[j] !== '"') j++;
      const closed = j < src.length;
      tokens.push({ type: 'quoted', text: src.slice(i, closed ? j + 1 : j) });
      i = closed ? j + 1 : j;
      continue;
    }

    if (DIGIT.test(c) || (c === '.' && DIGIT.test(src[i + 1] || ''))) {
      let j = i;
      while (j < src.length && (DIGIT.test(src[j]) || src[j] === '.')) j++;
      const expStart = j;
      if (j < src.length && /[eE]/.test(src[j])) {
        let k = j + 1;
        if (k < src.length && /[+-]/.test(src[k])) k++;
        const digitsStart = k;
        while (k < src.length && DIGIT.test(src[k])) k++;
        if (k > digitsStart) j = k; else j = expStart;
      }
      tokens.push({ type: 'number', text: src.slice(i, j) });
      i = j;
      continue;
    }

    if (IDENT_START.test(c)) {
      let j = i;
      while (j < src.length && IDENT_CHAR.test(src[j])) j++;
      tokens.push({ type: 'ident', text: src.slice(i, j) });
      i = j;
      continue;
    }

    if ('+-*/^<>=!&|'.includes(c)) {
      let j = i;
      while (j < src.length && '+-*/^<>=!&|'.includes(src[j])) j++;
      tokens.push({ type: 'operator', text: src.slice(i, j) });
      i = j;
      continue;
    }

    if ('(),[]'.includes(c)) {
      tokens.push({ type: 'punct', text: c });
      i++;
      continue;
    }

    tokens.push({ type: 'unknown', text: c });
    i++;
  }
  return tokens;
}

const FUNCTION_NAMES = new Set(FUNCTION_CATALOG.map(f => f.name));

// Tokenises `text` and classifies identifiers against `variableNames` and the
// engine's function catalog. `variableTypes` (optional) is a Map<name,
// 'stock'|'flow'|'auxiliary'|'constant'|'table'|'time'> — when a referenced
// name has a known object type, the span carries that type instead of the
// generic 'var', so the overlay can color it the same way the object is
// colored on the canvas (see formulaSpanColor). Returns spans of { type,
// text } ready for the color map below — type ∈ var | stock | flow |
// auxiliary | constant | table | time | fn | number | operator | punct |
// quoted | space | unknown.
export function classifyFormulaSpans(text, variableNames = new Set(), variableTypes = null) {
  const spans = [];
  const typeOf = name => (variableTypes && variableTypes.get(name)) || 'var';
  for (const tok of tokenizeFormula(text || '')) {
    if (tok.type === 'ident') {
      if (FUNCTION_NAMES.has(tok.text)) spans.push({ type: 'fn', text: tok.text });
      else if (variableNames.has(tok.text)) spans.push({ type: typeOf(tok.text), text: tok.text });
      else spans.push({ type: 'unknown', text: tok.text });
    } else if (tok.type === 'quoted') {
      const inner = tok.text.endsWith('"') ? tok.text.slice(1, -1) : tok.text.slice(1);
      spans.push(variableNames.has(inner)
        ? { type: typeOf(inner), text: tok.text }
        : { type: 'unknown', text: tok.text });
    } else {
      spans.push(tok);
    }
  }
  return spans;
}

// Theme-aware color for a span type. Object-type spans (stock/flow/
// auxiliary/constant/table) use the exact same tokens as the canvas nodes,
// so a name means the same color everywhere in the app: blue in an equation
// is a stock reference for the same reason it's a stock box on the diagram.
// 'var' is the fallback for a valid reference whose object type isn't known
// (e.g. TIME/DATE, or a caller that didn't supply variableTypes).
export function formulaSpanColor(d, type) {
  switch (type) {
    case 'stock':     return d.sdStock?.text || d.text;
    case 'flow':      return d.sdFlow?.text || d.text;
    case 'auxiliary': return d.sdAux?.text || d.text;
    case 'constant':  return d.sdConstant?.text || d.text;
    case 'table':     return d.sdTable?.text || d.text;
    case 'time':
    case 'var':       return d.sdStock?.text || d.text;
    case 'fn':        return d.sdTable?.text || d.text;
    case 'number':    return d.accent;
    case 'quoted':    return d.sdAux?.text || d.textMuted;
    case 'operator':
    case 'punct':
    case 'space':     return d.textMuted;
    case 'unknown':   return d.danger;
    default:          return d.textMuted;
  }
}
