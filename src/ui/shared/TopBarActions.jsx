import React, { useState, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import t from './tokens.js';
import { useTheme, THEME_OPTIONS } from './ThemeContext.jsx';
import { useMediaQuery } from './useMediaQuery.js';
import FeedbackModal from './FeedbackModal.jsx';
import AboutModal from './AboutModal.jsx';
import AdminPanel from './AdminPanel.jsx';
import { HelpAssistant } from './HelpAssistant.jsx';

// Avatar initial: first letter of the user's real name when one is available,
// falling back to the first two characters of the email's local part for
// accounts that never set a name (e.g. legacy signups).
export function initials(name, email) {
  const n = (name || '').trim();
  if (n) return n.charAt(0).toUpperCase();
  if (!email) return '?';
  return email.split('@')[0].slice(0, 2).toUpperCase();
}

// Display name comes from the shared `profiles` table (display_name /
// full_name, populated by the sibling DES Studio / Lens apps on the same
// Supabase project — see getProfile in src/db/models.js). Only fall back to
// the email's local part when no name has been set yet.
export function displayName(name, email) {
  const n = (name || '').trim();
  if (n) return n;
  if (!email) return 'Account';
  const local = email.split('@')[0];
  return local.charAt(0).toUpperCase() + local.slice(1);
}

// Inline SVG icons matching DES Studio's icon language (src/ui/AppNavBar.jsx).
function FeedbackIcon() {
  return React.createElement('svg', {
    width: 13, height: 13, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
    strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true',
  },
    React.createElement('path', { d: 'M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z' }),
  );
}

function InfoIcon() {
  return React.createElement('svg', {
    width: 13, height: 13, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
    strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true',
  },
    React.createElement('circle', { cx: 12, cy: 12, r: 10 }),
    React.createElement('line', { x1: 12, y1: 16, x2: 12, y2: 12 }),
    React.createElement('line', { x1: 12, y1: 8, x2: 12.01, y2: 8 }),
  );
}

function GearIcon() {
  return React.createElement('svg', {
    width: 13, height: 13, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
    strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true',
  },
    React.createElement('path', { d: 'M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z' }),
    React.createElement('circle', { cx: 12, cy: 12, r: 3 }),
  );
}

function SettingsPanel() {
  const { C: d, themeId, setTheme } = useTheme();
  return React.createElement('div', { style: { minWidth: '200px' } },
    React.createElement('div', { style: { fontSize: t.fontSize.xs, fontWeight: t.fontWeight.semibold, color: d.textMuted, textTransform: 'uppercase', letterSpacing: '0.06em', padding: '4px 6px 8px' } }, 'Theme'),
    ...THEME_OPTIONS.map(opt =>
      React.createElement('button', {
        key: opt.id,
        onClick: () => setTheme(opt.id),
        style: {
          display: 'flex', alignItems: 'center', gap: '8px', width: '100%', textAlign: 'left',
          padding: '6px', border: 'none', borderRadius: t.radius.sm, cursor: 'pointer',
          background: themeId === opt.id ? d.surfaceHover : 'none',
          color: themeId === opt.id ? d.accent : d.text,
          fontSize: t.fontSize.sm, fontWeight: themeId === opt.id ? t.fontWeight.semibold : t.fontWeight.normal,
        },
      },
        React.createElement('span', {
          style: {
            width: '8px', height: '8px', borderRadius: t.radius.full, flexShrink: 0,
            border: `1px solid ${d.borderLight}`, background: themeId === opt.id ? d.accent : 'none',
          },
        }),
        opt.label,
      ),
    ),
  );
}

// Pure positioning math, split out of MenuButton so it's unit-testable
// without jsdom's getBoundingClientRect (which returns an all-zero rect by
// default, useless for exercising real clamp behavior). Anchors the
// popover's right edge to the trigger's right edge and its top just below
// the trigger, then clamps both axes so it never renders off-screen.
export function clampPopoverPosition(triggerRect, popoverRect, viewport) {
  const left = Math.max(8, Math.min(triggerRect.right - popoverRect.width, viewport.width - popoverRect.width - 8));
  const top = Math.max(8, Math.min(triggerRect.bottom + 8, viewport.height - popoverRect.height - 8));
  return { top, left };
}

// Popover is portal-rendered into document.body rather than nested inside
// whatever header happens to contain the trigger button. ModelDetail.jsx's
// header sets overflowX:'auto' for mobile safety, which per spec forces
// overflow-y to 'auto' too -- turning the header into a clipping container
// that cut off a plain position:absolute popover on every screen except
// Model Library (whose header has no overflow set). Mirrors the portal +
// viewport-clamp technique already established in
// visual-designer/ContextMenu.jsx: mount off-screen/invisible first, measure
// via getBoundingClientRect once actually in the DOM, then reveal in the
// clamped position -- avoids a first-paint flash at the wrong spot.
// `children` may be a plain node (existing usages) or a function
// `(close) => node` so mobile's flattened "⋯" menu can close itself after a
// tap on one of its items, same as a native menu, instead of leaving the
// popover open behind whatever modal the tap just triggered.
function MenuButton({ label, buttonContent, buttonStyle, children }) {
  const { C: d } = useTheme();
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

  return React.createElement(React.Fragment, null,
    React.createElement('button', {
      ref: triggerRef,
      onClick: () => setOpen(o => !o),
      title: label,
      'aria-label': label,
      style: {
        width: '36px', height: '36px', display: 'flex', alignItems: 'center', justifyContent: 'center',
        border: `1px solid ${d.borderLight}`, borderRadius: t.radius.full,
        fontSize: t.fontSize.xs, fontWeight: t.fontWeight.semibold, cursor: 'pointer', padding: 0,
        background: open ? d.surface : 'none', color: d.textMuted,
        ...buttonStyle,
      },
    }, buttonContent),
    open && createPortal(
      React.createElement('div', {
        ref: popoverRef,
        style: {
          position: 'fixed', top: `${pos.top}px`, left: `${pos.left}px`, minWidth: '180px', maxWidth: 'min(260px, 90vw)',
          background: d.surfaceAlt, border: `1px solid ${d.border}`, borderRadius: t.radius.md, boxShadow: t.shadow.lg,
          zIndex: t.zIndex.modal, padding: t.space.sm, opacity: pos.visible ? 1 : 0,
        },
        onClick: e => e.stopPropagation(),
      }, typeof children === 'function' ? children(() => setOpen(false)) : children),
      document.body,
    ),
  );
}

// Top-bar account cluster — matches DES Studio's AppNavBar.jsx pattern:
// avatar + name, Feedback/About/Settings icon buttons, an admin-gated Admin
// button, then a standalone Sign Out button (not tucked into a dropdown).
// See docs/decisions/ADR-012-platform-roles-and-feedback.md.
// openHelpSignal: optional — any value that CHANGES (e.g. an incrementing
// counter) forces the Help Assistant open, for a caller that doesn't own
// this component's internal helpOpen state (e.g. WelcomeModal.jsx's "Get
// Help" card, one level up in ModelLibrary.jsx). Omit for the ordinary
// case; the "?" button/menu item below still work exactly as before.
export default function TopBarActions({ userEmail, userName, userId, isAdmin, onSignOut, currentTab, currentView, openHelpSignal }) {
  const { C: d } = useTheme();
  const isMobile = useMediaQuery(`(max-width: ${t.breakpoints.mobile}px)`);
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);
  const [adminOpen, setAdminOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);

  useEffect(() => {
    if (openHelpSignal) setHelpOpen(true);
  }, [openHelpSignal]);

  const menuItemStyle = {
    display: 'flex', alignItems: 'center', gap: '8px', width: '100%', textAlign: 'left',
    padding: '8px 6px', border: 'none', borderRadius: t.radius.sm, cursor: 'pointer',
    background: 'none', color: d.text, fontSize: t.fontSize.sm,
  };

  return React.createElement(React.Fragment, null,
    React.createElement('div', { style: { display: 'flex', alignItems: 'center', gap: t.space.sm } },
      React.createElement('div', { title: userName || userEmail || undefined, style: { display: 'flex', alignItems: 'center', gap: t.space.xs, flexShrink: 0 } },
        React.createElement('span', {
          style: {
            width: '28px', height: '28px', borderRadius: t.radius.full, display: 'flex', alignItems: 'center', justifyContent: 'center',
            background: d.accent, color: d.accentText, fontSize: t.fontSize.xs, fontWeight: t.fontWeight.semibold, flexShrink: 0,
          },
        }, initials(userName, userEmail)),
        // Name text is the first thing to go on mobile — the avatar's title
        // tooltip still carries the "who am I" signal without the width cost.
        !isMobile && React.createElement('span', { style: { fontSize: t.fontSize.sm, color: d.text, whiteSpace: 'nowrap' } }, displayName(userName, userEmail)),
      ),

      isMobile
        // Mobile: Feedback/About/Help/Settings-theme/Admin flatten into one
        // "⋯" menu instead of five separate 36px targets — that row of
        // individually-circled buttons plus Admin/Sign Out is what was
        // overflowing the header on narrow screens.
        ? React.createElement(MenuButton, { label: 'More', buttonContent: '⋯' }, close =>
            React.createElement(React.Fragment, null,
              React.createElement('button', {
                onClick: () => { setFeedbackOpen(true); close(); }, style: menuItemStyle,
              }, React.createElement(FeedbackIcon), 'Feedback'),
              React.createElement('button', {
                onClick: () => { setAboutOpen(true); close(); }, style: menuItemStyle,
              }, React.createElement(InfoIcon), 'About Loop'),
              React.createElement('button', {
                onClick: () => { setHelpOpen(true); close(); }, style: menuItemStyle,
              }, React.createElement('span', { style: { width: 13, textAlign: 'center', flexShrink: 0 } }, '?'), 'Help'),
              React.createElement('div', { style: { height: '1px', background: d.border, margin: '6px 0' } }),
              React.createElement(SettingsPanel),
              isAdmin && React.createElement('div', { style: { height: '1px', background: d.border, margin: '6px 0' } }),
              isAdmin && React.createElement('button', {
                onClick: () => { setAdminOpen(true); close(); },
                style: { ...menuItemStyle, color: d.accent, fontWeight: t.fontWeight.semibold },
              }, 'Admin panel'),
            ),
          )
        : React.createElement(React.Fragment, null,
            React.createElement('button', {
              onClick: () => setFeedbackOpen(true), title: 'Submit feedback', 'aria-label': 'Submit feedback',
              style: { width: '36px', height: '36px', display: 'flex', alignItems: 'center', justifyContent: 'center', border: `1px solid ${d.borderLight}`, borderRadius: t.radius.full, cursor: 'pointer', background: 'none', color: d.textMuted, padding: 0 },
            }, React.createElement(FeedbackIcon)),

            React.createElement('button', {
              onClick: () => setAboutOpen(true), title: 'About Loop', 'aria-label': 'About Loop',
              style: { width: '36px', height: '36px', display: 'flex', alignItems: 'center', justifyContent: 'center', border: `1px solid ${d.borderLight}`, borderRadius: t.radius.full, cursor: 'pointer', background: 'none', color: d.textMuted, padding: 0 },
            }, React.createElement(InfoIcon)),

            React.createElement('button', {
              onClick: () => setHelpOpen(true), title: 'Help', 'aria-label': 'Help',
              style: { width: '36px', height: '36px', display: 'flex', alignItems: 'center', justifyContent: 'center', border: `1px solid ${d.borderLight}`, borderRadius: t.radius.full, cursor: 'pointer', background: 'none', color: d.textMuted, padding: 0, fontSize: t.fontSize.xs, fontWeight: t.fontWeight.semibold },
            }, '?'),
            React.createElement(MenuButton, { label: 'Settings', buttonContent: React.createElement(GearIcon) },
              React.createElement(SettingsPanel),
            ),

            isAdmin && React.createElement('button', {
              onClick: () => setAdminOpen(true), title: 'Admin panel',
              style: {
                padding: '7px 14px', minHeight: '36px', background: adminOpen ? d.accent + '14' : 'none',
                color: adminOpen ? d.accent : d.textMuted, border: `1px solid ${adminOpen ? d.accent : d.border}`,
                borderRadius: t.radius.md, cursor: 'pointer', fontSize: t.fontSize.sm, fontWeight: t.fontWeight.semibold, whiteSpace: 'nowrap', flexShrink: 0,
              },
            }, 'Admin'),
          ),

      onSignOut && React.createElement('button', {
        onClick: onSignOut, title: 'Sign out',
        style: {
          padding: isMobile ? '7px 10px' : '7px 14px', minHeight: '36px', background: 'none', color: d.textMuted,
          border: `1px solid ${d.border}`, borderRadius: t.radius.md, cursor: 'pointer',
          fontSize: t.fontSize.sm, fontWeight: t.fontWeight.medium, whiteSpace: 'nowrap', flexShrink: 0,
        },
      }, 'Sign Out'),
    ),

    React.createElement(FeedbackModal, { isOpen: feedbackOpen, onClose: () => setFeedbackOpen(false), userId, userEmail }),
    React.createElement(AboutModal, { isOpen: aboutOpen, onClose: () => setAboutOpen(false) }),
    React.createElement(HelpAssistant, { isOpen: helpOpen, onClose: () => setHelpOpen(false), currentTab, currentView }),
    isAdmin && adminOpen && React.createElement(AdminPanel, { onClose: () => setAdminOpen(false), userId }),
  );
}
