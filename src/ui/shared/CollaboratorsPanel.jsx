import React, { useState, useEffect } from 'react';
import { getCollaborators, inviteCollaborator, updateCollaboratorRole, removeCollaborator } from '../../db/models.js';
import t from './tokens.js';
import { useTheme } from './ThemeContext.jsx';

// Collaborator invites (viewer/editor), no live co-editing. See
// docs/decisions/ADR-011-collaboration.md. Renders as a modal by default
// (pass onClose); pass inline:true to render as plain content instead — used
// by ModelDetail's "Access" tab.
export default function CollaboratorsPanel({ modelId, userId, onClose, inline = false }) {
  const { C: d } = useTheme();
  const [collaborators, setCollaborators] = useState([]);
  const [loading, setLoading] = useState(true);
  const [email, setEmail] = useState('');
  const [role, setRole] = useState('viewer');
  const [inviting, setInviting] = useState(false);
  const [error, setError] = useState(null);

  function reload() {
    setLoading(true);
    getCollaborators(modelId).then(({ data }) => { setCollaborators(data || []); setLoading(false); });
  }
  useEffect(reload, [modelId]);

  async function handleInvite(e) {
    e.preventDefault();
    if (!email.trim()) return;
    setInviting(true);
    setError(null);
    const { error: err } = await inviteCollaborator(modelId, userId, email.trim().toLowerCase(), role);
    setInviting(false);
    if (err) { setError(err.message || 'Failed to invite. They may already be a collaborator.'); return; }
    setEmail('');
    reload();
  }

  async function handleRoleChange(id, newRole) {
    await updateCollaboratorRole(id, newRole);
    setCollaborators(cs => cs.map(c => c.id === id ? { ...c, role: newRole } : c));
  }

  async function handleRemove(id) {
    await removeCollaborator(id);
    setCollaborators(cs => cs.filter(c => c.id !== id));
  }

  const inputStyle = { flex: 1, minWidth: '160px', boxSizing: 'border-box', padding: '9px 12px', background: d.inputBg, border: `1px solid ${d.inputBorder}`, borderRadius: t.radius.md, fontSize: t.fontSize.sm, color: d.text };

  const content = React.createElement(React.Fragment, null,
    !inline && React.createElement('h3', { id: 'share-title', style: { margin: '0 0 4px', color: d.text } }, 'Share model'),
    React.createElement('p', { style: { margin: inline ? '0 0 20px' : '0 0 20px', fontSize: inline ? t.fontSize.sm : t.fontSize.xs, color: d.textMuted } },
      'Viewers can see the model and its results. Editors can also run, save, and create scenarios/versions.'),

    // flexWrap so the email field drops to its own line rather than being
    // crushed alongside the role select and button on a narrow modal.
    React.createElement('form', { onSubmit: handleInvite, style: { display: 'flex', flexWrap: 'wrap', gap: t.space.sm, marginBottom: t.space.lg, maxWidth: inline ? '600px' : undefined } },
      React.createElement('input', {
        type: 'email', value: email, onChange: e => setEmail(e.target.value),
        placeholder: 'colleague@example.com', required: true, autoFocus: !inline, style: inputStyle,
      }),
      React.createElement('select', {
        value: role, onChange: e => setRole(e.target.value),
        style: { padding: '9px 10px', minHeight: '38px', background: d.inputBg, border: `1px solid ${d.inputBorder}`, borderRadius: t.radius.md, fontSize: t.fontSize.sm, color: d.text },
      },
        React.createElement('option', { value: 'viewer' }, 'Viewer'),
        React.createElement('option', { value: 'editor' }, 'Editor'),
      ),
      React.createElement('button', {
        type: 'submit', disabled: inviting || !email.trim(),
        style: { padding: '8px 16px', minHeight: '38px', background: d.accent, color: d.accentText, border: 'none', borderRadius: t.radius.md, cursor: 'pointer', fontWeight: t.fontWeight.bold, fontSize: t.fontSize.sm, whiteSpace: 'nowrap' },
      }, inviting ? 'Inviting…' : 'Invite'),
    ),

    error && React.createElement('p', { role: 'alert', style: { color: d.danger, fontSize: t.fontSize.xs, marginTop: '-12px', marginBottom: t.space.md } }, error),

    loading
      ? React.createElement('p', { style: { color: d.textMuted, fontSize: t.fontSize.sm } }, 'Loading…')
      : collaborators.length === 0
        ? React.createElement('p', { style: { color: d.textMuted, fontSize: t.fontSize.sm } }, 'Not shared with anyone yet.')
        : React.createElement('div', { style: { maxWidth: inline ? '600px' : undefined } },
          ...collaborators.map(c => React.createElement('div', {
            key: c.id, style: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: t.space.sm, padding: '8px 0', borderBottom: `1px solid ${d.border}` },
          },
            React.createElement('span', { style: { flex: 1, minWidth: '120px', fontSize: t.fontSize.sm, color: d.text, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, c.invited_email),
            React.createElement('select', {
              value: c.role, onChange: e => handleRoleChange(c.id, e.target.value),
              style: { padding: '6px 8px', minHeight: '32px', background: d.inputBg, border: `1px solid ${d.inputBorder}`, borderRadius: t.radius.sm, fontSize: t.fontSize.xs, color: d.text },
            },
              React.createElement('option', { value: 'viewer' }, 'Viewer'),
              React.createElement('option', { value: 'editor' }, 'Editor'),
            ),
            React.createElement('button', {
              onClick: () => handleRemove(c.id), 'aria-label': `Remove ${c.invited_email}`,
              style: { background: 'none', border: 'none', cursor: 'pointer', color: d.textMuted, fontSize: '15px', minWidth: '32px', minHeight: '32px' },
            }, '×'),
          )),
        ),

    !inline && React.createElement('div', { style: { display: 'flex', justifyContent: 'flex-end', marginTop: t.space.lg } },
      React.createElement('button', {
        onClick: onClose,
        style: { padding: '8px 16px', border: `1px solid ${d.border}`, borderRadius: t.radius.md, background: 'none', cursor: 'pointer', color: d.textMuted, fontSize: t.fontSize.sm },
      }, 'Close'),
    ),
  );

  if (inline) return React.createElement('div', { style: { padding: t.space.lg } }, content);

  return React.createElement('div', {
    role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'share-title',
    style: { position: 'fixed', inset: 0, background: d.overlay, display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 200, padding: t.space.md, boxSizing: 'border-box' },
    onClick: e => { if (e.target === e.currentTarget) onClose(); },
  },
    React.createElement('div', {
      style: { background: d.surface, borderRadius: t.radius.lg, padding: 'clamp(16px, 5vw, 32px)', width: '460px', maxWidth: '100%', boxSizing: 'border-box', boxShadow: t.shadow.xl, border: `1px solid ${d.border}` },
    }, content),
  );
}
