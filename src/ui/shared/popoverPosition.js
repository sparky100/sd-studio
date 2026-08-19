// ui/shared/popoverPosition.js — pure geometry helper for portal-rendered
// dropdowns/menus. Split out of TopBarActions.jsx into its own module so
// HeaderAccountMenu.jsx can share the exact same anchoring math without a
// circular import between the two component files (TopBarActions renders
// HeaderAccountMenu, so HeaderAccountMenu can't import back from it).
//
// Anchors the popover's right edge to the trigger's right edge and its top
// just below the trigger, then clamps both axes so it never renders
// off-screen. Kept unit-testable without jsdom's getBoundingClientRect
// (which returns an all-zero rect by default, useless for exercising real
// clamp behavior) — callers pass plain rect objects instead.
export function clampPopoverPosition(triggerRect, popoverRect, viewport) {
  const left = Math.max(8, Math.min(triggerRect.right - popoverRect.width, viewport.width - popoverRect.width - 8));
  const top = Math.max(8, Math.min(triggerRect.bottom + 8, viewport.height - popoverRect.height - 8));
  return { top, left };
}
