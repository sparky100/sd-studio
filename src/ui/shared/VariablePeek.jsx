import { useState } from 'react';
import { createPortal } from 'react-dom';
import t from './tokens.js';
import { useTheme } from './ThemeContext.jsx';

// A name in a formula, with a peek on hover or keyboard focus.
//
// The peek answers the one question a long formula forces on a reader —
// "what is this thing?" — without leaving the formula. It is deliberately
// small: name, kind, units, the author's own description, the value or
// equation, and the sub-model. If there is no description it says so
// plainly and shows the equation instead, because a card that renders empty
// teaches people to stop hovering.
//
// **Hover, not click.** Clicking a name selects that variable on the canvas
// (the same gesture the Explain tree uses), so a peeking click would be two
// gestures in one. On a touch screen there is no hover; tapping the name
// selects it, and the Inspector's own "How this works" section then shows
// the same facts, once, for that variable.
//
// Rendered through a portal and positioned `fixed`: the Inspector is a
// scroll container with `overflow: hidden`, and an absolutely-positioned
// card would be clipped exactly when the formula is long enough to have
// scrolled.

const CARD_WIDTH = 300;
const CARD_ESTIMATED_HEIGHT = 190;

function clip(text, limit = 140) {
  const flat = String(text || '').replace(/\s+/g, ' ').trim();
  return flat.length <= limit ? flat : `${flat.slice(0, limit - 1)}…`;
}

const KIND_WORD = {
  stock: 'stock',
  flow: 'flow',
  auxiliary: 'calculation',
  constant: 'constant',
  tableFunction: 'curve',
  table: 'curve',
  unknown: 'not in the model',
};

function place(rect) {
  const width = Math.min(CARD_WIDTH, Math.max(200, window.innerWidth - 16));
  const left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8));
  const below = rect.bottom + 6;
  const flip = below + CARD_ESTIMATED_HEIGHT > window.innerHeight && rect.top > CARD_ESTIMATED_HEIGHT;
  return flip
    ? { left, width, bottom: window.innerHeight - rect.top + 6 }
    : { left, width, top: below };
}

export function PeekCard({ peek, position, canSelect = false }) {
  const { C: d } = useTheme();
  if (!peek) return null;
  const kindWord = KIND_WORD[peek.kind] || peek.kind;

  return (
    <div
      role="tooltip"
      data-testid="variable-peek"
      style={{
        position: 'fixed',
        ...position,
        zIndex: t.zIndex.tooltip,
        background: d.surfaceAlt,
        border: `1px solid ${d.border}`,
        borderRadius: t.radius.md,
        boxShadow: t.shadow.lg,
        padding: t.space.md,
        pointerEvents: 'none',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 6, flexWrap: 'wrap' }}>
        <span style={{ fontSize: t.fontSize.base, fontWeight: t.fontWeight.bold, color: d.text }}>{peek.name}</span>
        <span style={{ fontSize: t.fontSize.xs, color: d.textMuted, textTransform: 'uppercase', letterSpacing: '0.04em' }}>{kindWord}</span>
        {peek.units && <span style={{ fontSize: t.fontSize.xs, color: d.textMuted }}>({peek.units})</span>}
      </div>

      {peek.element && (
        <div style={{ fontSize: t.fontSize.sm, color: d.textMuted, marginTop: 2 }}>
          {`this element: ${peek.element}`}
        </div>
      )}

      <div style={{ fontSize: t.fontSize.sm, lineHeight: 1.55, marginTop: t.space.xs, color: peek.documented ? d.text : d.textMuted, fontStyle: peek.documented ? 'normal' : 'italic' }}>
        {peek.missing
          ? 'Not found in the model — the validator will flag this.'
          : peek.documented ? peek.description : 'No description yet.'}
      </div>

      {!peek.missing && peek.source && peek.source.text && (
        <div style={{ fontFamily: t.fontMono, fontSize: t.fontSize.xs, lineHeight: 1.5, color: d.textMuted, marginTop: t.space.xs, wordBreak: 'break-word' }}>
          {`${peek.source.label === 'Value' ? '=' : `${peek.source.label}:`} ${clip(peek.source.text)}`}
        </div>
      )}

      {!peek.missing && peek.subModel && (
        <div style={{ fontSize: t.fontSize.xs, color: d.textMuted, marginTop: 2 }}>
          {`in ${peek.subModel.name}`}
        </div>
      )}

      {!peek.missing && peek.ambiguous && (
        <div style={{ fontSize: t.fontSize.xs, color: d.warning, marginTop: 2 }}>
          More than one variable has this name.
        </div>
      )}

      {/* Only where clicking does it. Define and the Table's formula cell
          have no canvas to go to (a Table click opens the editor), and a
          promise the click does not keep is worse than no promise. */}
      {!peek.missing && canSelect && (
        <div style={{ fontSize: t.fontSize.xs, color: d.textMuted, marginTop: 2 }}>
          Click to go to it on the canvas.
        </div>
      )}
    </div>
  );
}

