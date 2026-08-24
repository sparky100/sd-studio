import React, { useState, useEffect, useRef } from 'react';
import { submitFeedback } from '../../db/models.js';
import t from './tokens.js';
import { useTheme } from './ThemeContext.jsx';
import { IconCheck } from './Icon.jsx';

const APP_VERSION = typeof import.meta !== 'undefined' && import.meta.env
  ? (import.meta.env.VITE_ENGINE_VERSION || '0.1.0')
  : '0.1.0';

const CATEGORIES = [
  { id: 'bug', label: 'Bug Report' },
  { id: 'feature', label: 'Feature Request' },
  { id: 'question', label: 'Question' },
  { id: 'other', label: 'Other' },
];

const MIN_CHARS = 10;
const MAX_CHARS = 2000;
const headingId = 'feedback-modal-heading';

// In-app feedback submission — mirrors DES Studio's FeedbackModal (adapted
// to this app's tokens and simplified: no focus trap, unlike
// HeaderAccountMenu.jsx's dropdown, since this is a full-screen modal
// overlay rather than an anchored popover — Escape-to-close and
// initial-focus below cover the common cases). See
// docs/decisions/ADR-012-platform-roles-and-feedback.md.
export default function FeedbackModal({ isOpen, onClose, userId, userEmail }) {
  const { C: d } = useTheme();
  const [category, setCategory] = useState('bug');
  const [message, setMessage] = useState('');
  const [replyEmail, setReplyEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [success, setSuccess] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const dialogRef = useRef(null);

  useEffect(() => {
    if (isOpen) {
      setCategory('bug'); setMessage(''); setReplyEmail('');
      setSubmitting(false); setSuccess(false); setErrorMsg('');
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    function onKey(e) { if (e.key === 'Escape') onClose(); }
    window.addEventListener('keydown', onKey);
    const raf = requestAnimationFrame(() => dialogRef.current?.querySelector('textarea, button')?.focus());
    return () => { window.removeEventListener('keydown', onKey); cancelAnimationFrame(raf); };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const trimmed = message.trim();
  const tooShort = trimmed.length > 0 && trimmed.length < MIN_CHARS;
  const canSubmit = trimmed.length >= MIN_CHARS && trimmed.length <= MAX_CHARS && !submitting;

  async function handleSubmit(e) {
    e.preventDefault();
    if (!canSubmit) return;
    setSubmitting(true);
    setErrorMsg('');
    const { error } = await submitFeedback({
      category, message: trimmed, userId, accountEmail: userEmail,
      replyEmail, appVersion: APP_VERSION, pageContext: window.location.pathname,
    });
    setSubmitting(false);
    if (error) { setErrorMsg('Could not submit feedback. Please try again.'); return; }
    setSuccess(true);
  }

  const inputStyle = { width: '100%', boxSizing: 'border-box', padding: '9px 12px', background: d.inputBg, border: `1px solid ${d.inputBorder}`, borderRadius: t.radius.md, fontSize: t.fontSize.sm, color: d.text };

  return React.createElement('div', {
    role: 'presentation',
    onClick: e => { if (e.target === e.currentTarget) onClose(); },
    style: { position: 'fixed', inset: 0, background: d.overlay, display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: t.zIndex.modal, padding: t.space.lg, boxSizing: 'border-box' },
  },
    React.createElement('div', {
      ref: dialogRef, role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': headingId,
      style: { background: d.surface, border: `1px solid ${d.border}`, borderRadius: t.radius.lg, width: 'min(440px, 100%)', boxShadow: t.shadow.xl, overflow: 'hidden' },
    },
      React.createElement('div', {
        style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: `${t.space.md} ${t.space.lg}`, borderBottom: `1px solid ${d.border}` },
      },
        React.createElement('div', { id: headingId, style: { fontSize: t.fontSize.lg, fontWeight: t.fontWeight.bold, color: d.text } }, 'Send feedback'),
        React.createElement('button', {
          'aria-label': 'Close feedback', onClick: onClose,
          style: { background: 'none', border: 'none', cursor: 'pointer', color: d.textMuted, fontSize: '16px', lineHeight: 1, padding: '4px', borderRadius: t.radius.sm },
        }, '✕'),
      ),

      success
        ? React.createElement('div', { style: { padding: t.space.lg, textAlign: 'center' } },
          React.createElement('p', { style: { color: d.success, fontSize: t.fontSize.base, fontWeight: t.fontWeight.semibold, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px' } }, React.createElement(IconCheck, { size: 16 }), 'Thanks — feedback sent.'),
          React.createElement('button', {
            onClick: onClose,
            style: { marginTop: t.space.sm, padding: '8px 16px', background: d.accent, color: d.accentText, border: 'none', borderRadius: t.radius.md, cursor: 'pointer', fontWeight: t.fontWeight.semibold, fontSize: t.fontSize.sm },
          }, 'Close'),
        )
        : React.createElement('form', { onSubmit: handleSubmit, style: { padding: t.space.lg, display: 'flex', flexDirection: 'column', gap: t.space.md } },
          React.createElement('div', null,
            React.createElement('label', { style: { display: 'block', fontSize: t.fontSize.sm, fontWeight: t.fontWeight.medium, marginBottom: t.space.xs, color: d.textMuted } }, 'Category'),
            React.createElement('select', { value: category, onChange: e => setCategory(e.target.value), style: inputStyle },
              ...CATEGORIES.map(c => React.createElement('option', { key: c.id, value: c.id }, c.label)),
            ),
          ),
          React.createElement('div', null,
            React.createElement('label', { style: { display: 'block', fontSize: t.fontSize.sm, fontWeight: t.fontWeight.medium, marginBottom: t.space.xs, color: d.textMuted } }, 'Message'),
            React.createElement('textarea', {
              value: message, onChange: e => setMessage(e.target.value), rows: 5, maxLength: MAX_CHARS,
              placeholder: 'What happened, or what would you like to see?',
              style: { ...inputStyle, resize: 'vertical', fontFamily: 'inherit' },
            }),
            React.createElement('div', { style: { display: 'flex', justifyContent: 'space-between', marginTop: '4px' } },
              tooShort
                ? React.createElement('span', { style: { fontSize: t.fontSize.xs, color: d.warning } }, `At least ${MIN_CHARS} characters`)
                : React.createElement('span', null),
              React.createElement('span', { style: { fontSize: t.fontSize.xs, color: d.textMuted } }, `${trimmed.length}/${MAX_CHARS}`),
            ),
          ),
          React.createElement('div', null,
            React.createElement('label', { style: { display: 'block', fontSize: t.fontSize.sm, fontWeight: t.fontWeight.medium, marginBottom: t.space.xs, color: d.textMuted } }, 'Reply email (optional)'),
            React.createElement('input', {
              type: 'email', value: replyEmail, onChange: e => setReplyEmail(e.target.value),
              placeholder: userEmail || 'you@example.com', style: inputStyle,
            }),
          ),
          errorMsg && React.createElement('p', { role: 'alert', style: { color: d.danger, fontSize: t.fontSize.xs, margin: 0 } }, errorMsg),
          React.createElement('div', { style: { display: 'flex', justifyContent: 'flex-end', gap: t.space.sm } },
            React.createElement('button', {
              type: 'button', onClick: onClose,
              style: { padding: '8px 16px', border: `1px solid ${d.border}`, borderRadius: t.radius.md, background: 'none', cursor: 'pointer', color: d.textMuted, fontSize: t.fontSize.sm },
            }, 'Cancel'),
            React.createElement('button', {
              type: 'submit', disabled: !canSubmit,
              style: { padding: '8px 16px', background: canSubmit ? d.accent : d.border, color: canSubmit ? d.accentText : d.textMuted, border: 'none', borderRadius: t.radius.md, cursor: canSubmit ? 'pointer' : 'default', fontWeight: t.fontWeight.bold, fontSize: t.fontSize.sm },
            }, submitting ? 'Sending…' : 'Send'),
          ),
        ),
    ),
  );
}
