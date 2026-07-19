import React, { useState, useEffect, useRef } from 'react';
import { getModels, getSharedModels, createModel, createModelFromJson, deleteModel, duplicateModel, updateModel } from '../../db/models.js';
import { referenceModels } from '../../data/referenceModels.js';
import { validateModel } from '../../engine/validator.js';
import { xmileToModelJson } from '../../engine/xmile.js';
import { backfillCausalLinks } from '../shared/equationCausalLinks.js';
import t from '../shared/tokens.js';
import TopBarActions from '../shared/TopBarActions.jsx';
import ValidationPanel from '../shared/ValidationPanel.jsx';
import { useTheme } from '../shared/ThemeContext.jsx';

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
  const { C: d } = useTheme();
  const [menuOpen, setMenuOpen] = useState(false);
  const [editingTags, setEditingTags] = useState(false);
  const [tagsText, setTagsText] = useState((model.tags || []).join(', '));
  const menuRef = useRef(null);
  const mj = model.model_json || {};
  const stockCount = (mj.stocks || []).length;
  const flowCount  = (mj.flows  || []).length;
  const { errors, warnings } = validateModel(mj);

  // The "⋯" menu previously had no outside-tap dismissal — a tap anywhere
  // that wasn't another card (which navigates away) left it stuck open.
  useEffect(() => {
    if (!menuOpen) return;
    function onDocClick(e) { if (menuRef.current && !menuRef.current.contains(e.target)) setMenuOpen(false); }
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('touchstart', onDocClick);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('touchstart', onDocClick);
    };
  }, [menuOpen]);

  function commitTags() {
    const tags = tagsText.split(',').map(s => s.trim()).filter(Boolean);
    setEditingTags(false);
    onSaveTags(model.id, tags);
  }

  return React.createElement('div', {
    onClick: () => onOpen(model.id),
    style: {
      background: d.surface, border: `1px solid ${d.border}`,
      borderLeft: `3px solid ${model.is_public ? d.success : d.accent}`,
      borderRadius: t.radius.lg, padding: t.space.lg,
      cursor: 'pointer', position: 'relative',
      transition: 'border-color 0.15s, box-shadow 0.15s',
    },
    onMouseEnter: e => { e.currentTarget.style.borderColor = d.accent; e.currentTarget.style.boxShadow = t.alpha ? `0 0 0 1px ${t.alpha(d.accent, 0.13)}` : 'none'; },
    onMouseLeave: e => { e.currentTarget.style.borderColor = d.border; e.currentTarget.style.boxShadow = 'none'; },
  },
    React.createElement('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' } },
      React.createElement('div', { style: { flex: 1, minWidth: 0 } },
        React.createElement('div', { style: { display: 'flex', alignItems: 'center', gap: t.space.xs, marginBottom: '4px' } },
          React.createElement('div', { style: { fontWeight: t.fontWeight.bold, fontSize: t.fontSize.lg, color: d.text, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' } }, model.name),
          model.is_public && React.createElement('span', {
            style: { fontSize: t.fontSize.xs, color: d.success, border: `1px solid ${d.success}`, borderRadius: t.radius.full, padding: '0 6px', flexShrink: 0 },
          }, 'Public'),
        ),
        model.description && React.createElement('p', { style: { margin: '0 0 8px', fontSize: t.fontSize.sm, color: d.textMuted, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' } }, model.description),
      ),
      !readOnly && React.createElement('button', {
        style: { background: 'none', border: 'none', cursor: 'pointer', minWidth: '32px', minHeight: '32px', color: d.textMuted, fontSize: '18px', lineHeight: 1, flexShrink: 0 },
        onClick: e => { e.stopPropagation(); setMenuOpen(!menuOpen); },
        'aria-label': 'Model options',
      }, '⋯'),
    ),
    !readOnly && menuOpen && React.createElement('div', {
      ref: menuRef,
      style: { position: 'absolute', top: '36px', right: '12px', background: d.surfaceAlt, border: `1px solid ${d.border}`, borderRadius: t.radius.md, boxShadow: t.shadow.lg, zIndex: 100, minWidth: '140px' },
      onClick: e => e.stopPropagation(),
    },
      React.createElement('button', {
        style: { display: 'block', width: '100%', padding: '10px 20px', minHeight: '40px', boxSizing: 'border-box', background: 'none', border: 'none', cursor: 'pointer', color: d.text, fontSize: t.fontSize.sm, textAlign: 'left', whiteSpace: 'nowrap' },
        onClick: () => { onDuplicate(model); setMenuOpen(false); },
      }, 'Duplicate'),
      React.createElement('button', {
        style: { display: 'block', width: '100%', padding: '10px 20px', minHeight: '40px', boxSizing: 'border-box', background: 'none', border: 'none', cursor: 'pointer', color: d.text, fontSize: t.fontSize.sm, textAlign: 'left' },
        onClick: () => { setEditingTags(true); setMenuOpen(false); },
      }, 'Edit tags'),
      React.createElement('button', {
        style: { display: 'block', width: '100%', padding: '10px 20px', minHeight: '40px', boxSizing: 'border-box', background: 'none', border: 'none', cursor: 'pointer', color: d.danger, fontSize: t.fontSize.sm, textAlign: 'left' },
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
        key: tag, style: { fontSize: t.fontSize.xs, color: d.accent, background: t.alpha ? t.alpha(d.accent, 0.1) : 'none', padding: '1px 7px', borderRadius: t.radius.full },
      }, tag)),
    ),
    React.createElement('div', { style: { display: 'flex', gap: t.space.sm, alignItems: 'center', marginTop: t.space.sm, flexWrap: 'wrap' } },
      React.createElement(ValidationPanel, { errors, warnings, compact: true }),
      React.createElement('span', { style: { fontSize: t.fontSize.xs, background: t.alpha(d.sdStock.border, 0.15), color: d.sdStock.text, padding: '2px 8px', borderRadius: t.radius.full, border: `1px solid ${t.alpha(d.sdStock.border, 0.3)}` } }, `${stockCount} stocks`),
      React.createElement('span', { style: { fontSize: t.fontSize.xs, background: t.alpha(d.sdFlow.border, 0.15), color: d.sdFlow.text, padding: '2px 8px', borderRadius: t.radius.full, border: `1px solid ${t.alpha(d.sdFlow.border, 0.3)}` } }, `${flowCount} flows`),
      React.createElement('span', { style: { fontSize: t.fontSize.xs, color: d.textMuted, marginLeft: 'auto' } }, relativeTime(model.updated_at)),
    ),
  );
}

function TemplateCard({ template, onUse }) {
  const { C: d } = useTheme();
  return React.createElement('div', {
    style: {
      background: d.surface, border: `1px solid ${d.border}`,
      borderRadius: t.radius.lg, padding: t.space.lg,
    },
  },
    React.createElement('div', { style: { fontWeight: t.fontWeight.bold, fontSize: t.fontSize.lg, color: d.text, marginBottom: '4px' } }, template.name),
    React.createElement('p', { style: { margin: '0 0 12px', fontSize: t.fontSize.sm, color: d.textMuted, display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', overflow: 'hidden' } }, template.description),
    React.createElement('div', { style: { display: 'flex', gap: t.space.sm, alignItems: 'center', marginBottom: t.space.md } },
      React.createElement('span', { style: { fontSize: t.fontSize.xs, background: t.alpha(d.sdStock.border, 0.15), color: d.sdStock.text, padding: '2px 8px', borderRadius: t.radius.full, border: `1px solid ${t.alpha(d.sdStock.border, 0.3)}` } }, `${template.stocks.length} stocks`),
      React.createElement('span', { style: { fontSize: t.fontSize.xs, background: t.alpha(d.sdFlow.border, 0.15), color: d.sdFlow.text, padding: '2px 8px', borderRadius: t.radius.full, border: `1px solid ${t.alpha(d.sdFlow.border, 0.3)}` } }, `${template.flows.length} flows`),
    ),
    React.createElement('button', {
      onClick: () => onUse(template),
      style: { width: '100%', padding: '8px 0', background: 'none', border: `1px solid ${d.accent}`, borderRadius: t.radius.md, color: d.accent, cursor: 'pointer', fontWeight: t.fontWeight.semibold, fontSize: t.fontSize.sm },
    }, 'Use this template'),
  );
}

// START WITH options for a brand-new (non-template) model.
const START_WITH_OPTIONS = [
  { id: 'ai',     label: 'Model assistant', sub: 'Describe your model in plain language and let AI draft it.', recommended: true, icon: '✨' },
  { id: 'visual', label: 'Draw',            sub: 'Start on a blank canvas and place stocks and flows yourself.', icon: '✏️' },
];

export default function ModelLibrary({ userId, userEmail, isAdmin, onOpenModel, onSignOut }) {
  const { C: d } = useTheme();
  const [models, setModels]     = useState([]);
  const [sharedModels, setSharedModels] = useState([]);
  const [loading, setLoading]   = useState(true);
  const [activeTab, setActiveTab] = useState('mymodels');
  const [search, setSearch] = useState('');
  const [activeTag, setActiveTag] = useState(null);

  const [showCreate, setShowCreate] = useState(false);
  const [newName, setNewName]   = useState('');
  const [newDesc, setNewDesc]   = useState('');
  const [creating, setCreating] = useState(false);
  const [startWith, setStartWith] = useState('ai');
  const [createMode, setCreateMode] = useState('start'); // 'start' | 'import' | 'paste'
  const [pendingModelJson, setPendingModelJson] = useState(null); // set when started from a template or import/paste
  const [pasteText, setPasteText] = useState('');
  const [importError, setImportError] = useState('');
  const [importingXmile, setImportingXmile] = useState(false);
  const xmileInputRef = useRef(null);

  async function load() {
    setLoading(true);
    const { data } = await getModels(userId);
    setModels(data || []);
    setLoading(false);
    getSharedModels(userId).then(({ data: shared }) => setSharedModels(shared || []));
  }

  useEffect(() => { load(); }, [userId]);

  function openBlankModal() {
    setPendingModelJson(null);
    setCreateMode('start');
    setStartWith('ai');
    setImportError('');
    setPasteText('');
    setNewName(''); setNewDesc('');
    setShowCreate(true);
  }

  function openTemplateModal(template) {
    const { id: _id, name, description, ...modelJson } = template;
    setPendingModelJson(modelJson);
    setCreateMode('start');
    setNewName(name); setNewDesc(description || '');
    setImportError('');
    setShowCreate(true);
  }

  function handleFileImport(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(reader.result);
        const { errors } = validateModel(parsed);
        if (errors.length > 0) { setImportError(`This file has ${errors.length} validation error(s) — fix it and try again.`); return; }
        setPendingModelJson(parsed);
        setImportError('');
        setNewName(parsed.name || file.name.replace(/\.json$/i, ''));
        setNewDesc(parsed.description || '');
      } catch (err) {
        setImportError('Could not parse this file as JSON.');
      }
    };
    reader.readAsText(file);
  }

  function handlePasteValidate() {
    try {
      const parsed = JSON.parse(pasteText);
      const { errors } = validateModel(parsed);
      if (errors.length > 0) { setImportError(`This model has ${errors.length} validation error(s) — fix it and try again.`); return; }
      setPendingModelJson(parsed);
      setImportError('');
      setNewName(parsed.name || '');
      setNewDesc(parsed.description || '');
    } catch (err) {
      setImportError('Could not parse this as valid JSON.');
    }
  }

  async function handleCreate(e) {
    e.preventDefault();
    if (!newName.trim()) return;
    setCreating(true);
    const authoringMode = pendingModelJson ? 'visual' : startWith;
    // A template/file-import/paste-import arrives with every equation
    // already written but no causal links, since nothing ever fired the
    // per-field onChange that normally generates them — backfill once here
    // rather than leaving the Loops/Causal-links panel silently empty.
    const modelJsonToCreate = pendingModelJson
      ? { ...pendingModelJson, causalLinks: backfillCausalLinks(pendingModelJson) }
      : undefined;
    const { data } = await createModel(userId, newName.trim(), newDesc.trim(), modelJsonToCreate);
    setCreating(false);
    setShowCreate(false);
    setPendingModelJson(null);
    setNewName(''); setNewDesc('');
    if (data) onOpenModel(data.id, authoringMode);
  }

  async function handleDelete(id) {
    await deleteModel(id);
    setModels(m => m.filter(x => x.id !== id));
  }

  async function handleDuplicate(model) {
    const { data } = await duplicateModel(model.id, userId);
    if (data) {
      // Defensive backfill for models duplicated from an older, pre-backfill
      // save — a no-op (and no extra round trip) for anything already
      // carrying complete causal links.
      const links = backfillCausalLinks(data.model_json);
      if (links.length !== (data.model_json.causalLinks || []).length) {
        const updatedJson = { ...data.model_json, causalLinks: links };
        await updateModel(data.id, { model_json: updatedJson });
        data.model_json = updatedJson;
      }
      setModels(m => [data, ...m]);
    }
  }

  async function handleSaveTags(id, tags) {
    setModels(m => m.map(x => x.id === id ? { ...x, tags } : x)); // optimistic
    await updateModel(id, { tags });
  }

  // XMILE import (interchange with other SD tools) — distinct from the
  // native-JSON file-import in the "New Model" modal above.
  async function handleXmileImport(e) {
    const file = e.target.files?.[0];
    e.target.value = ''; // allow re-selecting the same file next time
    if (!file) return;
    setImportingXmile(true);
    setImportError('');
    try {
      const text = await file.text();
      const { model: modelJson, warnings } = xmileToModelJson(text);
      // xmileToModelJson always returns causalLinks: [] -- XMILE has no
      // concept of causal-link arrows, so backfill from the imported
      // equations the same way template/paste-import does.
      const modelJsonWithLinks = { ...modelJson, causalLinks: backfillCausalLinks(modelJson) };
      const { data, error } = await createModelFromJson(userId, modelJson.name, modelJson.description, modelJsonWithLinks);
      if (error) throw new Error(error.message || 'Failed to save imported model.');
      if (warnings.length > 0) setImportError(`Imported with ${warnings.length} warning(s): ${warnings.join(' ')}`);
      if (data) onOpenModel(data.id);
    } catch (err) {
      setImportError(err.message || 'Failed to import XMILE file.');
    } finally {
      setImportingXmile(false);
    }
  }

  const inputStyle = { width: '100%', boxSizing: 'border-box', padding: '9px 12px', background: d.inputBg, border: `1px solid ${d.inputBorder}`, borderRadius: t.radius.md, fontSize: t.fontSize.base, color: d.text };

  const tabs = [
    { id: 'mymodels', label: 'My Models', count: models.length },
    { id: 'templates', label: 'Templates', count: referenceModels.length },
  ];

  const filteredModels = filterModels(models, search, activeTag);

  return React.createElement('div', { style: { minHeight: '100vh', background: d.bg, fontFamily: t.fontFamily, color: d.text } },
    // Top nav
    React.createElement('header', {
      style: { background: d.surfaceAlt, borderBottom: `1px solid ${d.border}`, padding: `${t.space.md} ${t.space.xl}`, display: 'flex', alignItems: 'center', justifyContent: 'space-between' },
    },
      React.createElement('span', { style: { fontWeight: t.fontWeight.bold, fontSize: t.fontSize.xl, color: d.accent, letterSpacing: '-0.02em' } }, 'SD Studio'),
      React.createElement(TopBarActions, { userEmail, userId, isAdmin, onSignOut }),
    ),

    // Content
    // Padding scales down on narrow viewports via clamp() rather than a
    // media query — pure CSS, no JS breakpoint needed for a plain inset.
    React.createElement('main', { style: { maxWidth: '1100px', margin: '0 auto', padding: 'clamp(12px, 4vw, 24px)', boxSizing: 'border-box' } },
      React.createElement('div', { style: { display: 'flex', flexWrap: 'wrap', gap: t.space.sm, justifyContent: 'space-between', alignItems: 'center', marginBottom: t.space.lg } },
        React.createElement('h2', { style: { margin: 0, fontSize: t.fontSize.xl, fontWeight: t.fontWeight.bold, color: d.text } }, 'Model Library'),
        React.createElement('div', { style: { display: 'flex', gap: t.space.sm, flexWrap: 'wrap' } },
          React.createElement('input', { ref: xmileInputRef, type: 'file', accept: '.xml,.xmile,.stmx,text/xml', style: { display: 'none' }, onChange: handleXmileImport }),
          React.createElement('button', {
            onClick: () => xmileInputRef.current?.click(), disabled: importingXmile,
            style: { background: 'none', color: d.text, border: `1px solid ${d.border}`, borderRadius: t.radius.md, padding: '9px 18px', cursor: 'pointer', fontWeight: t.fontWeight.medium, fontSize: t.fontSize.sm },
          }, importingXmile ? 'Importing…' : 'Import XMILE'),
          React.createElement('button', {
            onClick: openBlankModal,
            style: { background: d.accent, color: d.accentText, border: 'none', borderRadius: t.radius.md, padding: '9px 18px', cursor: 'pointer', fontWeight: t.fontWeight.bold, fontSize: t.fontSize.sm },
          }, '+ New Model'),
        ),
      ),

      // Tab bar
      React.createElement('div', { role: 'tablist', style: { display: 'flex', gap: t.space.lg, borderBottom: `1px solid ${d.border}`, marginBottom: t.space.xl } },
        ...tabs.map(tab => React.createElement('button', {
          key: tab.id, role: 'tab', 'aria-selected': activeTab === tab.id,
          onClick: () => setActiveTab(tab.id),
          style: {
            padding: '8px 2px 10px', border: 'none', background: 'none', cursor: 'pointer',
            fontSize: t.fontSize.sm, fontWeight: activeTab === tab.id ? t.fontWeight.semibold : t.fontWeight.normal,
            color: activeTab === tab.id ? d.accent : d.textMuted,
            borderBottom: activeTab === tab.id ? `2px solid ${d.accent}` : '2px solid transparent',
            marginBottom: '-1px',
          },
        }, `${tab.label} (${tab.count})`)),
      ),

      activeTab === 'templates'
        ? React.createElement('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(300px, 100%), 1fr))', gap: t.space.lg } },
            ...referenceModels.map(rm => React.createElement(TemplateCard, { key: rm.id, template: rm, onUse: openTemplateModal })),
          )
        : React.createElement('div', null,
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

          importError && React.createElement('p', { role: 'alert', style: { fontSize: t.fontSize.sm, color: d.danger, marginBottom: t.space.md } }, importError),

          loading
            ? React.createElement('p', { style: { color: d.textMuted } }, 'Loading models…')
            : models.length === 0
              ? React.createElement('div', { style: { textAlign: 'center', padding: t.space['3xl'], color: d.textMuted } },
                React.createElement('p', { style: { fontSize: t.fontSize.md, fontWeight: t.fontWeight.semibold, color: d.text, marginBottom: t.space.xs } }, 'Start your first model.'),
                React.createElement('p', { style: { margin: `0 0 ${t.space.lg}` } }, 'No models yet.'),
                React.createElement('div', { style: { display: 'flex', gap: t.space.sm, justifyContent: 'center' } },
                  React.createElement('button', {
                    onClick: () => setActiveTab('templates'),
                    style: { background: 'none', border: `1px solid ${d.border}`, color: d.text, borderRadius: t.radius.md, padding: '10px 20px', cursor: 'pointer', fontWeight: t.fontWeight.semibold },
                  }, 'Use a Template'),
                  React.createElement('button', {
                    onClick: openBlankModal,
                    style: { background: d.accent, color: d.accentText, border: 'none', borderRadius: t.radius.md, padding: '10px 20px', cursor: 'pointer', fontWeight: t.fontWeight.bold },
                  }, 'Create a Model'),
                ),
              )
              : filteredModels.length === 0
                ? React.createElement('p', { style: { color: d.textMuted, textAlign: 'center', padding: t.space.xxl } }, 'No models match your search.')
                : React.createElement('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(300px, 100%), 1fr))', gap: t.space.lg } },
                  ...filteredModels.map(m => React.createElement(ModelCard, { key: m.id, model: m, onOpen: onOpenModel, onDelete: handleDelete, onDuplicate: handleDuplicate, onSaveTags: handleSaveTags })),
                ),

          sharedModels.length > 0 && React.createElement('div', { style: { marginTop: t.space.xxl } },
            React.createElement('h2', { style: { margin: '0 0 12px', fontSize: t.fontSize.xl, fontWeight: t.fontWeight.bold, color: d.text } }, 'Shared with me'),
            React.createElement('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(300px, 100%), 1fr))', gap: t.space.lg } },
              ...sharedModels.map(m => React.createElement(ModelCard, { key: m.id, model: m, onOpen: onOpenModel, readOnly: true })),
            ),
          ),
        ),
    ),

    // Create modal
    showCreate && React.createElement('div', {
      role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'create-title',
      style: { position: 'fixed', inset: 0, background: d.overlay || 'rgba(0,0,0,0.6)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: t.zIndex.modal, padding: t.space.md, boxSizing: 'border-box' },
      onClick: e => { if (e.target === e.currentTarget) setShowCreate(false); },
    },
      React.createElement('div', {
        style: { background: d.surface, borderRadius: t.radius.lg, padding: 'clamp(16px, 5vw, 32px)', width: '480px', maxWidth: '100%', boxSizing: 'border-box', maxHeight: '85vh', overflowY: 'auto', boxShadow: t.shadow.xl, border: `1px solid ${d.border}` },
      },
        React.createElement('h3', { id: 'create-title', style: { margin: '0 0 20px', color: d.text } }, pendingModelJson ? 'New Model from Template' : 'New Model'),
        React.createElement('form', { onSubmit: handleCreate },
          React.createElement('div', { style: { marginBottom: t.space.md } },
            React.createElement('label', { style: { display: 'block', fontSize: t.fontSize.sm, fontWeight: t.fontWeight.medium, marginBottom: t.space.xs, color: d.textMuted } }, 'Name'),
            React.createElement('input', { type: 'text', value: newName, onChange: e => setNewName(e.target.value), required: true, autoFocus: true, style: inputStyle }),
          ),
          React.createElement('div', { style: { marginBottom: t.space.lg } },
            React.createElement('label', { style: { display: 'block', fontSize: t.fontSize.sm, fontWeight: t.fontWeight.medium, marginBottom: t.space.xs, color: d.textMuted } }, 'Description (optional)'),
            React.createElement('textarea', { value: newDesc, onChange: e => setNewDesc(e.target.value), rows: 2, style: { ...inputStyle, resize: 'vertical' } }),
          ),

          // START WITH — only shown for a brand-new (non-template, non-import) model
          !pendingModelJson && createMode === 'start' && React.createElement('div', { style: { marginBottom: t.space.lg } },
            React.createElement('div', { style: { fontSize: t.fontSize.xs, fontWeight: t.fontWeight.semibold, color: d.textMuted, textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: t.space.sm } }, 'Start with'),
            ...START_WITH_OPTIONS.map(opt => React.createElement('label', {
              key: opt.id,
              style: {
                display: 'flex', alignItems: 'flex-start', gap: t.space.sm, padding: t.space.sm,
                border: `${startWith === opt.id ? 2 : 1}px solid ${startWith === opt.id ? d.accent : d.border}`,
                borderRadius: t.radius.md, marginBottom: t.space.xs, cursor: 'pointer',
              },
            },
              React.createElement('input', { type: 'radio', name: 'startWith', checked: startWith === opt.id, onChange: () => setStartWith(opt.id), style: { marginTop: '3px' } }),
              React.createElement('div', null,
                React.createElement('div', { style: { display: 'flex', alignItems: 'center', gap: t.space.xs } },
                  React.createElement('span', null, opt.icon),
                  React.createElement('span', { style: { fontWeight: t.fontWeight.semibold, color: d.text, fontSize: t.fontSize.sm } }, opt.label),
                  opt.recommended && React.createElement('span', { style: { fontSize: t.fontSize.xs, color: d.accent, border: `1px solid ${d.accent}`, borderRadius: t.radius.full, padding: '0 6px' } }, 'Recommended'),
                ),
                React.createElement('div', { style: { fontSize: t.fontSize.xs, color: d.textMuted } }, opt.sub),
              ),
            )),
            React.createElement('div', { style: { display: 'flex', alignItems: 'center', gap: t.space.sm, margin: `${t.space.md} 0`, color: d.textMuted, fontSize: t.fontSize.xs } },
              React.createElement('div', { style: { flex: 1, height: '1px', background: d.border } }),
              'OR IMPORT',
              React.createElement('div', { style: { flex: 1, height: '1px', background: d.border } }),
            ),
            React.createElement('div', { style: { display: 'flex', gap: t.space.sm } },
              React.createElement('label', { style: { flex: 1, textAlign: 'center', padding: '8px', border: `1px solid ${d.border}`, borderRadius: t.radius.md, cursor: 'pointer', fontSize: t.fontSize.sm, color: d.text } },
                'Import a file',
                React.createElement('input', { type: 'file', accept: '.json', onChange: handleFileImport, style: { display: 'none' } }),
              ),
              React.createElement('button', {
                type: 'button', onClick: () => setCreateMode('paste'),
                style: { flex: 1, padding: '8px', border: `1px solid ${d.border}`, borderRadius: t.radius.md, cursor: 'pointer', fontSize: t.fontSize.sm, color: d.text, background: 'none' },
              }, 'Paste model'),
            ),
          ),

          !pendingModelJson && createMode === 'paste' && React.createElement('div', { style: { marginBottom: t.space.lg } },
            React.createElement('label', { style: { display: 'block', fontSize: t.fontSize.sm, fontWeight: t.fontWeight.medium, marginBottom: t.space.xs, color: d.textMuted } }, 'Paste model JSON'),
            React.createElement('textarea', { value: pasteText, onChange: e => setPasteText(e.target.value), rows: 6, style: { ...inputStyle, fontFamily: t.fontMono, resize: 'vertical' } }),
            React.createElement('div', { style: { display: 'flex', gap: t.space.sm, marginTop: t.space.sm } },
              React.createElement('button', { type: 'button', onClick: () => setCreateMode('start'), style: { padding: '6px 12px', border: `1px solid ${d.border}`, borderRadius: t.radius.md, background: 'none', color: d.textMuted, cursor: 'pointer', fontSize: t.fontSize.sm } }, 'Back'),
              React.createElement('button', { type: 'button', onClick: handlePasteValidate, style: { padding: '6px 12px', border: `1px solid ${d.accent}`, borderRadius: t.radius.md, background: 'none', color: d.accent, cursor: 'pointer', fontSize: t.fontSize.sm } }, 'Validate'),
            ),
          ),

          pendingModelJson && React.createElement('p', { style: { fontSize: t.fontSize.sm, color: d.success, marginBottom: t.space.lg } }, '✓ Model data ready — confirm the name and create.'),
          importError && React.createElement('p', { role: 'alert', style: { fontSize: t.fontSize.sm, color: d.danger, marginBottom: t.space.md } }, importError),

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
