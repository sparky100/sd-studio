import React, { useState, useRef, useEffect } from 'react';
import t from './tokens.js';
import { useTheme, THEME_OPTIONS } from './ThemeContext.jsx';

function initials(email) {
  if (!email) return '?';
  return email.split('@')[0].slice(0, 2).toUpperCase();
}

// Inline SVG icon for settings (gear) — matches DES Studio's icon language.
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

// Stub top-bar cluster: Help, Settings, and account menu (email + sign out).
export default function TopBarActions({ userEmail, onSignOut }) {
  const { C: d } = useTheme();
  return React.createElement('div', { style: { display: 'flex', alignItems: 'center', gap: t.space.sm } },
    React.createElement(MenuButton, { label: 'Help', buttonContent: '?' },
      React.createElement('div', { style: { fontSize: t.fontSize.sm, color: d.textMuted, padding: '4px 6px' } }, 'Help & documentation — coming soon'),
    ),
    React.createElement(MenuButton, { label: 'Settings', buttonContent: React.createElement(GearIcon) },
      React.createElement(SettingsPanel),
    ),
    React.createElement(MenuButton, {
      label: userEmail || 'Account',
      buttonContent: initials(userEmail),
      buttonStyle: { background: d.accent, color: d.accentText, border: 'none' },
    },
      React.createElement('div', { style: { fontSize: t.fontSize.sm, color: d.text, padding: '4px 6px', wordBreak: 'break-all' } }, userEmail),
      onSignOut && React.createElement('button', {
        onClick: onSignOut,
        style: {
          display: 'block', width: '100%', textAlign: 'left', marginTop: t.space.xs, padding: '6px',
          background: 'none', border: 'none', borderTop: `1px solid ${d.border}`,
          color: d.danger, fontSize: t.fontSize.sm, cursor: 'pointer',
        },
      }, 'Sign out'),
    ),
  );
}
