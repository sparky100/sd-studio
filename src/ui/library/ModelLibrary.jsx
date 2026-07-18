import React, { useState, useEffect, useRef } from 'react';
import { getModels, getSharedModels, createModel, createModelFromJson, duplicateModel, updateModel, deleteModel } from '../../db/models.js';
import { xmileToModelJson } from '../../engine/xmile.js';
import t from '../shared/tokens.js';
import TopBarActions from '../shared/TopBarActions.jsx';

const d = t.dark;

function relativeTime(dateStr) {
  const diff = Date.now() - new Date(dateStr).getTime();
  const min = Math.floor(diff / 60000);
  if (min < 1) return 'just now';
  if (min < 60) return `${min}m ago`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${h}h ago`;
  return `${Math.floor(h / 24)}d ago`;
}

// Client-side filter — expected model counts per user don't justify a
// server-side search endpoint. Pure/exported for testability.
export function filterModels(models, search, activeTag) {
  const q = (search || '').trim().toLowerCase();
  return models.filter(m => {
    if (activeTag && !(m.tags || []).includes(activeTag)) return false;
    if (!q) return true;
    return m.name.toLowerCase().includes(q) || (m.description || '').toLowerCase().includes(q);
  });
}

export function allTags(models) {
  return [...new Set(models.flatMap(m => m.tags || []))].sort();
}

function ModelCard({ model, onOpen, onDelete, onDuplicate, onSaveTags, readOnly = false }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [editingTags, setEditingTags] = useState(false);
  const [tagsText, setTagsText] = useState((model.tags || []).join(', '));
  const mj = model.model_json || {};
  const stockCount = (mj.stocks || []).length;
  const flowCount  = (mj.flows  || []).length;

  function commitTags() {
    const tags = tagsText.split(',').map(s => s.trim()).filter(Boolean);
    setEditingTags(false);
    onSaveTags(model.id, tags);
  }

  return React.createElement('div', {
    onClick: () => onOpen(model.id),
    style: {
      background: d.surface, border: `1px solid ${d.border}`,
      borderRadius: t.radius.lg, padding: t.space.lg,
      cursor: 'pointer', position: 'relative',
      transition: 'border-color 0.15s, box-shadow 0.15s',
    },
    onMouseEnter: e => { e.currentTarget.style.borderColor = d.accent; e.currentTarget.style.boxShadow = `0 0 0 1px ${d.accent}22`; },
    onMouseLeave: e => { e.currentTarget.style.borderColor = d.border; e.currentTarget.style.boxShadow = 'none'; },
  },
    React.createElement('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' } },
      React.createElement('div', { style: { flex: 1, minWidth: 0 } },
        React.createElement('div', { style: { fontWeight: t.fontWeight.bold, fontSize: t.fontSize.lg, color: d.text, marginBottom: '4px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' } }, model.name),
        model.description && React.createElement('p', { style: { margin: '0 0 8px', fontSize: t.fontSize.sm, color: d.textMuted, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' } }, model.description),
      ),
      !readOnly && React.createElement('button', {
        style: { background: 'none', border: 'none', cursor: 'pointer', padding: '2px 6px', color: d.textMuted, fontSize: '18px', lineHeight: 1, flexShrink: 0 },
        onClick: e => { e.stopPropagation(); setMenuOpen(!menuOpen); },
        'aria-label': 'Model options',
      }, '⋯'),
    ),
    !readOnly && menuOpen && React.createElement('div', {
      style: { position: 'absolute', top: '36px', right: '12px', background: d.surfaceAlt, border: `1px solid ${d.border}`, borderRadius: t.radius.md, boxShadow: t.shadow.lg, zIndex: 100, minWidth: '140px' },
      onClick: e => e.stopPropagation(),
    },
      React.createElement('button', {
        style: { display: 'block', width: '100%', padding: '8px 20px', background: 'none', border: 'none', cursor: 'pointer', color: d.text, fontSize: t.fontSize.sm, textAlign: 'left' },
        onClick: () => { onDuplicate(model.id); setMenuOpen(false); },
      }, 'Duplicate'),
      React.createElement('button', {
        style: { display: 'block', width: '100%', padding: '8px 20px', background: 'none', border: 'none', cursor: 'pointer', color: d.text, fontSize: t.fontSize.sm, textAlign: 'left' },
        onClick: () => { setEditingTags(true); setMenuOpen(false); },
      }, 'Edit tags'),
      React.createElement('button', {
        style: { display: 'block', width: '100%', padding: '8px 20px', background: 'none', border: 'none', cursor: 'pointer', color: d.danger, fontSize: t.fontSize.sm, textAlign: 'left' },
        onClick: () => { if (window.confirm(`Delete "${model.name}"?`)) onDelete(model.id); setMenuOpen(false); },
      }, 'Delete'),
    ),
    editingTags && React.createElement('input', {
      autoFocus: true, type: 'text', value: tagsText,
      onClick: e => e.stopPropagation(),
      onChange: e => setTagsText(e.target.value),
      onBlur: commitTags,
      onKeyDown: e => e.key === 'Enter' && e.target.blur(),
      placeholder: 'tags, comma, separated',
      style: { width: '100%', boxSizing: 'border-box', marginTop: t.space.sm, padding: '4px 8px', background: d.inputBg, border: `1px solid ${d.accent}`, borderRadius: t.radius.sm, fontSize: t.fontSize.xs, color: d.text },
    }),
    !editingTags && (model.tags || []).length > 0 && React.createElement('div', { style: { display: 'flex', gap: '4px', flexWrap: 'wrap', marginTop: t.space.sm } },
      ...model.tags.map(tag => React.createElement('span', {
        key: tag, style: { fontSize: t.fontSize.xs, color: d.accent, background: d.accent + '18', padding: '1px 7px', borderRadius: t.radius.full },
      }, tag)),
    ),
    React.createElement('div', { style: { display: 'flex', gap: t.space.sm, alignItems: 'center', marginTop: t.space.sm } },
      React.createElement('span', { style: { fontSize: t.fontSize.xs, background: '#1A3550', color: t.sdStock.text, padding: '2px 8px', borderRadius: t.radius.full, border: `1px solid ${t.sdStock.border}44` } }, `${stockCount} stocks`),
      React.createElement('span', { style: { fontSize: t.fontSize.xs, background: '#152B25', color: t.sdFlow.text, padding: '2px 8px', borderRadius: t.radius.full, border: `1px solid ${t.sdFlow.border}44` } }, `${flowCount} flows`),
      React.createElement('span', { style: { fontSize: t.fontSize.xs, color: d.textMuted, marginLeft: 'auto' } }, relativeTime(model.updated_at)),
    ),
  );
}

export default function ModelLibrary({ userId, userEmail, onOpenModel, onSignOut }) {
  const [models, setModels]     = useState([]);
  const [sharedModels, setSharedModels] = useState([]);
  const [loading, setLoading]   = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [newName, setNewName]   = useState('');
  const [newDesc, setNewDesc]   = useState('');
  const [creating, setCreating] = useState(false);
  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState(null);
  const [search, setSearch] = useState('');
  const [activeTag, setActiveTag] = useState(null);
  const fileInputRef = useRef(null);

  async function load() {
    setLoading(true);
    const { data } = await getModels(userId);
    setModels(data || []);
    setLoading(false);
    getSharedModels(userId).then(({ data: shared }) => setSharedModels(shared || []));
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

  async function handleDuplicate(id) {
    const { data } = await duplicateModel(id, userId);
    if (data) load();
  }

  async function handleSaveTags(id, tags) {
    setModels(m => m.map(x => x.id === id ? { ...x, tags } : x)); // optimistic
    await updateModel(id, { tags });
  }

  async function handleImportFile(e) {
    const file = e.target.files?.[0];
    e.target.value = ''; // allow re-selecting the same file next time
    if (!file) return;
    setImporting(true);
    setImportError(null);
    try {
      const text = await file.text();
      const { model: modelJson, warnings } = xmileToModelJson(text);
      const { data, error } = await createModelFromJson(userId, modelJson.name, modelJson.description, modelJson);
      if (error) throw new Error(error.message || 'Failed to save imported model.');
      if (warnings.length > 0) {
        setImportError(`Imported with ${warnings.length} warning(s): ${warnings.join(' ')}`);
      }
      if (data) onOpenModel(data.id);
    } catch (err) {
      setImportError(err.message || 'Failed to import file.');
    } finally {
      setImporting(false);
    }
  }

  const inputStyle = { width: '100%', boxSizing: 'border-box', padding: '9px 12px', background: d.inputBg, border: `1px solid ${d.inputBorder}`, borderRadius: t.radius.md, fontSize: t.fontSize.base, color: d.text };

  return React.createElement('div', { style: { minHeight: '100vh', background: d.bg, fontFamily: t.fontFamily, color: d.text } },
    // Top nav
    React.createElement('header', {
      style: { background: d.surfaceAlt, borderBottom: `1px solid ${d.border}`, padding: `${t.space.md} ${t.space.xl}`, display: 'flex', alignItems: 'center', justifyContent: 'space-between' },
    },
      React.createElement('span', { style: { fontWeight: t.fontWeight.bold, fontSize: t.fontSize.xl, color: d.accent, letterSpacing: '-0.02em' } }, 'SD Studio'),
      React.createElement(TopBarActions, { userEmail, onSignOut }),
    ),

    // Content
    React.createElement('main', { style: { maxWidth: '1100px', margin: '0 auto', padding: t.space.xl } },
      React.createElement('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: t.space.md } },
        React.createElement('h2', { style: { margin: 0, fontSize: t.fontSize.xl, fontWeight: t.fontWeight.bold, color: d.text } }, 'My Models'),
        React.createElement('div', { style: { display: 'flex', gap: t.space.sm } },
          React.createElement('input', { ref: fileInputRef, type: 'file', accept: '.xml,.xmile,.stmx,text/xml', style: { display: 'none' }, onChange: handleImportFile }),
          React.createElement('button', {
            onClick: () => fileInputRef.current?.click(), disabled: importing,
            style: { background: 'none', color: d.text, border: `1px solid ${d.border}`, borderRadius: t.radius.md, padding: '9px 18px', cursor: 'pointer', fontWeight: t.fontWeight.medium, fontSize: t.fontSize.sm },
          }, importing ? 'Importing…' : 'Import XMILE'),
          React.createElement('button', {
            onClick: () => setShowCreate(true),
            style: { background: d.accent, color: d.accentText, border: 'none', borderRadius: t.radius.md, padding: '9px 18px', cursor: 'pointer', fontWeight: t.fontWeight.bold, fontSize: t.fontSize.sm },
          }, '+ New Model'),
        ),
      ),

      importError && React.createElement('div', {
        role: 'alert',
        style: { background: '#3A1F1F', border: `1px solid ${d.danger}`, borderRadius: t.radius.md, padding: t.space.md, marginBottom: t.space.lg, fontSize: t.fontSize.sm, color: '#F5B7B1', display: 'flex', justifyContent: 'space-between', gap: t.space.md },
      },
        React.createElement('span', null, importError),
        React.createElement('button', { onClick: () => setImportError(null), style: { background: 'none', border: 'none', color: '#F5B7B1', cursor: 'pointer', fontSize: t.fontSize.sm, flexShrink: 0 } }, '✕'),
      ),

      models.length > 0 && React.createElement('div', { style: { marginBottom: t.space.lg } },
        React.createElement('input', {
          type: 'text', value: search, onChange: e => setSearch(e.target.value),
          placeholder: 'Search models…',
          style: { ...inputStyle, marginBottom: allTags(models).length > 0 ? t.space.sm : 0 },
        }),
        allTags(models).length > 0 && React.createElement('div', { style: { display: 'flex', gap: '6px', flexWrap: 'wrap' } },
          ...allTags(models).map(tag => React.createElement('button', {
            key: tag, onClick: () => setActiveTag(a => a === tag ? null : tag),
            style: {
              padding: '3px 10px', borderRadius: t.radius.full, fontSize: t.fontSize.xs, cursor: 'pointer',
              background: activeTag === tag ? d.accent : 'none', color: activeTag === tag ? d.accentText : d.textMuted,
              border: `1px solid ${activeTag === tag ? d.accent : d.border}`,
            },
          }, tag)),
        ),
      ),

      loading
        ? React.createElement('p', { style: { color: d.textMuted } }, 'Loading models…')
        : models.length === 0
          ? React.createElement('div', { style: { textAlign: 'center', padding: t.space['3xl'], color: d.textMuted } },
            React.createElement('p', null, 'No models yet. Create your first model to get started.'),
            React.createElement('button', {
              onClick: () => setShowCreate(true),
              style: { marginTop: t.space.lg, background: d.accent, color: d.accentText, border: 'none', borderRadius: t.radius.md, padding: '10px 20px', cursor: 'pointer', fontWeight: t.fontWeight.bold },
            }, '+ Create Model'),
          )
          : (() => {
            const filtered = filterModels(models, search, activeTag);
            return filtered.length === 0
              ? React.createElement('p', { style: { color: d.textMuted, textAlign: 'center', padding: t.space.xxl } }, 'No models match your search.')
              : React.createElement('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: t.space.lg } },
                ...filtered.map(m => React.createElement(ModelCard, { key: m.id, model: m, onOpen: onOpenModel, onDelete: handleDelete, onDuplicate: handleDuplicate, onSaveTags: handleSaveTags })),
              );
          })(),

      sharedModels.length > 0 && React.createElement('div', { style: { marginTop: t.space.xxl } },
        React.createElement('h2', { style: { margin: '0 0 12px', fontSize: t.fontSize.xl, fontWeight: t.fontWeight.bold, color: d.text } }, 'Shared with me'),
        React.createElement('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: t.space.lg } },
          ...sharedModels.map(m => React.createElement(ModelCard, { key: m.id, model: m, onOpen: onOpenModel, readOnly: true })),
        ),
      ),
    ),

    // Create modal
    showCreate && React.createElement('div', {
      role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'create-title',
      style: { position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 200 },
      onClick: e => { if (e.target === e.currentTarget) setShowCreate(false); },
    },
      React.createElement('div', {
        style: { background: d.surface, borderRadius: t.radius.lg, padding: t.space.xxl, width: '420px', boxShadow: t.shadow.xl, border: `1px solid ${d.border}` },
      },
        React.createElement('h3', { id: 'create-title', style: { margin: '0 0 20px', color: d.text } }, 'New Model'),
        React.createElement('form', { onSubmit: handleCreate },
          React.createElement('div', { style: { marginBottom: t.space.md } },
            React.createElement('label', { style: { display: 'block', fontSize: t.fontSize.sm, fontWeight: t.fontWeight.medium, marginBottom: t.space.xs, color: d.textMuted } }, 'Name'),
            React.createElement('input', { type: 'text', value: newName, onChange: e => setNewName(e.target.value), required: true, autoFocus: true, style: inputStyle }),
          ),
          React.createElement('div', { style: { marginBottom: t.space.xl } },
            React.createElement('label', { style: { display: 'block', fontSize: t.fontSize.sm, fontWeight: t.fontWeight.medium, marginBottom: t.space.xs, color: d.textMuted } }, 'Description (optional)'),
            React.createElement('textarea', { value: newDesc, onChange: e => setNewDesc(e.target.value), rows: 2, style: { ...inputStyle, resize: 'vertical' } }),
          ),
          React.createElement('div', { style: { display: 'flex', justifyContent: 'flex-end', gap: t.space.sm } },
            React.createElement('button', {
              type: 'button', onClick: () => setShowCreate(false),
              style: { padding: '8px 16px', border: `1px solid ${d.border}`, borderRadius: t.radius.md, background: 'none', cursor: 'pointer', color: d.textMuted, fontSize: t.fontSize.sm },
            }, 'Cancel'),
            React.createElement('button', {
              type: 'submit', disabled: creating || !newName.trim(),
              style: { padding: '8px 18px', background: d.accent, color: d.accentText, border: 'none', borderRadius: t.radius.md, cursor: creating ? 'default' : 'pointer', fontWeight: t.fontWeight.bold, fontSize: t.fontSize.sm },
            }, creating ? 'Creating…' : 'Create'),
          ),
        ),
      ),
    ),
  );
}
