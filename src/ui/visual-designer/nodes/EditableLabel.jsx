import { useState, useRef, useEffect } from 'react';

// Double-click to rename in place. Enter/blur commits, Escape reverts.
export default function EditableLabel({ value, onCommit, style, placeholder }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  const inputRef = useRef(null);

  useEffect(() => { if (editing) { inputRef.current?.focus(); inputRef.current?.select(); } }, [editing]);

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
      {value || placeholder}
    </div>
  );
}
