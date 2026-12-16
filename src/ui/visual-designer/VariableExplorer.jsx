import { useState, useMemo, useRef, useEffect } from 'react';
import t from '../shared/tokens.js';
import { useTheme } from '../shared/ThemeContext.jsx';
import { NODE_LABELS } from '../../shared/nodeLabels.js';
import { IconTrendingUp, IconSearch, IconTarget, IconEye, IconEyeOff, IconChevronsRight, IconChevronsLeft, IconKindStock, IconKindFlow, IconKindAux, IconKindConstant } from '../shared/Icon.jsx';
import { formatDisplayNumber } from '../shared/charts/formatValue.js';
import DismissibleHint from '../shared/DismissibleHint.jsx';

// Top margin (12px) plus room for React Flow's Controls in the canvas's
// bottom-left corner (four 26px buttons, 15px inset) with a small gap.
// Phones put the Controls bottom-right instead, so this applies off-mobile.
export const EXPLORER_CONTROLS_CLEARANCE = 12 + 4 * 27 + 15 + 12;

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

// A subscripted variable's live value is one number per element — shown as
// its min–max range across elements (a single number when they all agree),
// with every element's value in the tooltip. Element keys are '|'-joined
// composites for multi-dimensional variables; shown comma-separated.
export function elementRangeValue(byElement) {
  const entries = Object.entries(byElement || {}).filter(([, v]) => typeof v === 'number' && Number.isFinite(v));
  if (entries.length === 0) return null;
  const nums = entries.map(([, v]) => v);
  const min = Math.min(...nums);
  const max = Math.max(...nums);
  const text = min === max ? formatDisplayNumber(min) : `${formatDisplayNumber(min)}–${formatDisplayNumber(max)}`;
  const title = entries.map(([k, v]) => `${k.split('|').join(', ')}: ${formatDisplayNumber(v)}`).join('\n');
  return { text, title };
}

