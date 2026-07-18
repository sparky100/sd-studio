import React, { useState, useEffect } from 'react';
import { getFeedback, updateFeedbackStatus } from '../../db/models.js';
import t from './tokens.js';
import { useTheme } from './ThemeContext.jsx';

const CATEGORY_LABEL = { bug: 'Bug', feature: 'Feature', question: 'Question', other: 'Other' };

function relativeTime(dateStr) {
  const diff = Date.now() - new Date(dateStr).getTime();
  const h = Math.floor(diff / 3600000);
  if (h < 1) return 'just now';
  if (h < 24) return `${h}h ago`;
  return new Date(dateStr).toLocaleDateString();
}

// Admin panel — scoped to feedback triage only, filtered to this app's rows
// (feedback.app_name = 'sd-studio') on a Supabase project shared with other
// apps. Everything read here is already gated server-side by
// is_platform_admin() RLS, so a non-admin hitting this component would just
// see an empty list, not an error. See
// docs/decisions/ADR-012-platform-roles-and-feedback.md for why this
// doesn't attempt to be a full user/tier management console.
export default function AdminPanel({ onClose }) {
  const { C: d } = useTheme();
  const [feedback, setFeedback] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('new');

  function reload() {
    setLoading(true);
    getFeedback().then(({ data }) => { setFeedback(data || []); setLoading(false); });
  }
  useEffect(reload, []);

  async function toggleStatus(item) {
    const next = item.status === 'new' ? 'reviewed' : 'new';
    await updateFeedbackStatus(item.id, next);
    setFeedback(fs => fs.map(f => f.id === item.id ? { ...f, status: next } : f));
  }

  const visible = filter === 'all' ? feedback : feedback.filter(f => f.status === filter);

  return React.createElement('div', {
    role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'admin-title',
    style: { position: 'fixed', inset: 0, background: d.overlay, display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: t.zIndex.modal, padding: t.space.md, boxSizing: 'border-box' },
    onClick: e => { if (e.target === e.currentTarget) onClose(); },
  },
    React.createElement('div', {
      style: { background: d.surface, borderRadius: t.radius.lg, width: 'min(680px, 100%)', maxHeight: '80vh', display: 'flex', flexDirection: 'column', boxShadow: t.shadow.xl, border: `1px solid ${d.border}` },
    },
      React.createElement('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: `${t.space.md} ${t.space.lg}`, borderBottom: `1px solid ${d.border}` } },
        React.createElement('h3', { id: 'admin-title', style: { margin: 0, color: d.text } }, 'Admin — Feedback'),
        React.createElement('button', {
          'aria-label': 'Close', onClick: onClose,
          style: { background: 'none', border: 'none', cursor: 'pointer', color: d.textMuted, fontSize: '16px', lineHeight: 1, padding: '4px' },
        }, '✕'),
      ),

      React.createElement('div', { style: { display: 'flex', gap: t.space.xs, padding: `${t.space.sm} ${t.space.lg}`, borderBottom: `1px solid ${d.border}` } },
        ...['new', 'reviewed', 'all'].map(f => React.createElement('button', {
          key: f, onClick: () => setFilter(f),
          style: {
            padding: '5px 12px', minHeight: '30px', border: `1px solid ${filter === f ? d.accent : d.border}`, borderRadius: t.radius.full,
            background: filter === f ? d.accent + '14' : 'none', color: filter === f ? d.accent : d.textMuted,
            cursor: 'pointer', fontSize: t.fontSize.xs, fontWeight: filter === f ? t.fontWeight.semibold : t.fontWeight.normal, textTransform: 'capitalize',
          },
        }, f)),
      ),

      React.createElement('div', { style: { flex: 1, overflowY: 'auto', padding: t.space.lg } },
        loading
          ? React.createElement('p', { style: { color: d.textMuted, fontSize: t.fontSize.sm } }, 'Loading…')
          : visible.length === 0
            ? React.createElement('p', { style: { color: d.textMuted, fontSize: t.fontSize.sm } }, 'No feedback in this filter.')
            : visible.map(item => React.createElement('div', {
              key: item.id,
              style: { padding: t.space.md, marginBottom: t.space.sm, border: `1px solid ${d.border}`, borderRadius: t.radius.md, background: d.surfaceAlt },
            },
              React.createElement('div', { style: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: t.space.sm, marginBottom: t.space.xs } },
                React.createElement('span', { style: { fontSize: t.fontSize.xs, fontWeight: t.fontWeight.semibold, color: d.accent, border: `1px solid ${d.accent}`, borderRadius: t.radius.full, padding: '1px 8px' } }, CATEGORY_LABEL[item.category] || item.category),
                React.createElement('span', { style: { fontSize: t.fontSize.xs, color: d.textMuted } }, relativeTime(item.created_at)),
                (item.reply_email || item.account_email) && React.createElement('span', { style: { fontSize: t.fontSize.xs, color: d.textMuted, marginLeft: 'auto' } }, item.reply_email || item.account_email),
              ),
              React.createElement('p', { style: { margin: `0 0 ${t.space.sm}`, fontSize: t.fontSize.sm, color: d.text, whiteSpace: 'pre-wrap' } }, item.message),
              React.createElement('button', {
                onClick: () => toggleStatus(item),
                style: { padding: '5px 10px', minHeight: '30px', border: `1px solid ${d.border}`, borderRadius: t.radius.md, background: 'none', cursor: 'pointer', fontSize: t.fontSize.xs, color: d.textMuted },
              }, item.status === 'new' ? 'Mark reviewed' : 'Mark new'),
            )),
      ),
    ),
  );
}