export default function PeekName({ peek, color, onSelect, children, title }) {
  const { C: d } = useTheme();
  if (!peek) {
    return <span style={{ color, fontFamily: t.fontMono }}>{children}</span>;
  }
  // A surface with nothing to select (Define, a report) gets the peek without
  // a button that would do nothing when clicked.
  if (!onSelect) {
    return (
      <PeekSpan
        peek={peek}
        style={{
          fontFamily: t.fontMono, color: color || d.accent,
          textDecoration: 'underline', textDecorationColor: (color || d.accent) + '55',
        }}
      >{children}</PeekSpan>
    );
  }
  return <PeekButton peek={peek} color={color} onSelect={onSelect} title={title}>{children}</PeekButton>;
}

function PeekButton({ peek, color, onSelect, children, title }) {
  const { C: d } = useTheme();
  const [position, setPosition] = useState(null);

  function open(e) {
    setPosition(place(e.currentTarget.getBoundingClientRect()));
  }

  return (
    <>
      <button
        type="button"
        onMouseEnter={open}
        onMouseLeave={() => setPosition(null)}
        onFocus={open}
        onBlur={() => setPosition(null)}
        onClick={() => onSelect?.(peek.id, peek.kind)}
        title={title || (peek.documented ? peek.description : `Locate ${peek.name} on the canvas`)}
        style={{
          background: 'none', border: 'none', padding: 0, cursor: 'pointer',
          fontFamily: t.fontMono, fontSize: 'inherit', color: color || d.accent,
          textDecoration: 'underline', textDecorationColor: (color || d.accent) + '55',
          textAlign: 'left', lineHeight: 1.4,
        }}
      >
        {children}
      </button>
      {position && createPortal(<PeekCard peek={peek} position={position} canSelect />, document.body)}
    </>
  );
}

// Hover-only peek on an inline span, for read-only formula text (the Table
// view's formula cell). Deliberately NOT focusable: a cell with 27 names
// would otherwise put 27 tab stops between two editable cells, and the
// keyboard path to the same facts is the formula reading section in Design
// and Define, which is focusable.
//
// `resolve` is called on hover rather than on render: a table renders every
// formula on screen, and resolving a card for every name in every cell would
// allocate a thousand objects to answer a question nobody asked.
export function PeekSpan({ peek, resolve, children, style }) {
  const [card, setCard] = useState(null);
  const value = peek || null;
  if (!value && !resolve) return <span style={style}>{children}</span>;
  return (
    <>
      <span
        data-testid="formula-token"
        onMouseEnter={e => {
          const found = value || resolve();
          if (!found) return;
          setCard({ peek: found, position: place(e.currentTarget.getBoundingClientRect()) });
        }}
        onMouseLeave={() => setCard(null)}
        style={{ cursor: 'help', ...style }}
      >{children}</span>
      {card && createPortal(<PeekCard peek={card.peek} position={card.position} />, document.body)}
    </>
  );
}
