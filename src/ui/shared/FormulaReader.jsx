import { useMemo, useState } from 'react';
import t from './tokens.js';
import { useTheme } from './ThemeContext.jsx';
import { outlineForFormula, allVariableNames, sizeWords, FORMULA_BUDGET } from '../../engine/formulaOutline.js';
import { peekVariable } from '../../engine/modelExplanation.js';
import { getVariableTypes } from '../editors/variableNames.js';
import { formulaSpanColor } from './formulaHighlight.js';
import PeekName from './VariablePeek.jsx';

// The reading view for one formula: its shape, a block at a time.
//
// Plan A of "make a long formula usable". Nothing here writes to the model —
// the outline is computed from the AST the engine already parses, at render
// time, and thrown away. The equation stays exactly as the author typed it;
// what changes is that a 900-character line can be read as six blocks, and
// every name in it answers "what is this?" on hover.
//
// **Why an outline rather than a split.** Formula length and element count
// are the same budget. A model with hundreds of variables stays manageable
// partly because one formula is long; turning every subexpression into a
// variable would trade a long formula for more boxes. Splitting stays the
// author's decision (and is undoable); this is the reading aid that costs
// nothing.
//
// The parse is memoised on the formula TEXT and a structure token, not on
// `model` — the Inspector re-renders on every frame of a canvas drag, and a
// drag replaces `model.graph` while keeping the variable arrays. Keying on
// the arrays keeps the outline stable through a drag, the same trick
// ExplainPanel's useModelContentToken uses.

// The variables an outline depends on: names, kinds and descriptions. A drag
// changes none of these.
function useStructureToken(model) {
  return useMemo(() => ({}), [
    model.stocks, model.flows, model.auxiliaries, model.constants,
    model.tableFunctions, model.subModels, model.subscriptRanges,
  ]);
}

/**
 * Parse + outline once. Exported so a caller that needs the size before
 * deciding whether to show the section does not parse the formula twice.
 */
export function useFormulaOutline(model, equationText, options = {}) {
  const token = useStructureToken(model);
  const budget = options.budget || FORMULA_BUDGET;
  const provided = options.content || null;
  return useMemo(
    () => provided || outlineForFormula(equationText || '', allVariableNames(model), { budget }),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the token stands
    // in for the model's structure; `model` deliberately is not a dep.
    [provided, equationText, token, budget],
  );
}

function MarkBadge({ mark }) {
  const { C: d } = useTheme();
  return (
    <span
      data-testid="formula-repeat-mark"
      title={`Same expression as the other ${mark.letter} — it appears ${mark.count} times in this formula.`}
      style={{
        marginLeft: 6, padding: '0 5px', borderRadius: t.radius.full,
        background: d.accent + '22', color: d.accent,
        fontSize: t.fontSize.xs, fontWeight: t.fontWeight.bold, verticalAlign: 'middle',
      }}
    >{mark.letter}</span>
  );
}

function prefixOf(node) {
  if (node.branch) return node.branch;
  if (node.op) return node.op;
  if (node.sign) return node.sign;
  return null;
}

