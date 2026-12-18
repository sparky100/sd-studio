import React, { useEffect, useRef } from 'react';
import t from './tokens.js';
import { useTheme } from './ThemeContext.jsx';
import { ENGINE_VERSION as APP_VERSION } from '../../engine/engineVersion.js';

// __BUILD_SHA__/__BUILD_TIME__ are injected by vite.config.js's `define` at
// build time — guarded because that define doesn't reach the vitest config,
// so referencing the bare global would throw a ReferenceError under test.
const BUILD_SHA  = typeof __BUILD_SHA__  !== 'undefined' ? __BUILD_SHA__  : 'dev';
const BUILD_TIME = typeof __BUILD_TIME__ !== 'undefined' ? __BUILD_TIME__ : null;
const BUILD_TIME_LABEL = BUILD_TIME
  ? new Date(BUILD_TIME).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
  : 'unknown';

// Loop is open source under the MIT licence. GitHub redirects these URLs
// when the repo is renamed (planned: simmodlr-loop).
export const REPO_URL = 'https://github.com/sparky100/sd-studio';
export const LICENCE_URL = `${REPO_URL}/blob/main/LICENSE`;

const headingId = 'about-modal-heading';

function Row({ label, value, d }) {
  return React.createElement('div', { style: { display: 'flex', gap: t.space.sm, fontSize: t.fontSize.sm, flexWrap: 'wrap' } },
    React.createElement('span', { style: { color: d.textMuted, minWidth: '60px', flexShrink: 0 } }, label),
    React.createElement('span', { style: { color: d.text, wordBreak: 'break-word', flex: 1 } }, value),
  );
}

// Static About panel — matches DES Studio's AboutModal. See
// docs/decisions/ADR-012-platform-roles-and-feedback.md.
export default function AboutModal({ isOpen, onClose }) {
  const { C: d } = useTheme();
  const dialogRef = useRef(null);

  useEffect(() => {
    if (!isOpen) return;
    function onKey(e) { if (e.key === 'Escape') onClose(); }
    window.addEventListener('keydown', onKey);
    const raf = requestAnimationFrame(() => dialogRef.current?.querySelector('button')?.focus());
    return () => { window.removeEventListener('keydown', onKey); cancelAnimationFrame(raf); };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return React.createElement('div', {
    role: 'presentation',
    onClick: e => { if (e.target === e.currentTarget) onClose(); },
    style: { position: 'fixed', inset: 0, background: d.overlay, display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: t.zIndex.modal, padding: t.space.lg, boxSizing: 'border-box' },
  },
    React.createElement('div', {
      ref: dialogRef, role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': headingId,
      style: { background: d.surface, border: `1px solid ${d.border}`, borderRadius: t.radius.lg, width: 'min(420px, 100%)', boxShadow: t.shadow.xl, overflow: 'hidden' },
    },
      React.createElement('div', {
        style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: `${t.space.md} ${t.space.lg}`, borderBottom: `1px solid ${d.border}` },
      },
        React.createElement('div', { id: headingId, style: { fontSize: t.fontSize.lg, fontWeight: t.fontWeight.bold, color: d.text } }, 'About Loop'),
        React.createElement('button', {
          'aria-label': 'Close about', onClick: onClose,
          style: { background: 'none', border: 'none', cursor: 'pointer', color: d.textMuted, fontSize: '16px', lineHeight: 1, padding: '4px', borderRadius: t.radius.sm },
        }, '✕'),
      ),
      React.createElement('div', { style: { padding: t.space.lg, display: 'flex', flexDirection: 'column', gap: t.space.md } },
        React.createElement('div', null,
          React.createElement('div', { style: { fontSize: t.fontSize.xxl, fontWeight: t.fontWeight.bold, color: d.accent, letterSpacing: '-0.02em', marginBottom: '4px' } }, 'Loop'),
          React.createElement('div', { style: { fontSize: t.fontSize.xs, color: d.textMuted } }, 'Browser-native System Dynamics modelling'),
        ),
        React.createElement('div', { style: { display: 'flex', flexDirection: 'column', gap: t.space.sm } },
          Row({ label: 'Version', value: `v${APP_VERSION}`, d }),
          Row({ label: 'Build', value: `${BUILD_SHA} · ${BUILD_TIME_LABEL}`, d }),
          Row({ label: 'Method', value: 'Continuous-time simulation of amounts and flows (the Forrester/Sterman "system dynamics" method)', d }),
          Row({ label: 'Licence', value: React.createElement('a', { href: LICENCE_URL, target: '_blank', rel: 'noopener noreferrer', style: { color: d.accent, textDecoration: 'none' } }, 'MIT, open source'), d }),
          Row({ label: 'Source', value: React.createElement('a', { href: REPO_URL, target: '_blank', rel: 'noopener noreferrer', style: { color: d.accent, textDecoration: 'none' } }, 'github.com/sparky100/sd-studio'), d }),
          Row({ label: 'Contact', value: React.createElement('a', { href: 'mailto:support@simmodlr.app', style: { color: d.accent, textDecoration: 'none' } }, 'support@simmodlr.app'), d }),
        ),
        React.createElement('hr', { style: { border: 'none', borderTop: `1px solid ${d.border}`, margin: `${t.space.xs} 0`, width: '100%' } }),
        React.createElement('div', { style: { fontSize: t.fontSize.xs, color: d.textMuted, lineHeight: 1.6 } },
          'Feedback and bug reports are welcome — use the Feedback button in the toolbar.'),
      ),
    ),
  );
}