function itemValue(item, kind, scrubValues, scrubElementValues) {
  // A live replay value is a number scaled to the variable's own magnitude,
  // so it must NOT be integer-rounded (Math.round turned every fractional
  // value into 0, which the readOnly column then hid behind its "—"
  // placeholder). formatDisplayNumber is the same magnitude-scaled formatter
  // the metric cards/sliders use: 0 dp above 10, 1 dp 1-10, 2 dp below 1,
  // commas for readability, "—" for non-finite.
  if (scrubValues && scrubValues[item.id] !== undefined) return formatDisplayNumber(scrubValues[item.id]);
  const range = scrubElementValues ? elementRangeValue(scrubElementValues[item.id]) : null;
  if (range) return range.text;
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
  model, visibleTypes, onSelect, onAdd, onDragStart, scrubValues, scrubElementValues,
  onClearFocus, hasAutoLayout, hasFocus,
  collapsed, onCollapsedChange, isMobile, readOnly, filterIds, width = 220, onResizeStart, onResizeKeyDown,
  selectedId = null, selectedType = null,
  onFocusOnCanvas, focusableKinds = null,
  hiddenIds = null, onToggleHidden = null,
  onExplore = null, revealRequest = null,
}) {
  const { C: d } = useTheme();
  const [search, setSearch] = useState('');
  // Amounts/Flows (stocks/flows) are the model backbone and start expanded;
  // everything else (auxiliaries/constants/table functions) starts
  // collapsed to just its header+count — on a model with dozens of
  // constants, listing every one by default makes this panel unusable.
  const [expandedKinds, setExpandedKinds] = useState(() => new Set(['stock', 'flow']));
  const [hoveredId, setHoveredId] = useState(null);
  const [revealHighlightKey, setRevealHighlightKey] = useState(null);
  const itemRefs = useRef(new Map());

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
    if (el) el.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' });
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

  // A reciprocal "Show in Explorer" request: clear any hiding text search,
  // expand the item's section, scroll to its row even when it was already
  // selected, and briefly highlight it so it is easy to spot on a long list.
  const revealKey = revealRequest?.id ? `${revealRequest.kind}:${revealRequest.id}` : null;
  useEffect(() => {
    if (!revealRequest?.id) return undefined;
    setSearch('');
    if (revealRequest.kind) {
      setExpandedKinds(prev => (prev.has(revealRequest.kind) ? prev : new Set(prev).add(revealRequest.kind)));
    }
    const key = `${revealRequest.kind}:${revealRequest.id}`;
    setRevealHighlightKey(key);
    const timer = setTimeout(() => setRevealHighlightKey(current => (current === key ? null : current)), 1500);
    return () => clearTimeout(timer);
  }, [revealRequest]);
  useEffect(() => {
    if (!revealKey) return;
    const el = itemRefs.current.get(revealKey);
    if (el) el.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' });
  }, [revealRequest, revealKey, expandedKinds, search, filtered, filterIds]);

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
        // below). On desktop/tablet it stops short of the canvas's
        // bottom-left zoom/fit controls (EXPLORER_CONTROLS_CLEARANCE), which a
        // long variable list used to cover.
        // On phones the canvas toolbar (also zIndex 10, later in the DOM) can
        // overlap this panel's header — lift the panel above it so the Collapse
        // button stays tappable.
        position: 'absolute', left: '12px', top: '12px', zIndex: isMobile ? 12 : 10,
        width: isMobile ? 'min(220px, 78vw)' : `${width}px`,
        maxHeight: isMobile ? '60vh' : `calc(100% - ${EXPLORER_CONTROLS_CLEARANCE}px)`,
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
          type="text" value={search} placeholder="Filter this list…"
          aria-label="Filter this list"
          onChange={e => setSearch(e.target.value)}
          style={{ flex: 1, boxSizing: 'border-box', padding: '5px 8px', background: d.inputBg, border: `1px solid ${d.inputBorder}`, borderRadius: t.radius.sm, fontSize: t.fontSize.xs, color: d.text }}
        />
        <button
          onClick={() => onCollapsedChange(true)} title="Collapse" aria-label="Collapse"
          style={{ background: 'none', border: 'none', cursor: 'pointer', color: d.textMuted, display: 'flex', alignItems: 'center', justifyContent: 'center', minWidth: '44px', minHeight: '44px', padding: 0, lineHeight: 1 }}
        ><IconChevronsLeft size={16} /></button>
      </div>

      {/* Pinning hint + Clear focus. The Layout menu that used to live here
          moved to the canvas toolbar (LayoutMenu.jsx), next to View — this
          panel is now purely a list/navigator. Clear focus still applies in
          readOnly, since the hidden-dependency badge (StockNode/FlowNode)
          can set focus there too. */}
      {hasAutoLayout && (
        <DismissibleHint storageKey="layoutPinning">
          Dragging a node pins it — Re-layout leaves pinned nodes exactly where they are. Use Layout → Reset all to clear every pin and start fresh.
        </DismissibleHint>
      )}
      {hasFocus && (
        <div style={{ display: 'flex', gap: t.space.xs, padding: t.space.xs, borderTop: `1px solid ${d.border}` }}>
          <button
            onClick={onClearFocus} title="Clear focus"
            style={{ flex: 1, padding: '4px 0', background: 'none', border: `1px solid ${d.danger}55`, borderRadius: t.radius.sm, color: d.danger, fontSize: '11px', cursor: 'pointer' }}
          >✕ Clear focus</button>
        </div>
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
          // While a search or a focus-filter is active, force every section
          // with matches open so results are never hidden behind a
          // collapsed section — same "filter forces expand" convention as
          // FormsEditor's effectiveExpanded.
          const isExpanded = (search.trim() || filterIds) ? items.length > 0 : expandedKinds.has(sec.kind);
          if (filterIds && items.length === 0) return null;
          // Rows of a kind that isn't currently drawn on the canvas are dimmed
          // (display only — the View menu is where kinds are shown/hidden).
          const isVisible = !visibleTypes || visibleTypes.has(sec.kind);

          return (
            <div key={sec.kind}>
              {/* Section header — toggles this section's expand/collapse.
                  Showing/hiding a kind on the canvas lives in the canvas
                  View menu (ViewMenu.jsx), not here. */}
              <div
                style={{ display: 'flex', alignItems: 'center', gap: t.space.xs, padding: '6px 10px', borderBottom: `1px solid ${d.border}22`, cursor: 'pointer' }}
                onClick={() => toggleExpand(sec.kind)}
              >
                <span aria-hidden="true" style={{ fontSize: '13px', display: 'flex' }}>{sec.icon}</span>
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
                const val = itemValue(item, sec.kind, scrubValues, scrubElementValues);
                const elementTitle = scrubElementValues ? elementRangeValue(scrubElementValues[item.id])?.title : undefined;
                const isSelected = selectedId === item.id && selectedType === sec.kind;
                const isHidden = !!hiddenIds?.has(item.id);
                const isHovered = hoveredId === `${sec.kind}:${item.id}`;
                const isRevealHighlighted = revealHighlightKey === `${sec.kind}:${item.id}`;
                const canFocus = !focusableKinds || focusableKinds.includes(sec.kind);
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
                    data-reveal-highlight={isRevealHighlighted ? 'true' : undefined}
                    style={{
                      position: 'relative', display: 'flex', alignItems: 'center', gap: t.space.xs,
                      padding: '4px 10px 4px 28px', borderBottom: `1px solid ${d.border}11`,
                      cursor: onSelect ? 'pointer' : 'default', opacity: isVisible && !isHidden ? 1 : 0.4,
                      background: isRevealHighlighted ? d.accent + '33' : isSelected ? d.accent + '22' : 'transparent',
                      outline: isRevealHighlighted ? `2px solid ${d.accent}` : isSelected ? `1px solid ${d.accent}66` : 'none',
                      transition: 'background 0.2s ease, outline-color 0.2s ease',
                    }}
                  >
                    <span style={{ flex: 1, minWidth: 0, fontSize: t.fontSize.xs, fontWeight: t.fontWeight.medium, color: d.text, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{item.name}</span>
                    {/* Run/Flow replay only: a persistent value column instead
                        of relying on hover — Design mode tried this and
                        dropped it because a column wide enough for a full
                        equation ate too much of the panel, but readOnly rows
                        are almost always a short live replay number
                        (auxiliaries/constants recorded during the run), so a
                        ellipsis-truncated column that widens with the panel
                        (full text still available via the native title
                        tooltip) works where it didn't for Design's raw
                        equations. */}
                    {readOnly && (
                      <span
                        data-testid="variable-value"
                        title={elementTitle || val || undefined}
                        style={{
                          // Grows with the panel (user report: widening the
                          // explorer left this column stuck at 90px) — up to
                          // 60% of the row, never below a short number's width.
                          flex: '0 1 auto', minWidth: '3.5em', maxWidth: '60%', fontSize: t.fontSize.xs, fontFamily: t.fontMono,
                          color: val && val !== '—' ? d.text : d.textMuted, overflow: 'hidden', textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap', textAlign: 'right',
                        }}
                      >{val || '—'}</span>
                    )}
                    {/* Relationship Focus from the Explorer. Always rendered
                        in Design (not hover-only) so it is reachable by
                        touch and keyboard. */}
                    {onExplore && !readOnly && (
                      <button
                        type="button"
                        onClick={e => { e.stopPropagation(); onExplore(item.id, sec.kind); }}
                        title={`Explore connections for ${item.name}`}
                        aria-label={`Explore connections for ${item.name}`}
                        style={{
                          flexShrink: 0, background: 'none', border: 'none', padding: isMobile ? '6px' : 0, margin: isMobile ? '-6px 0' : 0,
                          display: 'flex', color: d.accent, lineHeight: 1, cursor: 'pointer',
                        }}
                      ><IconTarget size={12} /></button>
                    )}
                    {onFocusOnCanvas && (isMobile || isSelected || hoveredId === `${sec.kind}:${item.id}`) && (
                      <button
                        disabled={!canFocus}
                        onClick={e => { e.stopPropagation(); onFocusOnCanvas(item.id, sec.kind); }}
                        title={!canFocus
                          ? 'Only stocks and flows can be located in the Stocks & flows diagram' : `Locate ${item.name} on canvas`}
                        aria-label={`Locate ${item.name} on canvas`}
                        style={{
                          flexShrink: 0, background: 'none', border: 'none', padding: 0, margin: 0,
                          display: 'flex', color: d.accent, lineHeight: 1,
                          ...(!canFocus
                            ? { opacity: 0.4, cursor: 'not-allowed' } : { cursor: 'pointer' }),
                        }}
                      ><IconSearch size={12} /></button>
                    )}
                    {/* Hide/show this one element on the canvas. Always
                        shown on phones (no hover) and for a hidden row, so
                        it can always be brought back from here. */}
                    {onToggleHidden && (isHidden || isHovered || isMobile) && (
                      <button
                        onClick={e => { e.stopPropagation(); onToggleHidden(item.id); }}
                        title={isHidden ? `Show ${item.name}` : `Hide ${item.name}`}
                        aria-label={isHidden ? `Show ${item.name}` : `Hide ${item.name}`}
                        aria-pressed={isHidden}
                        style={{
                          flexShrink: 0, background: 'none', border: 'none', padding: isMobile ? '6px' : 0, margin: isMobile ? '-6px 0' : 0,
                          display: 'flex', color: isHidden ? d.textMuted : d.accent, cursor: 'pointer', lineHeight: 1,
                        }}
                      >{isHidden ? <IconEyeOff size={12} /> : <IconEye size={12} />}</button>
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
