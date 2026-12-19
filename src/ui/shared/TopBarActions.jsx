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
import { IconGear, IconHelp } from './Icon.jsx';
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

// Top-bar account cluster — the shared simmodlr header pattern, identical
// in Loop, flow, Lens, Compass and Atlas (docs/header-pattern.md):
//
//   [? Help] [avatar + name] [gear Settings] [••• More]
//
// The same at every width; below the mobile breakpoint only the name text
// is dropped (the avatar's title tooltip still carries it). Help is a
// visible button rather than a menu row, Settings keeps its own gear, and
// the "•••" menu holds Feedback, About, Admin panel (admins) and Sign Out.
// openHelpSignal: optional — any value that CHANGES (e.g. an incrementing
// counter) forces the Help Assistant open, for a caller that doesn't own
// this component's internal helpOpen state (e.g. WelcomeModal.jsx's "Get
// Help" card, one level up in ModelLibrary.jsx). Omit for the ordinary
// case; the Help button below still works exactly as before.
// userAvatar: optional { initials, color } from the shared profiles row, so
// the avatar matches the one the sibling apps draw for the same user.
export const HEADER_BUTTON_SIZE = '40px';
export const HEADER_ICON_SIZE = 18;

export default function TopBarActions({ userEmail, userName, userAvatar, userId, isAdmin, onSignOut, currentTab, currentView, openHelpSignal, model = null }) {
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

  function iconButton({ label, onClick, icon }) {
    return React.createElement('button', {
      onClick, title: label, 'aria-label': label,
      style: {
        width: HEADER_BUTTON_SIZE, height: HEADER_BUTTON_SIZE, minWidth: HEADER_BUTTON_SIZE, display: 'flex', alignItems: 'center', justifyContent: 'center',
        border: `1px solid ${d.borderLight}`, borderRadius: t.radius.full, cursor: 'pointer', background: 'none', color: d.textMuted, padding: 0, flexShrink: 0,
      },
    }, icon);
  }

  const avatarInitials = (userAvatar?.initials || '').trim() || initials(userName, userEmail);

  return React.createElement(React.Fragment, null,
    React.createElement('div', { style: { display: 'flex', alignItems: 'center', gap: t.space.sm } },
      iconButton({ label: 'Help', onClick: () => setHelpOpen(true), icon: React.createElement(IconHelp, { size: HEADER_ICON_SIZE }) }),

      React.createElement('div', { title: userName || userEmail || undefined, style: { display: 'flex', alignItems: 'center', gap: t.space.xs, flexShrink: 0 } },
        React.createElement('span', {
          'data-testid': 'header-avatar',
          style: {
            width: '28px', height: '28px', borderRadius: t.radius.full, display: 'flex', alignItems: 'center', justifyContent: 'center',
            // Profile colour when set (shared across apps), accent otherwise;
            // fixed white text since the colour is per-user, not themed.
            background: userAvatar?.color || d.accent, color: '#fff', fontSize: t.fontSize.xs, fontWeight: t.fontWeight.semibold, flexShrink: 0,
          },
        }, avatarInitials),
        !isMobile && React.createElement('span', { style: { fontSize: t.fontSize.sm, color: d.text, whiteSpace: 'nowrap' } }, displayName(userName, userEmail)),
      ),

      iconButton({ label: 'Settings', onClick: () => setSettingsOpen(true), icon: React.createElement(IconGear, { size: HEADER_ICON_SIZE }) }),

      React.createElement(HeaderAccountMenu, {
        appName: 'Loop', isAdmin,
        onFeedback: () => setFeedbackOpen(true),
        onAbout: () => setAboutOpen(true),
        onAdminPanel: () => setAdminOpen(true),
        onSignOut,
      }),
    ),

    React.createElement(FeedbackModal, { isOpen: feedbackOpen, onClose: () => setFeedbackOpen(false), userId, userEmail }),
    React.createElement(AboutModal, { isOpen: aboutOpen, onClose: () => setAboutOpen(false) }),
    React.createElement(HelpAssistant, { isOpen: helpOpen, onClose: () => setHelpOpen(false), currentTab, currentView, model }),
    React.createElement(SettingsPanel, { isOpen: settingsOpen, onClose: () => setSettingsOpen(false) }),
    isAdmin && adminOpen && React.createElement(AdminPanel, { onClose: () => setAdminOpen(false), userId }),
  );
}
