import { useEffect, useRef, useState } from 'react';
import t from '../shared/tokens.js';
import { useTheme } from '../shared/ThemeContext.jsx';
import { useMediaQuery } from '../shared/useMediaQuery.js';

// Sub-model filter strip for Define's variable tabs — the same pattern as
// Flow's SectionFilterTabs (des-studio src/ui/editors/helpers.jsx): "All",
// one pill per sub-model in its own colour (several can be on at once),
// and "Unassigned" for items in no sub-model.
//
// selected: [] = all, [UNASSIGNED], or sub-model ids.
export const UNASSIGNED = 'unassigned';

export function toggleSubModelPill(selected, id) {
  if (id === 'all') return [];
  if (id === UNASSIGNED) return selected.includes(UNASSIGNED) ? [] : [UNASSIGNED];
  const next = new Set(selected.filter(s => s !== UNASSIGNED));
  if (next.has(id)) next.delete(id); else next.add(id);
  return [...next];
}

export function matchesSubModelFilter(item, selected) {
  if (!selected.length) return true;
  if (selected.includes(UNASSIGNED)) return !item.subModelId;
  return selected.includes(item.subModelId);
}

export default function SubModelFilterPills({ subModels, selected, onChange, singleRow = false }) {
  const { C: d } = useTheme();
  // On a phone the wrap-onto-several-lines strip eats the fixed chrome above
  // the list, leaving room for only a couple of items. Below the mobile
  // breakpoint it becomes a single-line horizontal scroll instead, with an
  // edge fade so it's clear more pills are off-screen. Desktop/tablet keep
  // the wrapping strip unchanged.
  const isMobile = useMediaQuery(`(max-width: ${t.breakpoints.mobile}px)`);
  // singleRow (the Edit tab) forces the same one-line scroll on desktop too,
  // so the strip never grows a second line of pills above the table.
  const scrolls = isMobile || singleRow;
  const stripRef = useRef(null);
  // Which edges hide content: 'start' fades the left, 'end' the right, so a
  // pill scrolled fully into view is never dimmed by a static mask.
  const [edges, setEdges] = useState({ start: false, end: false });

  // Refresh the fade whenever the strip mounts/resizes or is scrolled. A
  // no-op in jsdom (no layout): scrollWidth === clientWidth === 0, so no fade.
  useEffect(() => {
    if (!scrolls) { setEdges({ start: false, end: false }); return; }
    const el = stripRef.current;
    if (!el) return;
    const update = () => {
      const max = el.scrollWidth - el.clientWidth;
      const overflowing = max > 1;
      setEdges({
        start: overflowing && el.scrollLeft > 1,
        end: overflowing && el.scrollLeft < max - 1,
      });
    };
    update();
    el.addEventListener('scroll', update, { passive: true });
    let ro;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(update);
      ro.observe(el);
    } else {
      window.addEventListener('resize', update);
    }
    return () => {
      el.removeEventListener('scroll', update);
      if (ro) ro.disconnect(); else window.removeEventListener('resize', update);
    };
  }, [scrolls, subModels?.length]);

  // Keep a selected pill on screen: switching to mobile can otherwise hide
  // an active filter off the left/right edge. Best-effort (jsdom no-op).
  useEffect(() => {
    if (!scrolls || !selected?.length) return;
    const el = stripRef.current?.querySelector('[aria-pressed="true"]');
    el?.scrollIntoView?.({ inline: 'nearest', block: 'nearest' });
  }, [scrolls, selected]);

  if (!subModels?.length) return null;
  const pills = [
    { id: 'all', label: 'All', color: d.textMuted },
    ...subModels.map(sm => ({ id: sm.id, label: sm.name || 'Untitled sub-model', color: sm.color || d.accent })),
    { id: UNASSIGNED, label: 'Unassigned', color: d.textMuted },
  ];
  // Fade only the edge(s) that actually hide content. The mask is applied to
  // a wrapper (not the scrolling element) so it can't interfere with scroll.
  let fade = null;
  if (edges.start && edges.end) {
    fade = 'linear-gradient(to right, transparent 0, #000 14px, #000 calc(100% - 20px), transparent 100%)';
  } else if (edges.end) {
    fade = 'linear-gradient(to right, #000 calc(100% - 20px), transparent 100%)';
  } else if (edges.start) {
    fade = 'linear-gradient(to right, transparent 0, #000 14px)';
  }
  const fadeStyle = fade ? { WebkitMaskImage: fade, maskImage: fade } : undefined;
  return (
    <div style={fadeStyle}>
      <div
        ref={stripRef}
        role="group"
        aria-label="Filter by sub-model"
        style={{
          display: 'flex', gap: 5,
          flexWrap: scrolls ? 'nowrap' : 'wrap',
          overflowX: scrolls ? 'auto' : 'visible',
          WebkitOverflowScrolling: 'touch',
        }}
      >
        {pills.map(p => {
          const active = p.id === 'all' ? selected.length === 0 : selected.includes(p.id);
          return (
            <button
              key={p.id}
              type="button"
              aria-pressed={active}
              onClick={() => onChange(toggleSubModelPill(selected, p.id))}
              style={{
                fontSize: '11px', fontWeight: active ? t.fontWeight.bold : t.fontWeight.normal, fontFamily: 'inherit',
                padding: '5px 12px', borderRadius: 14, cursor: 'pointer',
                flexShrink: 0,
                whiteSpace: 'nowrap',
                border: `1px solid ${active ? p.color : `${p.color}55`}`,
                background: active ? `${p.color}22` : 'transparent',
                color: active ? p.color : d.textMuted,
                transition: 'border-color 120ms ease, background 120ms ease',
              }}
            >
              {active && p.id !== 'all' && p.id !== UNASSIGNED && (
                <span style={{ display: 'inline-block', width: 9, height: 9, borderRadius: '50%', background: p.color, marginRight: 5, verticalAlign: 'middle' }} />
              )}
              {p.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
