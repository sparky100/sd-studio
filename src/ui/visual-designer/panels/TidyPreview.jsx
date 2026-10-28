import { useEffect } from 'react';
import { ViewportPortal } from '@xyflow/react';
import { useTheme } from '../../shared/ThemeContext.jsx';
import t from '../../shared/tokens.js';

// Tidy preview (layout stream B4): before a tidy is applied, show where each
// node would go as a dashed outline, with a line from where it is now, and
// let the user apply or cancel. Nothing in the model changes until Apply.
//
// preview: { title, moves: [{ id, from: {x, y, width, height}, to: {x, y} }],
// remaining, onApply }. The overlay lives inside <ReactFlow> (ViewportPortal
// draws in flow coordinates, so it pans and zooms with the diagram); the bar
// sits over the canvas.

export function TidyPreviewOverlay({ preview }) {
  const { C: d } = useTheme();
  if (!preview?.moves.length) return null;
  return (
    <ViewportPortal>
      <svg data-testid="tidy-preview-overlay" aria-hidden="true" style={{ position: 'absolute', left: 0, top: 0, overflow: 'visible', pointerEvents: 'none', zIndex: 1100 }}>
        {preview.moves.map(({ id, from, to }) => (
          <g key={id}>
            <line x1={from.x + from.width / 2} y1={from.y + from.height / 2} x2={to.x + from.width / 2} y2={to.y + from.height / 2}
              stroke={d.accent} strokeWidth={1.5} strokeDasharray="3 3" opacity={0.7} />
            <rect x={to.x} y={to.y} width={from.width} height={from.height} rx={6}
              fill={d.accent} fillOpacity={0.08} stroke={d.accent} strokeWidth={2} strokeDasharray="6 4" />
          </g>
        ))}
      </svg>
    </ViewportPortal>
  );
}

export function TidyPreviewBar({ preview, onCancel }) {
  const { C: d } = useTheme();
  useEffect(() => {
    if (!preview) return undefined;
    const onKey = e => { if (e.key === 'Escape') onCancel(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [preview, onCancel]);
  if (!preview) return null;
  const count = preview.moves.length;
  const summary = count === 0
    ? 'Nothing to move: no nodes overlap or sit too close.'
    : `${count} ${count === 1 ? 'node' : 'nodes'} would move. Dashed outlines show where.`;
  const button = primary => ({
    padding: '6px 12px', minHeight: 32, borderRadius: t.radius.md, cursor: 'pointer', fontSize: t.fontSize.xs, fontWeight: t.fontWeight.semibold,
    border: `1px solid ${primary ? d.accent : d.border}`, background: primary ? d.accent : d.surfaceAlt, color: primary ? d.accentText : d.text,
  });
  return (
    <div role="dialog" aria-label={`${preview.title} preview`} data-testid="tidy-preview-bar"
      style={{ position: 'absolute', left: '50%', bottom: t.space.lg, transform: 'translateX(-50%)', zIndex: t.zIndex.modal,
        display: 'flex', alignItems: 'center', gap: t.space.sm, flexWrap: 'wrap', justifyContent: 'center', maxWidth: 'calc(100% - 32px)',
        padding: `${t.space.sm} ${t.space.md}`, background: d.surfaceAlt, color: d.text, border: `1px solid ${d.border}`,
        borderRadius: t.radius.md, boxShadow: t.shadow.lg, fontSize: t.fontSize.xs }}>
      <span><strong>{preview.title}</strong> · {summary}{preview.remaining > 0 ? ` ${preview.remaining} crowded ${preview.remaining === 1 ? 'pair' : 'pairs'} could not be cleared without moving pinned nodes.` : ''}</span>
      {count > 0 && <button type="button" onClick={preview.onApply} style={button(true)}>Apply</button>}
      <button type="button" onClick={onCancel} style={button(false)}>{count > 0 ? 'Cancel' : 'Close'}</button>
    </div>
  );
}
