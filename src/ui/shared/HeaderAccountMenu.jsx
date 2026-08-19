// ui/shared/HeaderAccountMenu.jsx — shared header overflow-menu component.
// Implements the cross-app "HeaderAccountMenu" spec (Support tier / divider
// / Account tier, `max-width: 70vw`, top-right anchored, focus-trapped,
// navigation-only). See docs/decisions/ADR-012-platform-roles-and-feedback.md
// for the sibling handlers this wraps.
//
// Deviations from the spec's literal prop list, flagged per the spec's own
// "adjust if any app differs" note:
//  - No `userInitial` prop / no avatar rendering here. Loop's TopBarActions
//    already renders the avatar circle (plus a tooltip and, on desktop, the
//    full display name) independently of the overflow trigger, so this
//    component owns only the "•••" trigger + dropdown to avoid a second,
//    duplicate avatar. Composition (caller renders avatar, then this)
//    reproduces the spec's `[Avatar] [••• trigger]` pairing.
//  - No `settingsHref` prop. The spec itself says Settings is "NOT in this
//    menu" — TopBarActions renders the gear icon as a sibling element, so
//    HeaderAccountMenu never needs to know about it.
//  - Stack: this app uses React.createElement + inline style objects
//    throughout ui/shared (no Tailwind), matching TopBarActions.jsx,
//    AboutModal.jsx, etc. — adjusted from the spec's Tailwind class-name
//    examples to this app's existing token system (tokens.js) accordingly.
import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import t from './tokens.js';
import { useTheme } from './ThemeContext.jsx';
import { usePopover } from './usePopover.js';
import { FeedbackIcon, InfoIcon, HelpIcon } from './headerIcons.jsx';

// Cross-app geometry from the spec's "Styling tokens" table. Kept as fixed
// literals (rather than reusing tokens.js's own radius/shadow scale, whose
// values differ — e.g. t.radius.lg is 10px, not the spec's 12px) so Loop,
// Lens, and flow/DES Studio render an identical menu shape regardless of
// each app's local token scale, per this task's "match the styling tokens
// in the spec" instruction. Only the menu's background/text/divider *colors*
// stay theme-aware (via useTheme()'s `d`) — the spec's own token table
// annotates `--menu-bg` as "(light) / app's existing dark-mode surface
// color", i.e. color tokens are meant to route through each app's palette
// while the geometry tokens below stay fixed.
const MENU_RADIUS = '12px';
const MENU_SHADOW = '0 4px 16px rgba(0,0,0,0.12)';
const MENU_ITEM_HEIGHT = '44px';
const MENU_DIVIDER_COLOR = '#e5e7eb';
const MENU_ICON_SIZE = 18;
const TRIGGER_SIZE = '40px';

function SupportRow({ icon, label, onClick, d }) {
  return React.createElement('button', {
    role: 'menuitem',
    onClick,
    style: {
      display: 'flex', alignItems: 'center', gap: t.space.sm, width: '100%', minHeight: MENU_ITEM_HEIGHT,
      textAlign: 'left', padding: `0 ${t.space.lg}`, border: 'none', background: 'none', cursor: 'pointer',
      color: d.text, fontSize: t.fontSize.sm, boxSizing: 'border-box',
    },
    onMouseEnter: e => { e.currentTarget.style.background = d.surfaceHover; },
    onMouseLeave: e => { e.currentTarget.style.background = 'none'; },
  },
    React.createElement('span', { style: { display: 'flex', flexShrink: 0, color: d.textMuted } }, icon),
    label,
  );
}

function TierLabel({ children, d }) {
  return React.createElement('div', {
    style: {
      padding: `${t.space.sm} ${t.space.lg} ${t.space.xs}`, fontSize: t.fontSize.xs,
      fontWeight: t.fontWeight.semibold, color: d.textMuted, textTransform: 'uppercase', letterSpacing: '0.06em',
    },
  }, children);
}

