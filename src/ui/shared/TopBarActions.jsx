import React, { useState, useRef, useEffect } from 'react';
import t from './tokens.js';
import { useTheme, THEME_OPTIONS } from './ThemeContext.jsx';
import FeedbackModal from './FeedbackModal.jsx';
import AboutModal from './AboutModal.jsx';
import AdminPanel from './AdminPanel.jsx';

function initials(email) {
  if (!email) return '?';
  return email.split('@')[0].slice(0, 2).toUpperCase();
}

// No display-name field exists anywhere in this app's data model (signup
// only collects email/password — see AuthPanel.jsx) — approximate one from
// the email's local part so the top bar isn't just an address. Real accounts
// created via a name-collecting flow would replace this.
function displayName(email) {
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

function MenuButton({ label, buttonContent, buttonStyle, children }) {
  const { C: d } = useTheme();
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    if (!open) return;
    function onDocClick(e) { if (ref.current && !ref.current.contains(e.target)) setOpen(false); }
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('touchstart', onDocClick);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('touchstart', onDocClick);
    };
  }, [open]);

  return React.createElement('div', { ref, style: { position: 'relative' } },
    React.createElement('button', {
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
    open && React.createElement('div', {
      style: {
        position: 'absolute', top: '44px', right: 0, minWidth: '180px', maxWidth: 'min(260px, 90vw)', background: d.surfaceAlt,
        border: `1px solid ${d.border}`, borderRadius: t.radius.md, boxShadow: t.shadow.lg, zIndex: 200,
        padding: t.space.sm,
      },
      onClick: e => e.stopPropagation(),
    }, children),
  );
}

// Top-bar account cluster — matches DES Studio's AppNavBar.jsx pattern:
// avatar + name, Feedback/About/Settings icon buttons, an admin-gated Admin
// button, then a standalone Sign Out button (not tucked into a dropdown).
// See docs/decisions/ADR-012-platform-roles-and-feedback.md.
export default function TopBarActions({ userEmail, userId, isAdmin, onSignOut }) {
  const { C: d } = useTheme();
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);
  const [adminOpen, setAdminOpen] = useState(false);

  return React.createElement(React.Fragment, null,
    React.createElement('div', { style: { display: 'flex', alignItems: 'center', gap: t.space.sm } },
      React.createElement('div', { title: userEmail || undefined, style: { display: 'flex', alignItems: 'center', gap: t.space.xs, flexShrink: 0 } },
        React.createElement('span', {
          style: {
            width: '28px', height: '28px', borderRadius: t.radius.full, display: 'flex', alignItems: 'center', justifyContent: 'center',
            background: d.accent, color: d.accentText, fontSize: t.fontSize.xs, fontWeight: t.fontWeight.semibold, flexShrink: 0,
          },
        }, initials(userEmail)),
        React.createElement('span', { style: { fontSize: t.fontSize.sm, color: d.text, whiteSpace: 'nowrap' } }, displayName(userEmail)),
      ),

      React.createElement('button', {
        onClick: () => setFeedbackOpen(true), title: 'Submit feedback', 'aria-label': 'Submit feedback',
        style: { width: '36px', height: '36px', display: 'flex', alignItems: 'center', justifyContent: 'center', border: `1px solid ${d.borderLight}`, borderRadius: t.radius.full, cursor: 'pointer', background: 'none', color: d.textMuted, padding: 0 },
      }, React.createElement(FeedbackIcon)),

      React.createElement('button', {
        onClick: () => setAboutOpen(true), title: 'About SD Studio', 'aria-label': 'About SD Studio',
        style: { width: '36px', height: '36px', display: 'flex', alignItems: 'center', justifyContent: 'center', border: `1px solid ${d.borderLight}`, borderRadius: t.radius.full, cursor: 'pointer', background: 'none', color: d.textMuted, padding: 0 },
      }, React.createElement(InfoIcon)),

      React.createElement(MenuButton, { label: 'Help', buttonContent: '?' },
        React.createElement('div', { style: { fontSize: t.fontSize.sm, color: d.textMuted, padding: '4px 6px' } }, 'Help & documentation — coming soon'),
      ),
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

      onSignOut && React.createElement('button', {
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
    isAdmin && adminOpen && React.createElement(AdminPanel, { onClose: () => setAdminOpen(false) }),
  );
}
