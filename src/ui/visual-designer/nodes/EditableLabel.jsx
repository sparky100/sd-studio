import { useState, useRef, useEffect } from 'react';

// Breaks a snake_case name at underscore boundaries first (a <wbr/> after
// each "_") so long variable names prefer wrapping there over an arbitrary
// mid-syllable split from a node's own `wordBreak: 'break-word'` CSS (e.g.
// "heat_loss_flow" wraps after "heat_"/"heat_loss_", not "heat_los"/
// "s_flow"). Returns an array of strings/elements for direct JSX rendering.
// Display-only -- EditableLabel's live-editing <input> below always shows
// the raw, untransformed value.
export function withSoftBreaks(text) {
  const segments = String(text).split('_');
  return segments.flatMap((seg, i) => (i === 0 ? [seg] : ['_', <wbr key={i} />, seg]));
}

// Double-click to rename in place. Enter/blur commits, Escape reverts.
// `startEditing`/`onEditingStarted` (R3) let a sibling outside this node's
// own subtree — the Inspector panel's Rename button — remotely trigger the
// same edit mode double-click already opens, since double-click alone is
// an unreliable (and undiscoverable) touch gesture. VisualDesigner flips
// `startEditing` true via node `data`, this effect consumes it and
// immediately calls `onEditingStarted` to flip it back off — a one-shot
// trigger, not a controlled/persistent prop, so it doesn't fight the
// input's own local `editing` state on every subsequent render.
export default function EditableLabel({ value, onCommit, style, placeholder, startEditing, onEditingStarted }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  const inputRef = useRef(null);

  useEffect(() => { if (editing) { inputRef.current?.focus(); inputRef.current?.select(); } }, [editing]);

  useEffect(() => {
    if (!startEditing) return;
    setDraft(value);
    setEditing(true);
    onEditingStarted?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startEditing]);

  function commit() {
    setEditing(false);
    const trimmed = draft.trim();
    if (trimmed && trimmed !== value && onCommit) onCommit(trimmed);
    else setDraft(value);
  }

  if (editing) {
    return (
      <input
        ref={inputRef}
        className="nodrag nopan"
        value={draft}
        placeholder={placeholder}
        onChange={e => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={e => {
          e.stopPropagation();
          if (e.key === 'Enter') { e.preventDefault(); commit(); }
          if (e.key === 'Escape') { e.preventDefault(); setDraft(value); setEditing(false); }
        }}
        onClick={e => e.stopPropagation()}
        style={{ ...style, background: 'transparent', border: 'none', outline: 'none', textAlign: 'center', width: '100%', padding: 0, font: 'inherit', color: 'inherit' }}
      />
    );
  }

  return (
    <div
      onDoubleClick={e => { e.stopPropagation(); setDraft(value); setEditing(true); }}
      title="Double-click to rename"
      style={style}
    >
      {value ? withSoftBreaks(value) : placeholder}
    </div>
  );
}