// appName: for "About {appName}". isAdmin: conditionally render Admin panel.
// onFeedback/onAbout/onHelp/onAdminPanel/onSignOut: existing handlers,
// unchanged — this component only restructures how they're presented.
export default function HeaderAccountMenu({ appName, isAdmin, onFeedback, onAbout, onHelp, onAdminPanel, onSignOut }) {
  const { C: d } = useTheme();
  const { open, setOpen, triggerRef, popoverRef, pos } = usePopover();

  // Focus trap while open (spec: "tab cycles within menu items only") — move
  // focus into the menu on open, and keep Tab/Shift+Tab cycling within its
  // own items instead of escaping to the rest of the page.
  useEffect(() => {
    if (!open) return;
    const raf = requestAnimationFrame(() => popoverRef.current?.querySelector('button')?.focus());
    function onKeyDown(e) {
      if (e.key !== 'Tab' || !popoverRef.current) return;
      const items = Array.from(popoverRef.current.querySelectorAll('button'));
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault(); last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault(); first.focus();
      }
    }
    document.addEventListener('keydown', onKeyDown);
    return () => { cancelAnimationFrame(raf); document.removeEventListener('keydown', onKeyDown); };
  }, [open, popoverRef]);

  function close() { setOpen(false); }
  // Wrap each handler so a menu item both fires its action and closes the
  // menu, same as a native menu — mirrors the old flattened "⋯" menu's
  // per-item close-on-tap behaviour.
  function fire(handler) { return () => { handler?.(); close(); }; }

  return React.createElement(React.Fragment, null,
    React.createElement('button', {
      ref: triggerRef,
      onClick: () => setOpen(o => !o),
      title: 'More', 'aria-label': 'More', 'aria-haspopup': 'menu', 'aria-expanded': open,
      style: {
        width: TRIGGER_SIZE, height: TRIGGER_SIZE, minWidth: TRIGGER_SIZE, minHeight: TRIGGER_SIZE,
        display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
        border: `1px solid ${d.borderLight}`, borderRadius: t.radius.full, cursor: 'pointer', padding: 0,
        background: open ? d.surfaceHover : 'none', color: d.textMuted,
        fontSize: t.fontSize.base, fontWeight: t.fontWeight.bold, letterSpacing: '1px',
      },
    }, '•••'),

    open && createPortal(
      React.createElement('div', {
        ref: popoverRef, role: 'menu', 'aria-label': 'Account menu',
        style: {
          position: 'fixed', top: `${pos.top}px`, left: `${pos.left}px`,
          maxWidth: '70vw', minWidth: '240px', boxSizing: 'border-box',
          background: d.surfaceAlt, border: `1px solid ${d.border}`,
          borderRadius: MENU_RADIUS, boxShadow: MENU_SHADOW, zIndex: t.zIndex.modal,
          opacity: pos.visible ? 1 : 0, overflow: 'hidden', padding: `${t.space.xs} 0`,
        },
        onClick: e => e.stopPropagation(),
      },
        // ── Support tier ──────────────────────────────────────────────
        React.createElement(TierLabel, { d }, 'Support'),
        React.createElement(SupportRow, { icon: React.createElement(FeedbackIcon, { size: MENU_ICON_SIZE }), label: 'Feedback', onClick: fire(onFeedback), d }),
        React.createElement(SupportRow, { icon: React.createElement(InfoIcon, { size: MENU_ICON_SIZE }), label: `About ${appName}`, onClick: fire(onAbout), d }),
        React.createElement(SupportRow, { icon: React.createElement(HelpIcon, { size: MENU_ICON_SIZE }), label: 'Help', onClick: fire(onHelp), d }),

        // ── Divider ────────────────────────────────────────────────────
        React.createElement('div', { style: { borderTop: `1px solid ${MENU_DIVIDER_COLOR}`, margin: `${t.space.xs} 0` } }),

        // ── Account tier — distinct buttons, not plain rows ──────────
        React.createElement(TierLabel, { d }, 'Account'),
        React.createElement('div', { style: { display: 'flex', flexDirection: 'column', gap: t.space.sm, padding: `0 ${t.space.lg} ${t.space.sm}` } },
          isAdmin && React.createElement('button', {
            role: 'menuitem',
            onClick: fire(onAdminPanel),
            style: {
              textAlign: 'left', background: 'none', border: 'none', color: d.accent, fontWeight: t.fontWeight.semibold,
              fontSize: t.fontSize.sm, cursor: 'pointer', padding: 0, minHeight: MENU_ITEM_HEIGHT, display: 'flex', alignItems: 'center',
            },
          }, 'Admin panel'),
          // Deliberately not the same visual weight as Admin panel / the
          // Support rows above — an outline/muted button, not a filled
          // primary action, so it doesn't read as the "default" tap target.
          onSignOut && React.createElement('button', {
            role: 'menuitem',
            onClick: fire(onSignOut),
            style: {
              minHeight: MENU_ITEM_HEIGHT, padding: `0 ${t.space.md}`, background: 'none', color: d.textMuted,
              border: `1px solid ${d.border}`, borderRadius: t.radius.md, cursor: 'pointer',
              fontSize: t.fontSize.sm, fontWeight: t.fontWeight.medium,
            },
          }, 'Sign Out'),
        ),
      ),
      document.body,
    ),
  );
}
