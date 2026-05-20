import React, { useState, useEffect } from 'react';
import { getModels, createModel, deleteModel } from '../../db/models.js';
import t from '../shared/tokens.js';

function relativeTime(dateStr) {
  const diff = Date.now() - new Date(dateStr).getTime();
  const min = Math.floor(diff / 60000);
  if (min < 1) return 'just now';
  if (min < 60) return `${min}m ago`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.floor(h / 24);
  return `${d}d ago`;
}

function ModelCard({ model, onOpen, onDelete }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const mj = model.model_json || {};
  const stockCount = (mj.stocks || []).length;
  const flowCount = (mj.flows || []).length;

  return React.createElement('div', {
    style: {
      background: t.surface.panel, border: `1px solid ${t.surface.border}`,
      borderRadius: t.radius.lg, padding: t.space.lg, cursor: 'pointer',
      boxShadow: t.shadow.sm, position: 'relative', transition: 'box-shadow 0.15s',
    },
    onClick: () => onOpen(model.id),
    onMouseEnter: e => e.currentTarget.style.boxShadow = t.shadow.md,
    onMouseLeave: e => e.currentTarget.style.boxShadow = t.shadow.sm,
  },
    React.createElement('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' } },
      React.createElement('div', { style: { flex: 1, minWidth: 0 } },
        React.createElement('div', { style: { fontWeight: t.fontWeight.bold, fontSize: t.fontSize.lg, color: t.navy, marginBottom: t.space.xs, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' } }, model.name),
        model.description && React.createElement('p', { style: { margin: '0 0 8px', fontSize: t.fontSize.sm, color: '#555', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' } }, model.description),
      ),
      React.createElement('button', {
        style: { background: 'none', border: 'none', cursor: 'pointer', padding: '4px', color: '#999', fontSize: '18px', lineHeight: 1, flexShrink: 0 },
        onClick: e => { e.stopPropagation(); setMenuOpen(!menuOpen); },
        'aria-label': 'Model options',
      }, '⋯'),
    ),
    menuOpen && React.createElement('div', {
      style: { position: 'absolute', top: '40px', right: '12px', background: t.surface.panel, border: `1px solid ${t.surface.border}`, borderRadius: t.radius.md, boxShadow: t.shadow.md, zIndex: 100 },
      onClick: e => e.stopPropagation(),
    },
      React.createElement('button', {
        style: { display: 'block', width: '100%', padding: '8px 16px', background: 'none', border: 'none', cursor: 'pointer', color: t.danger, fontSize: t.fontSize.sm, textAlign: 'left' },
        onClick: () => { if (window.confirm(`Delete "${model.name}"?`)) { onDelete(model.id); } setMenuOpen(false); },
      }, 'Delete'),
    ),
    React.createElement('div', { style: { display: 'flex', gap: t.space.sm, alignItems: 'center', marginTop: t.space.sm } },
      React.createElement('span', { style: { fontSize: t.fontSize.xs, background: '#E8F0FE', color: '#1A5276', padding: '2px 8px', borderRadius: t.radius.full } }, `${stockCount} stocks`),
      React.createElement('span', { style: { fontSize: t.fontSize.xs, background: '#D5F5E3', color: '#1E8449', padding: '2px 8px', borderRadius: t.radius.full } }, `${flowCount} flows`),
      React.createElement('span', { style: { fontSize: t.fontSize.xs, color: '#999', marginLeft: 'auto' } }, relativeTime(model.updated_at)),
    ),
  );
}

export default function ModelLibrary({ userId, userEmail, onOpenModel, onSignOut }) {
  const [models, setModels] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [newName, setNewName] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [creating, setCreating] = useState(false);

  async function load() {
    setLoading(true);
    const { data } = await getModels(userId);
    setModels(data || []);
    setLoading(false);
  }

  useEffect(() => { load(); }, [userId]);

  async function handleCreate(e) {
    e.preventDefault();
    if (!newName.trim()) return;
    setCreating(true);
    const { data } = await createModel(userId, newName.trim(), newDesc.trim());
    setCreating(false);
    setShowCreate(false);
    setNewName(''); setNewDesc('');
    if (data) onOpenModel(data.id);
  }

  async function handleDelete(id) {
    await deleteModel(id);
    setModels(m => m.filter(x => x.id !== id));
  }

  return React.createElement('div', { style: { minHeight: '100vh', background: t.surface.background, fontFamily: t.fontFamily } },
    // Top nav
    React.createElement('header', { style: { background: t.surface.panel, borderBottom: `1px solid ${t.surface.border}`, padding: `${t.space.lg} ${t.space.xl}`, display: 'flex', alignItems: 'center', justifyContent: 'space-between' } },
      React.createElement('span', { style: { fontWeight: t.fontWeight.bold, fontSize: t.fontSize.xl, color: t.navy } }, 'SD Studio'),
      React.createElement('div', { style: { display: 'flex', alignItems: 'center', gap: t.space.lg } },
        React.createElement('span', { style: { fontSize: t.fontSize.sm, color: '#777' } }, userEmail),
        React.createElement('button', {
          onClick: onSignOut,
          style: { background: 'none', border: `1px solid ${t.surface.border}`, borderRadius: t.radius.md, padding: '6px 12px', cursor: 'pointer', fontSize: t.fontSize.sm },
        }, 'Sign out'),
      ),
    ),

    // Content
    React.createElement('main', { style: { maxWidth: '1100px', margin: '0 auto', padding: t.space.xl } },
      React.createElement('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: t.space.xl } },
        React.createElement('h2', { style: { margin: 0, fontSize: t.fontSize.xl, fontWeight: t.fontWeight.bold, color: t.navy } }, 'My Models'),
        React.createElement('button', {
          onClick: () => setShowCreate(true),
          style: { background: t.navy, color: t.white, border: 'none', borderRadius: t.radius.md, padding: '8px 16px', cursor: 'pointer', fontWeight: t.fontWeight.semibold, fontSize: t.fontSize.base },
        }, '+ New Model'),
      ),

      loading
        ? React.createElement('p', { style: { color: '#777' } }, 'Loading models…')
        : models.length === 0
          ? React.createElement('div', { style: { textAlign: 'center', padding: t.space['3xl'], color: '#777' } },
            React.createElement('p', null, 'No models yet. Create your first model to get started.'),
            React.createElement('button', {
              onClick: () => setShowCreate(true),
              style: { marginTop: t.space.lg, background: t.navy, color: t.white, border: 'none', borderRadius: t.radius.md, padding: '10px 20px', cursor: 'pointer', fontWeight: t.fontWeight.semibold },
            }, '+ Create Model'),
          )
          : React.createElement('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: t.space.lg } },
            ...models.map(m => React.createElement(ModelCard, { key: m.id, model: m, onOpen: onOpenModel, onDelete: handleDelete })),
          ),
    ),

    // Create modal
    showCreate && React.createElement('div', {
      role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'create-title',
      style: { position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.4)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 200 },
      onClick: e => { if (e.target === e.currentTarget) setShowCreate(false); },
    },
      React.createElement('div', { style: { background: t.surface.panel, borderRadius: t.radius.lg, padding: t.space.xxl, width: '400px', boxShadow: t.shadow.xl } },
        React.createElement('h3', { id: 'create-title', style: { margin: '0 0 16px', color: t.navy } }, 'New Model'),
        React.createElement('form', { onSubmit: handleCreate },
          React.createElement('label', { style: { display: 'block', marginBottom: t.space.md } },
            React.createElement('span', { style: { display: 'block', fontSize: t.fontSize.sm, fontWeight: t.fontWeight.medium, marginBottom: t.space.xs } }, 'Name'),
            React.createElement('input', {
              type: 'text', value: newName, onChange: e => setNewName(e.target.value),
              required: true, autoFocus: true,
              style: { width: '100%', boxSizing: 'border-box', padding: '8px 10px', border: `1px solid ${t.surface.border}`, borderRadius: t.radius.md, fontSize: t.fontSize.base },
            }),
          ),
          React.createElement('label', { style: { display: 'block', marginBottom: t.space.lg } },
            React.createElement('span', { style: { display: 'block', fontSize: t.fontSize.sm, fontWeight: t.fontWeight.medium, marginBottom: t.space.xs } }, 'Description (optional)'),
            React.createElement('textarea', {
              value: newDesc, onChange: e => setNewDesc(e.target.value), rows: 2,
              style: { width: '100%', boxSizing: 'border-box', padding: '8px 10px', border: `1px solid ${t.surface.border}`, borderRadius: t.radius.md, fontSize: t.fontSize.base, resize: 'vertical' },
            }),
          ),
          React.createElement('div', { style: { display: 'flex', justifyContent: 'flex-end', gap: t.space.sm } },
            React.createElement('button', {
              type: 'button', onClick: () => setShowCreate(false),
              style: { padding: '8px 16px', border: `1px solid ${t.surface.border}`, borderRadius: t.radius.md, background: 'none', cursor: 'pointer' },
            }, 'Cancel'),
            React.createElement('button', {
              type: 'submit', disabled: creating || !newName.trim(),
              style: { padding: '8px 16px', background: t.navy, color: t.white, border: 'none', borderRadius: t.radius.md, cursor: creating ? 'default' : 'pointer', fontWeight: t.fontWeight.semibold },
            }, creating ? 'Creating…' : 'Create'),
          ),
        ),
      ),
    ),
  );
}
