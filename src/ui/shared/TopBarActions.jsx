import React, { useState, useEffect } from 'react';
import t from './tokens.js';
import { useTheme } from './ThemeContext.jsx';
import { useMediaQuery } from './useMediaQuery.js';
import FeedbackModal from './FeedbackModal.jsx';
import AboutModal from './AboutModal.jsx';
import AdminPanel from './AdminPanel.jsx';
import SettingsPanel from './SettingsPanel.jsx';
import HeaderAccountMenu from './HeaderAccountMenu.jsx';
import { HelpAssistant } from './HelpAssistant.jsx';
import { IconFeedback, IconInfo, IconGear, IconHelp } from './Icon.jsx';
// Re-exported for tests/ui/TopBarActions.test.js — clampPopoverPosition now
// lives in its own module (see popoverPosition.js) so HeaderAccountMenu.jsx
// can share it without importing back from this file.
export { clampPopoverPosition } from './popoverPosition.js';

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

// Top-bar account cluster — avatar + name, then (desktop) separate
// Feedback/About/Help/Settings icon buttons plus an admin-gated Admin
// button and a standalone Sign Out button, matching DES Studio's
// AppNavBar.jsx pattern; or (mobile) the same Feedback/About/Help/Admin/Sign
// Out actions collapsed into HeaderAccountMenu's two-tier "•••" dropdown,
// with Settings staying outside it as its own persistent gear icon either
// way. See docs/decisions/ADR-012-platform-roles-and-feedback.md and
// docs/ (header-account-menu spec) for the shape of that dropdown.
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
  const [settingsOpen, setSettingsOpen] = useState(false);

  useEffect(() => {
    if (openHelpSignal) setHelpOpen(true);
  }, [openHelpSignal]);

  // Settings — a persistent gear icon, deliberately separate from the
  // HeaderAccountMenu dropdown below (per spec: theme switching is
  // app-state, not navigation, so it opens its own screen rather than
  // living inside the account menu). Same gear button, same handler, on
  // both mobile and desktop — no reason for the two to diverge here.
  const gearButton = React.createElement('button', {
    onClick: () => setSettingsOpen(true), title: 'Settings', 'aria-label': 'Settings',
    style: { width: '36px', height: '36px', display: 'flex', alignItems: 'center', justifyContent: 'center', border: `1px solid ${d.borderLight}`, borderRadius: t.radius.full, cursor: 'pointer', background: 'none', color: d.textMuted, padding: 0, flexShrink: 0 },
  }, React.createElement(IconGear, { size: 13 }));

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
        // Mobile: Feedback/About/Help/Admin/Sign Out collapse into the
        // HeaderAccountMenu's two-tier "•••" dropdown instead of five
        // separate 36px targets — that row of individually-circled buttons
        // plus Admin/Sign Out is what was overflowing the header on narrow
        // screens. Settings stays out of the dropdown (see gearButton above)
        // and rides along next to the trigger instead. Standardized icon
        // order across Loop/flow/Lens: Avatar → gear → "•••" trigger, so the
        // gear comes first here, immediately before the trigger.
        ? React.createElement(React.Fragment, null,
            gearButton,
            React.createElement(HeaderAccountMenu, {
              appName: 'Loop', isAdmin,
              onFeedback: () => setFeedbackOpen(true),
              onAbout: () => setAboutOpen(true),
              onHelp: () => setHelpOpen(true),
              onAdminPanel: () => setAdminOpen(true),
              onSignOut,
            }),
          )
        : React.createElement(React.Fragment, null,
            React.createElement('button', {
              onClick: () => setFeedbackOpen(true), title: 'Submit feedback', 'aria-label': 'Submit feedback',
              style: { width: '36px', height: '36px', display: 'flex', alignItems: 'center', justifyContent: 'center', border: `1px solid ${d.borderLight}`, borderRadius: t.radius.full, cursor: 'pointer', background: 'none', color: d.textMuted, padding: 0 },
            }, React.createElement(IconFeedback, { size: 13 })),

            React.createElement('button', {
              onClick: () => setAboutOpen(true), title: 'About Loop', 'aria-label': 'About Loop',
              style: { width: '36px', height: '36px', display: 'flex', alignItems: 'center', justifyContent: 'center', border: `1px solid ${d.borderLight}`, borderRadius: t.radius.full, cursor: 'pointer', background: 'none', color: d.textMuted, padding: 0 },
            }, React.createElement(IconInfo, { size: 13 })),

            React.createElement('button', {
              onClick: () => setHelpOpen(true), title: 'Help', 'aria-label': 'Help',
              style: { width: '36px', height: '36px', display: 'flex', alignItems: 'center', justifyContent: 'center', border: `1px solid ${d.borderLight}`, borderRadius: t.radius.full, cursor: 'pointer', background: 'none', color: d.textMuted, padding: 0 },
            }, React.createElement(IconHelp, { size: 13 })),
            gearButton,

            isAdmin && React.createElement('button', {
              onClick: () => setAdminOpen(true), title: 'Admin panel',
              style: {
                padding: '7px 14px', minHeight: '36px', background: adminOpen ? d.accent + '14' : 'none',
                color: adminOpen ? d.accent : d.textMuted, border: `1px solid ${adminOpen ? d.accent : d.border}`,
                borderRadius: t.radius.md, cursor: 'pointer', fontSize: t.fontSize.sm, fontWeight: t.fontWeight.semibold, whiteSpace: 'nowrap', flexShrink: 0,
              },
            }, 'Admin'),
          ),

      // Desktop only — on mobile, Sign Out now lives inside the
      // HeaderAccountMenu's Account tier instead of standing next to it.
      !isMobile && onSignOut && React.createElement('button', {
        onClick: onSignOut, title: 'Sign out',
        style: {
          padding: '7px 14px', minHeight: '36px', background: 'none', color: d.textMuted,
          border: `1px solid ${d.border}`, borderRadius: t.radius.md, cursor: 'pointer',
          fontSize: t.fontSize.sm, fontWeight: t.fontWeight.medium, whiteSpace: 'nowrap', flexShrink: 0,
        },
      }, 'Sign Out'),
    ),

    React.createElement(FeedbackModal, { isOpen: feedbackOpen, onClose: () => setFeedbackOpen(false), userId, userEmail }),
    React.createElement(AboutModal, { isOpen: aboutOpen, onClose: () => setAboutOpen(false) }),
    React.createElement(HelpAssistant, { isOpen: helpOpen, onClose: () => setHelpOpen(false), currentTab, currentView }),
    React.createElement(SettingsPanel, { isOpen: settingsOpen, onClose: () => setSettingsOpen(false) }),
    isAdmin && adminOpen && React.createElement(AdminPanel, { onClose: () => setAdminOpen(false), userId }),
  );
}
