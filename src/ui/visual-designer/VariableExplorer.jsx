import { useState, useMemo, useRef, useEffect } from 'react';
import t from '../shared/tokens.js';
import { useTheme } from '../shared/ThemeContext.jsx';
import { NODE_LABELS } from '../../shared/nodeLabels.js';
import { IconTrendingUp, IconSearch, IconChevronsRight, IconChevronsLeft, IconChevronDown, IconKindStock, IconKindFlow, IconKindAux, IconKindConstant } from '../shared/Icon.jsx';
import { formatDisplayNumber } from '../shared/charts/formatValue.js';
import ContextMenu from './ContextMenu.jsx';
import DismissibleHint from '../shared/DismissibleHint.jsx';

// Every kind now uses a themeable SVG glyph (currentColor-driven, so it
// tracks light/dark/high-contrast automatically) instead of a typographic
// stand-in or a color emoji — the latter renders differently per OS and
// can't be recolored at all. See Icon.jsx's header.
const SECTIONS = [
  { kind: 'stock',         label: NODE_LABELS.stock.plural,         icon: <IconKindStock size={13} />,    colorKey: 'sdStock' },
  { kind: 'flow',          label: NODE_LABELS.flow.plural,          icon: <IconKindFlow size={13} />,     colorKey: 'sdFlow' },
  { kind: 'auxiliary',     label: NODE_LABELS.auxiliary.plural,     icon: <IconKindAux size={13} />,      colorKey: 'sdAux' },
  { kind: 'constant',      label: NODE_LABELS.constant.plural,      icon: <IconKindConstant size={13} />, colorKey: 'sdConstant' },
  { kind: 'tableFunction', label: NODE_LABELS.tableFunction.plural, icon: <IconTrendingUp size={13} />,   colorKey: 'sdTable' },
];

const LIST_KEY = { stock: 'stocks', flow: 'flows', auxiliary: 'auxiliaries', constant: 'constants', tableFunction: 'tableFunctions' };

function itemValue(item, kind, scrubValues) {
  // A live replay value is a number scaled to the variable's own magnitude,
  // so it must NOT be integer-rounded (Math.round turned every fractional
  // value into 0, which the readOnly column then hid behind its "—"
  // placeholder). formatDisplayNumber is the same magnitude-scaled formatter
  // the metric cards/sliders use: 0 dp above 10, 1 dp 1-10, 2 dp below 1,
  // commas for readability, "—" for non-finite.
  if (scrubValues && scrubValues[item.id] !== undefined) return formatDisplayNumber(scrubValues[item.id]);
  if (kind === 'constant') return typeof item.value === 'number' && Number.isFinite(item.value) ? String(item.value) : '';
  if (kind === 'stock') return item.initialEquation || '';
  if (kind === 'flow' || kind === 'auxiliary') return item.equation || '';
  if (kind === 'tableFunction') return item.interpolation || '';
  return '';
}

// Run/Flow replay (readOnly): every kind except table functions (not a
// canvas-node concept the way the other four are). Stocks/flows used to be
// left out here on the reasoning that they're already visible as canvas
// nodes with live tank-fill values — but the Explorer is also how a user
// re-centers the canvas on a node after panning/zooming away, and that's
// just as useful for a stock or flow as for a hidden auxiliary/constant
// (user report: "let's show stock and flows too so we can use this to
// centre a node").
const READONLY_SECTIONS = SECTIONS.filter(sec => sec.kind !== 'tableFunction');

