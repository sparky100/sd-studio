import React, { useState, useRef, useEffect } from 'react';
import t from './tokens.js';

const d = t.dark;

function initials(email) {
  if (!email) return '?';
  return email.split('@')[0].slice(0, 2).toUpperCase();
}

function MenuButton({ label, buttonContent, buttonStyle, children }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    if (!open) return;
    function onDocClick(e) { if (ref.current && !ref.current.contains(e.target)) setOpen(false); }
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [open]);

  return React.createElement('div', { ref, style: { position: 'relative' } },
    React.createElement('button', {
      onClick: () => setOpen(o => !o),
      title: label,
      'aria-label': label,
      style: {
        width: '28px', height: '28px', display: 'flex', alignItems: 'center', justifyContent: 'center',
        border: `1px solid ${d.borderLight}`, borderRadius: t.radius.full,
        fontSize: t.fontSize.xs, fontWeight: t.fontWeight.semibold, cursor: 'pointer', padding: 0,
        background: open ? d.surface : 'none', color: d.textMuted,
        ...buttonStyle,
      },
    }, buttonContent),
    open && React.createElement('div', {
      style: {
        position: 'absolute', top: '36px', right: 0, minWidth: '180px', background: d.surfaceAlt,
        border: `1px solid ${d.border}`, borderRadius: t.radius.md, boxShadow: t.shadow.lg, zIndex: 200,
        padding: t.space.sm,
      },
      onClick: e => e.stopPropagation(),
    }, children),
  );
}

// Stub top-bar cluster: Help, Settings, and account menu (email + sign out).
export default function TopBarActions({ userEmail, onSignOut }) {
  return React.createElement('div', { style: { display: 'flex', alignItems: 'center', gap: t.space.sm } },
    React.createElement(MenuButton, { label: 'Help', buttonContent: '?' },
      React.createElement('div', { style: { fontSize: t.fontSize.sm, color: d.textMuted, padding: '4px 6px' } }, 'Help & docs — coming soon'),
    ),
    React.createElement(MenuButton, { label: 'Settings', buttonContent: '⚙' },
      React.createElement('div', { style: { fontSize: t.fontSize.sm, color: d.textMuted, padding: '4px 6px' } }, 'Settings — coming soon'),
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
