import { useState, useRef, useCallback, useEffect } from 'react';
import t from '../../shared/tokens.js';
import { useTheme } from '../../shared/ThemeContext.jsx';
import { IconLink, IconChevronsLeft, IconTrash } from '../../shared/Icon.jsx';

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

// Floating loop/causal-link overlay — renders in both Design and Flow/Replay
// (readOnly) so there's always a way to see the causal-link count and
// toggle them back on, even when showCausalLinks defaults off. Auto-synced
// causal links can pile up fast on a model with more than a few
// cross-referencing equations, so the checkbox here is the escape hatch:
// switch the whole overlay off to read the physical stock-flow structure
// clearly. onSelectLoop/onSelectPattern also highlight + pan/zoom the
// canvas to the loop(s) involved (VisualDesigner.jsx's
// selectLoopFromPanel/selectPatternFromPanel) — live in both Design and
// readOnly, since that's useful independent of the Inspector select()
// also opens (which stays hidden in readOnly, same as before). onDeleteLink
// is the one callback still readOnly-gated (mutates the model).
//
// `collapsed`/`onCollapsedChange` let this shrink to a small toggle button —
// defaults collapsed on phones (set by the caller) so it doesn't bury the
// canvas alongside SectorFilterPanel/EvidenceCoveragePanel, matching the
// collapse affordance VariableExplorer already uses.
//
// `archetypeHints` (from src/engine/archetypes.js, see ADR-018) lists
// system-archetype candidates — hedged questions to check, never a
// diagnosis. Collapsed by default (own local state, not lifted) since it's
// secondary to the loop list itself.
//
// `showLoopLabels`/`onToggleShowLoopLabels` (2G4, ADR-031/UX-05): the
// opt-in canvas R/B chip overlay's own toggle — a view preference, same
// "stays live in readOnly too" treatment as showCausalLinks/
// onToggleShowCausalLinks and the selection callbacks above.
export default function LoopsPanel({ allLoops, causalLinkCount, showCausalLinks, onToggleShowCausalLinks, onHoverLoop, onSelectLoop, selectedLoopId, collapsed, onCollapsedChange, archetypeHints = [], onHoverPattern, onSelectPattern, selectedPatternLoopIds, nameOf, causalLinks = [], onDeleteLink, showLoopLabels, onToggleShowLoopLabels }) {
  const { C: d } = useTheme();
  const [patternsOpen, setPatternsOpen] = useState(false);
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

  // Lets a pattern card show each referenced loop's own chain (below)
  // instead of just its "R1"/"B1" label, and lets onSelectPattern (E)
  // fitView to the union of their nodeIds without the caller having to
  // re-resolve stableId -> loop itself.
  const loopsByStableId = new Map(allLoops.map(l => [l.stableId, l]));
  function isSelectedPattern(loopIds) {
    if (!selectedPatternLoopIds || selectedPatternLoopIds.length !== loopIds.length) return false;
    const want = new Set(loopIds);
    return selectedPatternLoopIds.every(id => want.has(id));
  }

  if (allLoops.length === 0 && causalLinkCount === 0) return null;

  if (collapsed) {
    return (
      <button
        onClick={() => onCollapsedChange(false)} title={`Causal links (${causalLinkCount})`} aria-label={`Show causal links panel (${causalLinkCount})`}
        style={{
          flexShrink: 0,
          width: '44px', height: '44px', display: 'flex', alignItems: 'center', justifyContent: 'center',
          background: d.surfaceAlt, border: `1px solid ${d.border}`, borderRadius: t.radius.md,
          color: d.textMuted, cursor: 'pointer', boxShadow: t.shadow.sm,
        }}
      ><IconLink size={18} /></button>
    );
  }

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
      <div style={{ display: 'flex', alignItems: 'center', gap: t.space.xs }}>
        <label style={{ display: 'flex', flex: 1, alignItems: 'center', gap: '6px', cursor: 'pointer' }}>
          <input type="checkbox" checked={showCausalLinks} onChange={e => onToggleShowCausalLinks(e.target.checked)} />
          <span style={{ fontSize: t.fontSize.xs, fontWeight: t.fontWeight.semibold, color: d.textMuted, letterSpacing: '0.06em', textTransform: 'uppercase' }}>
            {`Causal links (${causalLinkCount})`}
          </span>
        </label>
        {onCollapsedChange && (
          <button
            onClick={() => onCollapsedChange(true)} title="Collapse" aria-label="Collapse"
            style={{ background: 'none', border: 'none', cursor: 'pointer', color: d.textMuted, display: 'flex', alignItems: 'center', justifyContent: 'center', minWidth: '32px', minHeight: '32px', padding: 0, lineHeight: 1, flexShrink: 0 }}
          ><IconChevronsLeft size={13} /></button>
        )}
      </div>
      {/* 2G4 (ADR-031/UX-05): opt-in canvas R/B loop-label chips —
          independent of the causal-links checkbox above (a loop's own
          summary marker is meaningful even with individual link curves
          hidden), gated only on there being at least one detected loop to
          label at all. */}
      {allLoops.length > 0 && onToggleShowLoopLabels && (
        <label style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer', marginTop: '2px' }}>
          <input type="checkbox" checked={showLoopLabels} onChange={e => onToggleShowLoopLabels(e.target.checked)} />
          <span style={{ fontSize: t.fontSize.xs, color: d.textMuted }}>Loop labels (R/B) on canvas</span>
        </label>
      )}
      {showCausalLinks && causalLinkCount > 0 && (
        <div style={{ fontSize: '10px', color: d.textMuted, lineHeight: 1.4, marginBottom: t.space.xs }}>
          Tap a link's <span style={{ color: d.polarityPositive, fontWeight: t.fontWeight.bold }}>+</span>/<span style={{ color: d.polarityNegative, fontWeight: t.fontWeight.bold }}>−</span> badge to say whether it increases or decreases the target
          {onDeleteLink && ', or delete it below'}.
        </div>
      )}
      {/* Every individual causal link, flat (not the discovered loops
          below) — the direct way to find and delete a specific link
          without needing to tap its exact curve on canvas, which gets
          unreliable once more than a few links cross/overlap (especially
          on a phone). Rendered whenever there's anything to show, same as
          Loops below; its header collapses the list like Patterns' does
          when a model's auto-synced links get long. */}
      {showCausalLinks && causalLinks.length > 0 && (
        <>
          <div
            onClick={() => setLinksOpen(o => !o)}
            style={{
              display: 'flex', alignItems: 'center', justifyContent: 'space-between', cursor: 'pointer',
              fontSize: t.fontSize.xs, fontWeight: t.fontWeight.semibold, color: d.textMuted,
              margin: `${t.space.xs} 0`, letterSpacing: '0.08em', textTransform: 'uppercase',
            }}
          >
            <span>Links</span>
            <span style={{ fontSize: '10px' }}>{linksOpen ? '▾' : '▸'}</span>
          </div>
          {linksOpen && (
            <div style={{ maxHeight: '30vh', overflowY: 'auto', marginBottom: t.space.xs }}>
              {causalLinks.map(link => (
              <div
                key={link.id}
                title={`${link.fromName} → ${link.toName}${link.unbacked ? ' — no evidence or assumption backs this link yet' : ''}`}
                style={{
                  display: 'flex', alignItems: 'center', gap: '6px',
                  padding: '3px 4px 3px 8px', borderRadius: t.radius.sm, marginBottom: '2px',
                  border: `1px solid ${d.border}`,
                }}
              >
                {/* UX-24: polarity is model semantics, not status. */}
                <span
                  style={{
                    fontSize: '11px', fontWeight: 'bold', flexShrink: 0,
                    color: link.polarity === '+' ? d.polarityPositive : d.polarityNegative,
                  }}
                >{link.polarity === '+' ? '+' : '−'}</span>
                <span style={{ flex: 1, minWidth: 0, fontSize: t.fontSize.xs, color: d.text, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {link.fromName} → {link.toName}
                </span>
                {onDeleteLink && (
                  <button
                    onClick={() => onDeleteLink(link.id)}
                    title={`Delete link: ${link.fromName} → ${link.toName}`}
                    aria-label={`Delete causal link from ${link.fromName} to ${link.toName}`}
                    style={{
                      flexShrink: 0, minWidth: '28px', minHeight: '28px', padding: 0,
                      display: 'flex', alignItems: 'center', justifyContent: 'center',
                      background: 'none', border: 'none', borderRadius: t.radius.sm,
                      color: d.textMuted, cursor: 'pointer', lineHeight: 1,
                    }}
                  ><IconTrash size={13} /></button>
                )}
                </div>
              ))}
            </div>
          )}
        </>
      )}
      {showCausalLinks && allLoops.length > 0 && (
        <>
          <div
            onClick={() => setLoopsOpen(o => !o)}
            style={{
              display: 'flex', alignItems: 'center', justifyContent: 'space-between', cursor: 'pointer',
              fontSize: t.fontSize.xs, fontWeight: t.fontWeight.semibold, color: d.textMuted,
              margin: `${t.space.xs} 0`, letterSpacing: '0.08em', textTransform: 'uppercase',
            }}
          >
            <span>Loops</span>
            <span style={{ fontSize: '10px' }}>{loopsOpen ? '▾' : '▸'}</span>
          </div>
          {loopsOpen && (
            <div style={{ maxHeight: '30vh', overflowY: 'auto' }}>
              {allLoops.map(loop => {
                const path = nameOf
                  ? loop.nodeIds.map(nameOf).join(' → ')
                  : loop.nodeIds.join(' → ');
                const label = `${loop.type === 'R' ? 'R' : 'B'}: ${path}`;
                return (
                  <div
                    key={loop.id}
                    title={label}
                    onMouseEnter={() => onHoverLoop && onHoverLoop(loop.id)}
                    onMouseLeave={() => onHoverLoop && onHoverLoop(null)}
                    onClick={() => onSelectLoop && onSelectLoop(loop.stableId)}
                    style={{
                      // UX-24: loop type (R/B) is model semantics, not
                      // status — reinforcing isn't "success" and balancing
                      // isn't "warning". Same blue/orange pair as polarity;
                      // the R/B letter itself already carries the meaning.
                      padding: '3px 8px', borderRadius: t.radius.sm, cursor: onSelectLoop ? 'pointer' : 'default', marginBottom: '2px',
                      background: loop.type === 'R' ? d.polarityPositive + '22' : d.polarityNegative + '22',
                      color: loop.type === 'R' ? d.polarityPositive : d.polarityNegative,
                      border: `1px solid ${loop.type === 'R' ? d.polarityPositive : d.polarityNegative}${selectedLoopId === loop.stableId ? 'ff' : '44'}`,
                      fontWeight: t.fontWeight.semibold, fontSize: t.fontSize.xs,
                      overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                    }}
                  >{label}</div>
                );
              })}
            </div>
          )}
        </>
      )}

      {showCausalLinks && archetypeHints.length > 0 && (
        <div style={{ marginTop: t.space.xs, paddingTop: t.space.xs, borderTop: `1px solid ${d.border}` }}>
          <div
            onClick={() => setPatternsOpen(o => !o)}
            style={{
              display: 'flex', alignItems: 'center', justifyContent: 'space-between', cursor: 'pointer',
              fontSize: t.fontSize.xs, fontWeight: t.fontWeight.semibold, color: d.textMuted,
              letterSpacing: '0.08em', textTransform: 'uppercase',
            }}
          >
            <span>{`Patterns (${archetypeHints.length})`}</span>
            <span style={{ fontSize: '10px' }}>{patternsOpen ? '▾' : '▸'}</span>
          </div>
          {patternsOpen && (
            <div style={{ maxHeight: '30vh', overflowY: 'auto', marginTop: t.space.xs }}>
              <div style={{ fontSize: '10px', color: d.textMuted, lineHeight: 1.4, marginBottom: '4px' }}>
                Loop shapes that match known system archetypes — questions to check, not diagnoses.
              </div>
              {archetypeHints.map((h, i) => {
                const isSelected = isSelectedPattern(h.loopIds);
                return (
                  <div
                    key={i}
                    onMouseEnter={() => onHoverPattern && onHoverPattern(h.loopIds)}
                    onMouseLeave={() => onHoverPattern && onHoverPattern(null)}
                    onClick={() => onSelectPattern && onSelectPattern(h.loopIds)}
                    style={{
                      padding: '4px 6px', borderRadius: t.radius.sm, marginBottom: '3px',
                      background: d.accent + '14', border: `1px solid ${d.accent}${isSelected ? 'ff' : '33'}`,
                      fontSize: '10px', color: d.text, lineHeight: 1.4,
                      cursor: onSelectPattern ? 'pointer' : 'default',
                    }}
                  >
                    <div style={{ fontWeight: t.fontWeight.semibold, color: d.accent, marginBottom: '2px' }}>{h.archetypeName}</div>
                    {h.hint}
                    {/* The loops referenced above, by their own chain (not
                        just "R1"/"B1") — user report: "can we include the
                        code used in the patterns discussion as well as the
                        text description". Same "R: a -> b -> c" format the
                        Loops list above renders, so it's recognizable as
                        the same thing rather than a new convention. */}
                    <div style={{ marginTop: '4px', display: 'flex', flexDirection: 'column', gap: '2px' }}>
                      {h.loopIds.map(loopId => {
                        const loop = loopsByStableId.get(loopId);
                        if (!loop) return null;
                        const path = nameOf ? loop.nodeIds.map(nameOf).join(' → ') : loop.nodeIds.join(' → ');
                        return (
                          <div
                            key={loopId}
                            title={`${loop.type}: ${path}`}
                            style={{
                              fontFamily: t.fontMono, fontSize: '9px', color: loop.type === 'R' ? d.polarityPositive : d.polarityNegative,
                              overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                            }}
                          >{`${loop.type}: ${path}`}</div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