export default function VariableExplorer({
  model, visibleTypes, onToggleType, onSelect, onAdd, onDragStart, scrubValues,
  onAutoLayout, onAutoLayoutAmountsFlows, onRelayoutAll, onClearFocus, hasAutoLayout, hasFocus,
  collapsed, onCollapsedChange, isMobile, readOnly, filterIds, width = 220, onResizeStart, onResizeKeyDown,
  selectedId = null, selectedType = null,
  onFocusOnCanvas,
}) {
  const { C: d } = useTheme();
  const [search, setSearch] = useState('');
  // Amounts/Flows (stocks/flows) are the model backbone and start expanded;
  // everything else (auxiliaries/constants/table functions) starts
  // collapsed to just its header+count — on a model with dozens of
  // constants, listing every one by default makes this panel unusable.
  const [expandedKinds, setExpandedKinds] = useState(() => new Set(['stock', 'flow']));
  const [hoveredId, setHoveredId] = useState(null);
  const itemRefs = useRef(new Map());
  // UX-14: the three glyph-compound layout buttons (⇄ Auto / ⇄ Stocks+Flows
  // / 📌⇄ All) folded into one labelled "Layout" menu — same three
  // operations, same handlers, just discoverable words instead of glyphs.
  const [layoutMenuAnchor, setLayoutMenuAnchor] = useState(null);
  const layoutBtnRef = useRef(null);

  function toggleExpand(kind) {
    setExpandedKinds(prev => {
      const next = new Set(prev);
      if (next.has(kind)) next.delete(kind); else next.add(kind);
      return next;
    });
  }

  // When the canvas (or another surface) selects a variable, scroll it into
  // view inside the Explorer and make sure its section is expanded.
  useEffect(() => {
    if (!selectedId || !selectedType) return;
    const kind = { stock: 'stock', flow: 'flow', auxiliary: 'auxiliary', constant: 'constant', tableFunction: 'tableFunction' }[selectedType];
    if (!kind) return;
    setExpandedKinds(prev => new Set(prev).add(kind));
    const el = itemRefs.current.get(`${kind}:${selectedId}`);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [selectedId, selectedType]);

  const sections = readOnly ? READONLY_SECTIONS : SECTIONS;

  const filtered = useMemo(() => {
    if (!search.trim()) return null;
    const q = search.toLowerCase();
    const result = {};
    for (const sec of sections) {
      const list = model[LIST_KEY[sec.kind]] || [];
      result[sec.kind] = list.filter(v => v.name?.toLowerCase().includes(q));
    }
    return result;
  }, [model, search, sections]);

  if (collapsed) {
    return (
      <div style={{ position: 'absolute', left: '12px', top: '12px', zIndex: 10, display: 'flex', flexDirection: 'column', gap: t.space.xs, pointerEvents: 'none' }}>
        <button
          onClick={() => onCollapsedChange(false)}
          title={readOnly ? `Show ${NODE_LABELS.auxiliary.plural.toLowerCase()} & ${NODE_LABELS.constant.plural.toLowerCase()}` : 'Expand Variable Explorer'}
          aria-label={readOnly ? `Show ${NODE_LABELS.auxiliary.plural.toLowerCase()} & ${NODE_LABELS.constant.plural.toLowerCase()}` : 'Expand Variable Explorer'}
          style={{
            width: '44px', height: '44px', display: 'flex', alignItems: 'center', justifyContent: 'center',
            background: d.surfaceAlt, border: `1px solid ${d.border}`, borderRadius: t.radius.md,
            color: d.textMuted, cursor: 'pointer', boxShadow: t.shadow.sm, pointerEvents: 'auto',
          }}
        >{readOnly ? <IconKindConstant size={18} /> : <IconChevronsRight size={18} />}</button>
      </div>
    );
  }

  return (
    <div
      style={{
        // Desktop/tablet: the width is a lifted prop (VisualDesigner's
        // explorerWidth, drag-adjustable via the right-edge handle below and
        // persisted across sessions) so the node palette can track the
        // panel's edge. On phones it falls back to min(...) — keeps this
        // from ever exceeding ~4/5 of a phone-width canvas — and the resize
        // handle is omitted. maxHeight only tightens to a viewport-relative
        // cap on phones (mirrors InspectorPanel's mobile bottom-sheet cap
        // below) — leaving it at calc(100% - 24px) on desktop/tablet so a
        // long variable list keeps its current room.
        // On phones the canvas toolbar (also zIndex 10, later in the DOM) can
        // overlap this panel's header — lift the panel above it so the Collapse
        // button stays tappable.
        position: 'absolute', left: '12px', top: '12px', zIndex: isMobile ? 12 : 10,
        width: isMobile ? 'min(220px, 78vw)' : `${width}px`,
        maxHeight: isMobile ? '60vh' : 'calc(100% - 24px)',
        background: d.surfaceAlt, border: `1px solid ${d.border}`, borderRadius: t.radius.md,
        boxShadow: t.shadow.md, display: 'flex', flexDirection: 'column',
      }}
    >
      {/* Horizontal resize handle — right edge, desktop/tablet only. The
          drag logic lives in VisualDesigner (onResizeStart), same
          window-listener pattern as the Inspector's left-edge handle.
          role="separator" + tabIndex + onKeyDown (ArrowLeft/Right, handled
          by VisualDesigner's onResizeKeyDown) give keyboard users a way to
          resize this panel too, not just a drag-only affordance. */}
      {onResizeStart && !isMobile && (
        <div
          onPointerDown={onResizeStart}
          onKeyDown={onResizeKeyDown}
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize variable explorer panel"
          tabIndex={0}
          title="Drag to resize (or use ← →)"
          // Invisible hit target (the seam is the panel's own border) widened
          // for touch — this handle is gated off on narrow phone widths above
          // but still renders on a touch tablet at desktop-ish widths, where
          // 6px is too thin to reliably grab. See the Inspector panel's
          // mirrored handle in VisualDesigner.jsx for the same treatment.
          style={{ position: 'absolute', right: '-2px', top: 0, bottom: 0, width: '10px', cursor: 'col-resize', zIndex: 5, touchAction: 'none' }}
        />
      )}
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', gap: t.space.sm, padding: t.space.sm, borderBottom: `1px solid ${d.border}` }}>
        <input
          type="text" value={search} placeholder="Find…"
          onChange={e => setSearch(e.target.value)}
          style={{ flex: 1, boxSizing: 'border-box', padding: '5px 8px', background: d.inputBg, border: `1px solid ${d.inputBorder}`, borderRadius: t.radius.sm, fontSize: t.fontSize.xs, color: d.text }}
        />
        <button
          onClick={() => onCollapsedChange(true)} title="Collapse" aria-label="Collapse"
          style={{ background: 'none', border: 'none', cursor: 'pointer', color: d.textMuted, display: 'flex', alignItems: 'center', justifyContent: 'center', minWidth: '44px', minHeight: '44px', padding: 0, lineHeight: 1 }}
        ><IconChevronsLeft size={16} /></button>
      </div>

      {/* Footer actions — auto-layout is author-only (never passed in
          readOnly); Clear focus still applies since the hidden-dependency
          badge (StockNode/FlowNode) can set focus in readOnly mode too.
          UX-14: the old three glyph-compound buttons (⇄ Auto / ⇄
          Stocks+Flows / 📌⇄ All — none of them self-explanatory, "📌⇄ All"
          least of all) are one labelled "Layout" menu now; same three
          handlers underneath, unchanged. */}
      {hasAutoLayout && (
        <DismissibleHint storageKey="layoutPinning">
          Dragging a node pins it — Re-layout leaves pinned nodes exactly where they are. Use Layout → Reset all to clear every pin and start fresh.
        </DismissibleHint>
      )}
      {(hasAutoLayout || hasFocus) && (
        <div style={{ display: 'flex', gap: t.space.xs, padding: t.space.xs, borderTop: `1px solid ${d.border}` }}>
          {hasAutoLayout && (
            <button
              ref={layoutBtnRef}
              onClick={() => {
                const r = layoutBtnRef.current.getBoundingClientRect();
                setLayoutMenuAnchor({ x: r.left, y: r.bottom + 4 });
              }}
              title="Re-layout the canvas"
              style={{ flex: 1, padding: '4px 0', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '4px', background: 'none', border: `1px solid ${d.border}`, borderRadius: t.radius.sm, color: d.textMuted, fontSize: '11px', cursor: 'pointer' }}
            >Layout <IconChevronDown size={11} /></button>
          )}
          {hasFocus && (
            <button
              onClick={onClearFocus} title="Clear focus"
              style={{ flex: 1, padding: '4px 0', background: 'none', border: `1px solid ${d.danger}55`, borderRadius: t.radius.sm, color: d.danger, fontSize: '11px', cursor: 'pointer' }}
            >✕ Clear focus</button>
          )}
        </div>
      )}
      {layoutMenuAnchor && (
        <ContextMenu
          x={layoutMenuAnchor.x} y={layoutMenuAnchor.y}
          onClose={() => setLayoutMenuAnchor(null)}
          items={[
            { label: 'Tidy unpinned', onClick: onAutoLayout },
            onAutoLayoutAmountsFlows && { label: 'Tidy stocks & flows', onClick: onAutoLayoutAmountsFlows },
            onRelayoutAll && { label: 'Reset all (includes pinned…)', onClick: onRelayoutAll, danger: true },
          ].filter(Boolean)}
        />
      )}

      {/* Sections */}
      <div style={{ flex: 1, overflowY: 'auto' }}>
        {sections.map(sec => {
          const key = LIST_KEY[sec.kind];
          let items = (filtered ? filtered[sec.kind] : model[key]) || [];
          // A focused node (hidden-dependency badge click) narrows the list
          // down to just its own inputs instead of the full kind — the
          // panel auto-expands those sections below so the narrowed result
          // is never hidden behind a collapsed header.
          if (filterIds) items = items.filter(item => filterIds.has(item.id));
          const isVisible = visibleTypes.has(sec.kind);
          // While a search or a focus-filter is active, force every section
          // with matches open so results are never hidden behind a
          // collapsed section — same "filter forces expand" convention as
          // FormsEditor's effectiveExpanded.
          const isExpanded = (search.trim() || filterIds) ? items.length > 0 : expandedKinds.has(sec.kind);
          if (filterIds && items.length === 0) return null;

          return (
            <div key={sec.kind}>
              {/* Section header — the icon toggles this kind's canvas
                  visibility (author-only — readOnly/Run view passes no
                  onToggleType so calc/constant nodes can never be pulled
                  onto that canvas, keeping it to just the stock/flow
                  backbone); the rest of the row toggles this section's
                  expand/collapse, independently. */}
              <div
                style={{ display: 'flex', alignItems: 'center', gap: t.space.xs, padding: '6px 10px', borderBottom: `1px solid ${d.border}22`, cursor: 'pointer' }}
                onClick={() => toggleExpand(sec.kind)}
              >
                <span
                  onClick={onToggleType ? (e => { e.stopPropagation(); onToggleType(sec.kind); }) : undefined}
                  onKeyDown={onToggleType ? (e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); onToggleType(sec.kind); } }) : undefined}
                  role={onToggleType ? 'button' : undefined}
                  tabIndex={onToggleType ? 0 : undefined}
                  title={onToggleType ? (isVisible ? `Hide ${sec.label} on canvas` : `Show ${sec.label} on canvas`) : sec.label}
                  aria-label={onToggleType ? (isVisible ? `Hide ${sec.label} on canvas` : `Show ${sec.label} on canvas`) : undefined}
                  style={{ fontSize: '13px', opacity: isVisible ? 1 : 0.3, cursor: onToggleType ? 'pointer' : 'default' }}
                >{sec.icon}</span>
                <span style={{ flex: 1, fontSize: t.fontSize.xs, fontWeight: t.fontWeight.semibold, color: d.textMuted, letterSpacing: '0.03em' }}>{sec.label}</span>
                <span style={{ fontSize: '10px', color: d.textMuted }}>{items.length}</span>
                {onAdd && (
                  <button
                    onClick={e => { e.stopPropagation(); onAdd(sec.kind); }}
                    style={{ background: 'none', border: 'none', cursor: 'pointer', color: d.accent, fontSize: '14px', padding: 0, lineHeight: 1 }}
                  >+</button>
                )}
                <span style={{ fontSize: '10px', color: d.textMuted, width: '10px', textAlign: 'center' }}>{isExpanded ? '▾' : '▸'}</span>
              </div>
              {/* Items */}
              {isExpanded && items.map(item => {
                const val = itemValue(item, sec.kind, scrubValues);
                const isSelected = selectedId === item.id && selectedType === sec.kind;
                return (
                  <div
                    key={item.id}
                    ref={el => { if (el) itemRefs.current.set(`${sec.kind}:${item.id}`, el); else itemRefs.current.delete(`${sec.kind}:${item.id}`); }}
                    draggable={!readOnly}
                    onClick={() => onSelect && onSelect(item.id, sec.kind)}
                    onMouseEnter={() => setHoveredId(`${sec.kind}:${item.id}`)}
                    onMouseLeave={() => setHoveredId(h => h === `${sec.kind}:${item.id}` ? null : h)}
                    // Carries the dragged item's own id, not just its kind
                    // (bug fix: a bare-kind payload gave the drop handler no
                    // way to tell "place this exact variable" apart from
                    // "create a new one of this kind", so dropping an
                    // existing row here used to silently mint a brand-new
                    // blank variable instead of moving the one you dragged —
                    // see VisualDesigner.jsx's onDrop). JSON-encoded so the
                    // drop handler can tell this apart from NodePalette's
                    // own bare-kind-string drag payload (a bare kind like
                    // "stock" isn't valid JSON, so a parse failure there
                    // means "NodePalette, create new" unambiguously).
                    onDragStart={readOnly ? undefined : e => { e.dataTransfer.setData('text/plain', JSON.stringify({ kind: sec.kind, id: item.id })); e.dataTransfer.effectAllowed = 'copy'; }}
                    role={onSelect ? 'button' : undefined}
                    aria-label={onSelect ? `Open ${item.name} details` : undefined}
                    title={onSelect ? val || item.name : undefined}
                    style={{
                      position: 'relative', display: 'flex', alignItems: 'center', gap: t.space.xs,
                      padding: '4px 10px 4px 28px', borderBottom: `1px solid ${d.border}11`,
                      cursor: onSelect ? 'pointer' : 'default', opacity: isVisible ? 1 : 0.4,
                      background: isSelected ? d.accent + '22' : 'transparent',
                      outline: isSelected ? `1px solid ${d.accent}66` : 'none',
                    }}
                  >
                    <span style={{ flex: 1, minWidth: 0, fontSize: t.fontSize.xs, fontWeight: t.fontWeight.medium, color: d.text, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{item.name}</span>
                    {/* Run/Flow replay only: a persistent value column instead
                        of relying on hover — Design mode tried this and
                        dropped it because a column wide enough for a full
                        equation ate too much of the panel, but readOnly rows
                        are almost always a short live replay number
                        (auxiliaries/constants recorded during the run), so a
                        narrow, ellipsis-truncated column (full text still
                        available via the native title tooltip) works where
                        it didn't for Design's raw equations. */}
                    {readOnly && (
                      <span
                        data-testid="variable-value"
                        title={val || undefined}
                        style={{
                          flexShrink: 0, maxWidth: '90px', fontSize: t.fontSize.xs, fontFamily: t.fontMono,
                          color: val && val !== '—' ? d.text : d.textMuted, overflow: 'hidden', textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap', textAlign: 'right',
                        }}
                      >{val || '—'}</span>
                    )}
                    {onFocusOnCanvas && hoveredId === `${sec.kind}:${item.id}` && !isMobile && (
                      <button
                        onClick={e => { e.stopPropagation(); onFocusOnCanvas(item.id, sec.kind); }}
                        title="Focus on canvas"
                        aria-label={`Focus ${item.name} on canvas`}
                        style={{
                          flexShrink: 0, background: 'none', border: 'none', padding: 0, margin: 0,
                          display: 'flex', color: d.accent, cursor: 'pointer', lineHeight: 1,
                        }}
                      ><IconSearch size={12} /></button>
                    )}
                    {onSelect && hoveredId === `${sec.kind}:${item.id}` && !isMobile && (
                      <span style={{ flexShrink: 0, fontSize: t.fontSize.xs, color: d.accent, marginLeft: 'auto', paddingLeft: t.space.xs }}>›</span>
                    )}
                    {/* Design mode only — readOnly rows show the value in
                        their own persistent column above instead, making
                        this floating tooltip redundant there. */}
                    {!readOnly && hoveredId === `${sec.kind}:${item.id}` && val && (
                      <div
                        data-testid="formula-tooltip"
                        style={{
                          position: 'absolute', left: '28px', bottom: '100%', zIndex: 20,
                          maxWidth: 'calc(100% - 28px)', padding: '6px 10px',
                          background: d.surface, border: `1px solid ${d.border}`, borderRadius: t.radius.sm,
                          boxShadow: t.shadow.md, color: d.text, fontSize: t.fontSize.xs, fontFamily: t.fontMono,
                          whiteSpace: 'pre-wrap', wordBreak: 'break-word', pointerEvents: 'none',
                        }}
                      >
                        {val}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          );
        })}
      </div>
    </div>
  );
}
