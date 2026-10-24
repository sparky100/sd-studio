import { useMemo } from 'react';
import { useTheme } from './ThemeContext.jsx';
import { classifyFormulaSpans, formulaSpanColor } from './formulaHighlight.js';
import { getVariableTypes } from '../editors/variableNames.js';
import { allVariableNames } from '../../engine/formulaOutline.js';
import { peekVariable } from '../../engine/modelExplanation.js';
import { PeekSpan } from './VariablePeek.jsx';

// A formula as coloured, hoverable words — the read-only counterpart of
// EquationEditor's highlight overlay.
//
// The edit box cannot answer "what is this name?": its visible text is an
// `aria-hidden` overlay with `pointer-events: none`, under a textarea whose
// own text is transparent. This renders the same colouring as real spans, so
// the Table view (which shows every formula in the model) gets the peek
// without giving up click-to-edit: a token is a plain span, so a click still
// bubbles to the cell and opens the editor.
//
// Names are classified with the app's existing tolerant tokeniser, which
// degrades on a half-typed formula rather than throwing — the Table view can
// therefore show a cell that is momentarily invalid, as it always could.

// One type map per model object: getVariableTypes rebuilds a Map of every
// name, and the Table renders a cell at a time.
const TYPES_CACHE = new WeakMap();

function typesFor(model) {
  const cached = TYPES_CACHE.get(model);
  if (cached) return cached;
  const built = getVariableTypes(model);
  TYPES_CACHE.set(model, built);
  return built;
}

const VARIABLE_SPAN_TYPES = new Set(['stock', 'flow', 'auxiliary', 'constant', 'table', 'var']);

// A quoted reference is displayed with its quotes; the model knows it without.
function nameOfToken(text) {
  return text.startsWith('"') && text.endsWith('"') ? text.slice(1, -1) : text;
}

export default function FormulaTokens({ model, text, style }) {
  const { C: d } = useTheme();
  const spans = useMemo(
    () => (text ? classifyFormulaSpans(text, allVariableNames(model), typesFor(model)) : []),
    [model, text],
  );

  if (!text) return null;

  return (
    <span style={{ fontFamily: 'inherit', ...style }}>
      {spans.map((span, i) => {
        const color = formulaSpanColor(d, span.type);
        if (!VARIABLE_SPAN_TYPES.has(span.type)) {
          return <span key={i} style={{ color }}>{span.text}</span>;
        }
        return (
          <PeekSpan
            key={i}
            resolve={() => peekVariable(model, { name: nameOfToken(span.text) })}
            style={{ color }}
          >{span.text}</PeekSpan>
        );
      })}
    </span>
  );
}
