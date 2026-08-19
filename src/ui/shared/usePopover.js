// ui/shared/usePopover.js — shared open/position/dismiss behaviour for a
// trigger-anchored portal popover: click-outside, Escape, and
// viewport-clamped positioning. Extracted from TopBarActions.jsx's old
// MenuButton so HeaderAccountMenu.jsx (which additionally layers a focus
// trap on top — see its own effect) shares the exact same anchoring math
// instead of drifting from it over time.
//
// Popover content is expected to be portal-rendered into document.body
// rather than nested inside whatever header happens to contain the
// trigger button — ModelDetail.jsx's header sets overflowX:'auto' for
// mobile safety, which per spec forces overflow-y to 'auto' too, turning
// the header into a clipping container that would cut off a plain
// position:absolute popover. Mount off-screen/invisible first (pos.visible
// stays false), measure via getBoundingClientRect once actually in the
// DOM, then reveal in the clamped position — avoids a first-paint flash at
// the wrong spot.
import { useState, useRef, useEffect } from 'react';
import { clampPopoverPosition } from './popoverPosition.js';

export function usePopover() {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef(null);
  const popoverRef = useRef(null);
  const [pos, setPos] = useState({ top: 0, left: 0, visible: false });

  useEffect(() => {
    if (!open) return;
    function onDocClick(e) {
      // A click on the trigger itself isn't an "outside" click -- let the
      // trigger's own onClick toggle `open`. Without this exclusion the menu
      // would close here first and then immediately reopen from the click.
      if (triggerRef.current?.contains(e.target)) return;
      if (popoverRef.current && !popoverRef.current.contains(e.target)) setOpen(false);
    }
    function onKey(e) { if (e.key === 'Escape') setOpen(false); }
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('touchstart', onDocClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('touchstart', onDocClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  useEffect(() => {
    if (!open) { setPos(p => (p.visible ? { ...p, visible: false } : p)); return; }
    const btn = triggerRef.current;
    const pop = popoverRef.current;
    if (!btn || !pop) return;
    const btnRect = btn.getBoundingClientRect();
    const popRect = pop.getBoundingClientRect();
    const { top, left } = clampPopoverPosition(btnRect, popRect, { width: window.innerWidth, height: window.innerHeight });
    setPos({ top, left, visible: true });
  }, [open]);

  return { open, setOpen, triggerRef, popoverRef, pos };
}
