import { useState, useRef, useEffect } from 'react';
import t from '../../shared/tokens.js';
import { useTheme } from '../../shared/ThemeContext.jsx';

const SWATCHES = ['#F39C12', '#3498DB', '#1ABC9C', '#E74C3C', '#9B59B6'];

// A free-text sticky note on the canvas — no simulation semantics, no
// connection handles. See docs/decisions/ADR-008-auto-layout-and-annotations.md.
export default function AnnotationNode({ data }) {
  const { C: d } = useTheme();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(data.text || '');
  const ref = useRef(null);
  const color = data.color || SWATCHES[0];

  useEffect(() => { if (editing) { ref.current?.focus(); ref.current?.select(); } }, [editing]);

  function commit() {
    setEditing(false);
    if (draft !== data.text) data.onTextChange?.(draft);
  }

  function cycleColor(e) {
    e.stopPropagation();
    const idx = SWATCHES.indexOf(color);
    data.onColorChange?.(SWATCHES[(idx + 1) % SWATCHES.length]);
  }

  return (
    <div
      style={{
        width: '180px', minHeight: '90px', padding: '10px',
        background: color + '22', border: `1px solid ${color}`, borderRadius: t.radius.sm,
        boxShadow: t.shadow.sm, boxSizing: 'border-box', position: 'relative',
      }}
    >
      <button
        onClick={cycleColor} title="Change color" aria-label="Change annotation color"
        style={{ position: 'absolute', top: '6px', right: '6px', width: '12px', height: '12px', borderRadius: '50%', background: color, border: 'none', cursor: 'pointer', padding: 0 }}
      />
      {editing
        ? (
          <textarea
            ref={ref} className="nodrag nopan"
            value={draft} onChange={e => setDraft(e.target.value)}
            onBlur={commit}
            onKeyDown={e => { e.stopPropagation(); if (e.key === 'Escape') { setDraft(data.text || ''); setEditing(false); } }}
            onClick={e => e.stopPropagation()}
            style={{ width: '100%', height: '70px', boxSizing: 'border-box', background: 'transparent', border: 'none', resize: 'none', font: 'inherit', fontSize: '12px', color: d.text, padding: 0 }}
          />
        )
        : (
          <div
            onDoubleClick={e => { e.stopPropagation(); setDraft(data.text || ''); setEditing(true); }}
            title="Double-click to edit"
            style={{ fontSize: '12px', color: d.text, whiteSpace: 'pre-wrap', wordBreak: 'break-word', cursor: 'text', minHeight: '60px' }}
          >
            {data.text || 'Double-click to add a note…'}
          </div>
        )}
    </div>
  );
}