function Block({ node, depth, defaultDepth, model, types, onSelect }) {
  const { C: d } = useTheme();
  const hasChildren = (node.children || []).length > 0;
  const [open, setOpen] = useState(depth < defaultDepth);
  const prefix = prefixOf(node);

  // Resolved once per render, from the model-wide cached index — a hover
  // never rebuilds it.
  const peek = node.kind === 'variable'
    ? peekVariable(model, { name: node.name }, { element: node.element })
    : null;
  const typeName = node.kind === 'variable' ? (types.get(node.name) || 'var') : null;

  const isLeaf = !hasChildren;
  const label = node.kind === 'variable' || node.kind === 'constant'
    ? node.text
    : (node.label || node.text);

  return (
    <div style={{ marginBottom: 2 }} data-testid="formula-block">
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 4 }}>
        {hasChildren ? (
          <button
            type="button"
            onClick={() => setOpen(o => !o)}
            aria-expanded={open}
            aria-label={`${open ? 'Collapse' : 'Expand'} ${label}`}
            style={{
              flexShrink: 0, width: 14, background: 'none', border: 'none', padding: 0,
              cursor: 'pointer', color: d.textMuted, fontSize: t.fontSize.sm, lineHeight: 1.5,
            }}
          >{open ? '▾' : '▸'}</button>
        ) : (
          <span style={{ flexShrink: 0, width: 14 }} />
        )}

        <div style={{ minWidth: 0, flex: 1 }}>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 4, flexWrap: 'wrap' }}>
            {prefix && (
              <span style={{ fontSize: t.fontSize.sm, color: d.textMuted, fontFamily: t.fontMono, flexShrink: 0 }}>{prefix}</span>
            )}

            {node.kind === 'variable' ? (
              <PeekName
                peek={peek}
                color={formulaSpanColor(d, typeName)}
                onSelect={onSelect}
              >{label}</PeekName>
            ) : (
              <span style={{
                // One body size everywhere. Hierarchy is carried by FAMILY
                // (sans for a block's name, mono for an expression or a
                // name), WEIGHT (semibold for the name of a block) and
                // COLOUR — never by shrinking a row, which made a leaf's name
                // look more important than the block it sits in.
                fontSize: t.fontSize.sm,
                color: node.kind === 'constant' ? d.textMuted : d.text,
                fontFamily: node.kind === 'constant' ? t.fontMono : t.fontFamily,
                fontWeight: isLeaf ? t.fontWeight.normal : t.fontWeight.semibold,
              }}>{label}</span>
            )}

            {node.mark && <MarkBadge mark={node.mark} />}
          </div>

          {/* The block's own one-line rendering. A leaf needs none — its name
              IS the text — and a repeated block's short text is what the
              badge refers to. Same size as the name above it: it is the same
              rank of information, only a different kind. */}
          {node.kind !== 'variable' && node.kind !== 'constant' && (
            <div
              title={node.fullText && node.fullText !== node.text ? node.fullText : undefined}
              style={{
                fontFamily: t.fontMono, fontSize: t.fontSize.sm, color: d.textMuted,
                marginTop: 1, wordBreak: 'break-word', lineHeight: 1.5,
              }}
            >{node.text}</div>
          )}

          {node.truncated && (
            <div style={{ fontSize: t.fontSize.xs, color: d.textMuted, fontStyle: 'italic' }}>… deeper than this view goes</div>
          )}
        </div>
      </div>

      {open && hasChildren && (
        <div style={{ borderLeft: `1px solid ${d.border}`, marginLeft: 6, paddingLeft: 8, marginTop: 2 }}>
          {node.children.map((child, i) => (
            <Block
              key={`${child.key}-${i}`}
              node={child}
              depth={depth + 1}
              defaultDepth={defaultDepth}
              model={model}
              types={types}
              onSelect={onSelect}
            />
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * The outline of one formula. `content` is optional — a caller that already
 * ran useFormulaOutline (to decide whether to open a section, say) passes it
 * in so the formula is parsed once.
 */
export default function FormulaReader({ model, equationText, content, onSelect, defaultDepth = 2 }) {
  const { C: d } = useTheme();
  const outline = useFormulaOutline(model, equationText, { content });
  const types = useMemo(() => getVariableTypes(model), [model.stocks, model.flows, model.auxiliaries, model.constants, model.tableFunctions]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!equationText || !String(equationText).trim()) {
    return <div style={{ fontSize: t.fontSize.xs, color: d.textMuted }}>This variable has no formula.</div>;
  }

  if (!outline.ok) {
    return (
      <div data-testid="formula-reader" style={{ fontSize: t.fontSize.xs, color: d.danger }}>
        {`This formula could not be read: ${outline.error}`}
      </div>
    );
  }

  return (
    <div data-testid="formula-reader" style={{ display: 'flex', flexDirection: 'column', gap: t.space.xs }}>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: t.space.xs, flexWrap: 'wrap' }}>
        <span data-testid="formula-size" style={{ fontSize: t.fontSize.xs, color: d.textMuted }}>{sizeWords(outline.size)}</span>
        {outline.budget.over && (
          <span
            data-testid="formula-over-budget"
            title={`Consider naming a part of this formula — ${outline.budget.reasons.join(' and ')}.`}
            style={{
              padding: '0 6px', borderRadius: t.radius.full, fontSize: t.fontSize.xs,
              fontWeight: t.fontWeight.bold, background: d.warning + '22', color: d.warning,
            }}
          >long</span>
        )}
      </div>

      {outline.repeats.length > 0 && (
        <div data-testid="formula-repeats" style={{ fontSize: t.fontSize.xs, color: d.text, lineHeight: 1.5 }}>
          <span style={{ color: d.textMuted }}>Repeated: </span>
          {outline.repeats.map((r, i) => (
            <span key={r.letter}>
              {i > 0 && <span style={{ color: d.textMuted }}> · </span>}
              <span style={{ fontWeight: t.fontWeight.bold, color: d.accent }}>{r.letter}</span>
              {` ${r.text} (×${r.count})`}
            </span>
          ))}
        </div>
      )}

      <div>
        <Block
          key={outline.outline?.key || 'root'}
          node={outline.outline}
          depth={1}
          defaultDepth={defaultDepth}
          model={model}
          types={types}
          onSelect={onSelect}
        />
      </div>
    </div>
  );
}
