import { useState, useRef, useCallback, useEffect } from 'react';
import t from '../../shared/tokens.js';
import { useTheme } from '../../shared/ThemeContext.jsx';
import LinksSection from './LinksSection.jsx';
import LoopsSection from './LoopsSection.jsx';
import PatternsSection from './PatternsSection.jsx';

// Horizontally resizable — the fixed 200px width truncated most link/loop
// names ("wind_solar_capacity → i…"), with no way to see the full text
// short of hovering each row individually (a loop chip has a `title`
// tooltip with the full path; a Links row generally doesn't — see below).
// Mirrors VisualDesigner.jsx's own Explorer/Inspector panel resize exactly
// (Pointer Events for touch support, stable useCallback identities +
// unmount cleanup so a mid-drag unmount can't leak a live window
// listener, localStorage persistence) — kept local to this component
// rather than lifted to VisualDesigner the way Explorer/Inspector's width
// is, since nothing else in the layout needs to react to this panel's
// width the way the node palette hugs the Explorer's right edge.
const WIDTH_MIN = 200;
const WIDTH_MAX = 480;
const WIDTH_STORAGE_KEY = 'sd.loopsPanelWidth';

// Floating loop/causal-link overlay — Step 4 (design-panel-consolidation
// sprint) restyled this to be READONLY-ONLY (Flow/Replay's Run > Diagram
// view). In Design mode, this same content now lives in RightPanel's Model
// tab instead (ModelTab.jsx's Links/Loops/Patterns sections, built from
// the exact same LinksSection/LoopsSection/PatternsSection this file
// renders) — readOnly has no right panel to move it into (RightPanel is
// Design/desktop-only), so it keeps a floating home here. The overlay
// toggle and the Loop-labels toggle both moved out to CanvasToolbar's new
// toolbar buttons (rendered in both readOnly and Design), so this file no
// longer owns any checkboxes of its own — only the LIST, gated by
// `showCausalLinks` exactly like Design's Model tab sections are, so
// toggling the toolbar button off hides this whole panel along with the
// arrows (see CLAUDE.md's Active Sprint Notes on the overlay/content
// lockstep). The old collapse-to-🔗-icon affordance is gone too — the
// toolbar button already shows the same "is there anything to see, is the
// overlay on" state and count, so keeping a second, redundant collapse
// control here would be exactly the "don't leave both" the sprint's own
// ground rules warn against.
export default function LoopsPanel({ allLoops, causalLinks, model, nameOf, onHoverLoop, onSelectLoop, selectedLoopId, archetypeHints = [], onHoverPattern, showCausalLinks, onDeleteLink }) {
  const { C: d } = useTheme();
  const [linksOpen, setLinksOpen] = useState(true);
  const [loopsOpen, setLoopsOpen] = useState(true);
  const [width, setWidth] = useState(() => {
    try {
      const saved = Number(localStorage.getItem(WIDTH_STORAGE_KEY));
      if (saved >= WIDTH_MIN && saved <= WIDTH_MAX) return saved;
    } catch { /* ignore */ }
    return WIDTH_MIN;
  });
  const [resizing, setResizing] = useState(false);
  const dragRef = useRef(null); // { startX, startWidth }

  // Same Pointer Events + stable-identity + unmount-cleanup treatment as
  // VisualDesigner.jsx's Explorer/Inspector resize (see its comment for
  // the full reasoning).
  const onResizeMove = useCallback((e) => {
    const r = dragRef.current;
    if (!r) return;
    // Handle sits on the panel's LEFT edge (the panel itself is docked
    // right, in VisualDesigner's top-right overlay stack) — dragging left
    // (decreasing clientX) grows it, same math as the Inspector panel's.
    const next = Math.min(WIDTH_MAX, Math.max(WIDTH_MIN, r.startWidth + (r.startX - e.clientX)));
    setWidth(next);
  }, []);
  const onResizeEnd = useCallback(() => {
    if (!dragRef.current) return;
    dragRef.current = null;
    setResizing(false);
    window.removeEventListener('pointermove', onResizeMove);
    window.removeEventListener('pointerup', onResizeEnd);
    window.removeEventListener('pointercancel', onResizeEnd);
    setWidth(w => { try { localStorage.setItem(WIDTH_STORAGE_KEY, String(w)); } catch { /* ignore */ } return w; });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  function onResizeStart(e) {
    e.preventDefault();
    dragRef.current = { startX: e.clientX, startWidth: width };
    setResizing(true);
    window.addEventListener('pointermove', onResizeMove);
    window.addEventListener('pointerup', onResizeEnd);
    window.addEventListener('pointercancel', onResizeEnd);
  }
  useEffect(() => () => {
    window.removeEventListener('pointermove', onResizeMove);
    window.removeEventListener('pointerup', onResizeEnd);
    window.removeEventListener('pointercancel', onResizeEnd);
  }, [onResizeMove, onResizeEnd]);
  function adjustWidth(delta) {
    setWidth(w => {
      const next = Math.min(WIDTH_MAX, Math.max(WIDTH_MIN, w + delta));
      try { localStorage.setItem(WIDTH_STORAGE_KEY, String(next)); } catch { /* ignore */ }
      return next;
    });
  }

  if (!showCausalLinks) return null;
  if (causalLinks.length === 0 && allLoops.length === 0 && archetypeHints.length === 0) return null;

  // LinksSection's own variable-filter type-ahead universe — same
  // stock/flow/auxiliary/constant union VisualDesigner.jsx's `allVariables`
  // already is for the Design-mode Model tab, recomputed here rather than
  // threaded through as a prop since readOnly's caller only otherwise
  // passes this component `model` for LoopsSection's own first-order-loop
  // grouping, not a separate variables list.
  const panelVariables = [...(model.stocks || []), ...(model.flows || []), ...(model.auxiliaries || []), ...(model.constants || [])].map(v => ({ id: v.id, name: v.name }));

  return (
    <div
      style={{
        flexShrink: 0, position: 'relative',
        width: `${width}px`, maxWidth: '82vw',
        background: d.surfaceAlt, border: `1px solid ${d.border}`, borderRadius: t.radius.md,
        padding: t.space.sm, boxShadow: t.shadow.md,
        transition: resizing ? 'none' : 'width 0.15s',
      }}
    >
      <div
        onPointerDown={onResizeStart}
        onKeyDown={e => {
          // Handle sits on the panel's LEFT edge (docked right) — Left grows it, mirroring the drag direction above.
          if (e.key === 'ArrowLeft') { e.preventDefault(); adjustWidth(20); }
          else if (e.key === 'ArrowRight') { e.preventDefault(); adjustWidth(-20); }
        }}
        role="separator"
        aria-orientation="vertical"
        aria-label="Resize causal links panel"
        tabIndex={0}
        title="Drag to resize (or use ← →)"
        // Invisible hit target, centered on the panel's left edge — sized
        // for a comfortable touch drag rather than the few px a mouse
        // alone would need, same as VisualDesigner.jsx's Inspector handle.
        style={{ position: 'absolute', left: '-5px', top: 0, bottom: 0, width: '10px', cursor: 'col-resize', zIndex: 5, touchAction: 'none' }}
      />
      {causalLinks.length > 0 && (
        <>
          <div
            onClick={() => setLinksOpen(o => !o)}
            onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setLinksOpen(o => !o); } }}
            role="button" tabIndex={0} aria-expanded={linksOpen}
            style={{
              display: 'flex', alignItems: 'center', justifyContent: 'space-between', cursor: 'pointer',
              fontSize: t.fontSize.xs, fontWeight: t.fontWeight.semibold, color: d.textMuted,
              margin: `0 0 ${t.space.xs}`, letterSpacing: '0.08em', textTransform: 'uppercase',
            }}
          >
            <span>Links</span>
            <span style={{ fontSize: '10px' }}>{linksOpen ? '▾' : '▸'}</span>
          </div>
          {linksOpen && <LinksSection causalLinks={causalLinks} variables={panelVariables} onDeleteLink={onDeleteLink} />}
        </>
      )}
      {allLoops.length > 0 && (
        <>
          <div
            onClick={() => setLoopsOpen(o => !o)}
            onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setLoopsOpen(o => !o); } }}
            role="button" tabIndex={0} aria-expanded={loopsOpen}
            style={{
              display: 'flex', alignItems: 'center', justifyContent: 'space-between', cursor: 'pointer',
              fontSize: t.fontSize.xs, fontWeight: t.fontWeight.semibold, color: d.textMuted,
              margin: `${t.space.xs} 0`, letterSpacing: '0.08em', textTransform: 'uppercase',
            }}
          >
            <span>Loops</span>
            <span style={{ fontSize: '10px' }}>{loopsOpen ? '▾' : '▸'}</span>
          </div>
          {loopsOpen && <LoopsSection allLoops={allLoops} model={model} nameOf={nameOf} onHoverLoop={onHoverLoop} onSelectLoop={onSelectLoop} selectedLoopId={selectedLoopId} />}
        </>
      )}
      {archetypeHints.length > 0 && (
        <div style={{ marginTop: t.space.xs, paddingTop: t.space.xs, borderTop: `1px solid ${d.border}` }}>
          <PatternsSection archetypeHints={archetypeHints} onHoverPattern={onHoverPattern} />
        </div>
      )}
    </div>
  );
}
