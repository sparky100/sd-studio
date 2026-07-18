import React, { useState, useEffect, useCallback } from 'react';
import { getModel, updateModel } from '../db/models.js';
import { validateModel } from '../engine/validator.js';
import { modelJsonToXmile } from '../engine/xmile.js';
import FormsEditor from './editors/FormsEditor.jsx';
import VisualDesigner from './visual-designer/VisualDesigner.jsx';
import AIDesigner from './ai-designer/AIDesigner.jsx';
import ExecuteShell from './execute/ExecuteShell.jsx';
import HistoryPanel from './execute/HistoryPanel.jsx';
import VersionHistoryPanel from './shared/VersionHistoryPanel.jsx';
import CollaboratorsPanel from './shared/CollaboratorsPanel.jsx';
import { useModelHistory } from './shared/useModelHistory.js';
import TopBarActions from './shared/TopBarActions.jsx';
import t from './shared/tokens.js';
import { useTheme } from './shared/ThemeContext.jsx';

function TopTab({ label, active, onClick }) {
  const { C: d } = useTheme();
  return React.createElement('button', {
    role: 'tab', 'aria-selected': active, onClick,
    style: {
      padding: '10px 20px', border: 'none', background: 'none', cursor: 'pointer',
      fontSize: t.fontSize.sm, fontWeight: active ? t.fontWeight.semibold : t.fontWeight.normal,
      color: active ? d.accent : d.textMuted,
      borderBottom: active ? `2px solid ${d.accent}` : '2px solid transparent',
      marginBottom: '-1px', whiteSpace: 'nowrap',
    },
  }, label);
}

export default function ModelDetail({ modelId, userId, userEmail, initialAuthoringMode, onSignOut, onBackToLibrary }) {
  const { C: d } = useTheme();
  const [rawModel, setRawModel]     = useState(null);
  const [savedModel, setSavedModel] = useState(null);
  const [activeView, setActiveView] = useState('model');
  const [authoringMode, setAuthoringMode] = useState(initialAuthoringMode || 'forms');
  const [loading, setLoading]       = useState(true);
  const [loadError, setLoadError]   = useState(null);
  const [saving, setSaving]         = useState(false);
  const [editingName, setEditingName] = useState(false);
  const [tempName, setTempName]     = useState('');
  const [showShare, setShowShare]   = useState(false);

  const historyHook = useModelHistory(null);

  useEffect(() => {
    setLoading(true);
    getModel(modelId).then(({ data, error }) => {
      if (error || !data) { setLoadError('Failed to load model.'); setLoading(false); return; }
      const fullModel = { ...data.model_json, id: data.id, name: data.name, description: data.description };
      setRawModel(fullModel);
      setSavedModel(fullModel);
      historyHook.pushChange(fullModel);
      setLoading(false);
    });
  }, [modelId]);

  const model = historyHook.model || rawModel;

  // Keyboard undo/redo
  useEffect(() => {
    function onKey(e) {
      if ((e.ctrlKey || e.metaKey) && e.key === 'z') { e.preventDefault(); historyHook.undo(); }
      if ((e.ctrlKey || e.metaKey) && (e.key === 'y' || (e.shiftKey && e.key === 'z'))) { e.preventDefault(); historyHook.redo(); }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [historyHook]);

  const isDirty = model && savedModel && JSON.stringify(model) !== JSON.stringify(savedModel);

  function handleModelChange(updated) { historyHook.pushChange(updated); }

  async function handleSave() {
    if (!isDirty || !model) return;
    setSaving(true);
    const { id, name, description, ...model_json } = model;
    await updateModel(modelId, { model_json, name, description });
    setSavedModel(model);
    setSaving(false);
  }

  function handleExportXmile() {
    if (!model) return;
    const xml = modelJsonToXmile(model);
    const blob = new Blob([xml], { type: 'application/xml' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(model.name || 'model').replace(/[^a-z0-9]+/gi, '_').toLowerCase()}.xmile`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleNameBlur() {
    setEditingName(false);
    if (tempName.trim() && model && tempName !== model.name) {
      const updated = { ...model, name: tempName.trim() };
      historyHook.pushChange(updated);
      await updateModel(modelId, { name: tempName.trim() });
      setSavedModel(prev => prev ? { ...prev, name: tempName.trim() } : prev);
    }
  }

  const { errors: validationErrors } = model ? validateModel(model) : { errors: [] };

  if (loading) return React.createElement('div', {
    style: { display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100vh', color: d.textMuted, fontFamily: t.fontFamily, background: d.bg },
  }, 'Loading model…');

  if (loadError) return React.createElement('div', {
    style: { padding: t.space.xxl, textAlign: 'center', background: d.bg, minHeight: '100vh', color: d.text, fontFamily: t.fontFamily },
  },
    React.createElement('p', { style: { color: d.danger } }, loadError),
    React.createElement('button', { onClick: () => location.reload(), style: { marginTop: t.space.md, color: d.accent, background: 'none', border: `1px solid ${d.accent}`, borderRadius: t.radius.md, padding: '6px 14px', cursor: 'pointer' } }, 'Retry'),
  );

  if (!model) return null;

  return React.createElement('div', { style: { display: 'flex', flexDirection: 'column', height: '100vh', fontFamily: t.fontFamily, background: d.bg, color: d.text } },

    // ── Top nav bar ────────────────────────────────────────────────────────
    // overflowX: auto rather than wrapping/hiding items — on narrow screens
    // every action (Share, Export, Save, view tabs…) stays reachable via a
    // horizontal swipe instead of silently clipping or crushing the layout.
    React.createElement('header', {
      style: { display: 'flex', alignItems: 'center', gap: t.space.md, padding: `0 ${t.space.lg}`, background: d.surfaceAlt, borderBottom: `1px solid ${d.border}`, flexShrink: 0, height: '48px', overflowX: 'auto', overflowY: 'hidden' },
    },
      React.createElement('button', {
        onClick: onBackToLibrary,
        style: { background: 'none', border: 'none', cursor: 'pointer', color: d.textMuted, fontSize: t.fontSize.sm, display: 'flex', alignItems: 'center', gap: '4px', padding: 0, flexShrink: 0 },
      }, '← Back'),

      // Editable model name
      editingName
        ? React.createElement('input', {
            autoFocus: true, value: tempName,
            onChange: e => setTempName(e.target.value),
            onBlur: handleNameBlur,
            onKeyDown: e => e.key === 'Enter' && e.target.blur(),
            style: { fontWeight: t.fontWeight.bold, fontSize: t.fontSize.lg, background: d.inputBg, border: `1px solid ${d.accent}`, borderRadius: t.radius.sm, padding: '2px 8px', color: d.text, minWidth: '200px', flexShrink: 0 },
          })
        : React.createElement('span', {
            onClick: () => { setTempName(model.name); setEditingName(true); },
            style: { fontWeight: t.fontWeight.bold, fontSize: t.fontSize.lg, cursor: 'text', color: d.text, whiteSpace: 'nowrap', flexShrink: 0 },
          }, model.name),

      isDirty && React.createElement('span', { title: 'Unsaved changes', style: { width: '7px', height: '7px', borderRadius: '50%', background: d.warning, flexShrink: 0 } }),

      // Top-level view tabs (Overview / Design / Run / Results / Versions / Access style)
      React.createElement('div', { style: { display: 'flex', marginLeft: 'auto', borderBottom: 'none', height: '100%', alignItems: 'flex-end', flexShrink: 0 } },
        ...['model', 'execute', 'history', 'versions'].map(view =>
          React.createElement(TopTab, {
            key: view, label: view === 'model' ? 'Design' : view === 'execute' ? 'Run' : view === 'history' ? 'Results' : 'Versions',
            active: activeView === view, onClick: () => setActiveView(view),
          }),
        ),
      ),

      // Undo / Redo
      activeView === 'model' && React.createElement('div', { style: { display: 'flex', gap: '2px', marginLeft: t.space.sm, flexShrink: 0 } },
        React.createElement('button', {
          onClick: historyHook.undo, disabled: !historyHook.canUndo, title: 'Undo (Ctrl+Z)',
          style: { background: 'none', border: `1px solid ${d.border}`, borderRadius: t.radius.sm, padding: '3px 8px', cursor: historyHook.canUndo ? 'pointer' : 'default', opacity: historyHook.canUndo ? 1 : 0.3, fontSize: '13px', color: d.textMuted },
        }, '↩'),
        React.createElement('button', {
          onClick: historyHook.redo, disabled: !historyHook.canRedo, title: 'Redo (Ctrl+Y)',
          style: { background: 'none', border: `1px solid ${d.border}`, borderRadius: t.radius.sm, padding: '3px 8px', cursor: historyHook.canRedo ? 'pointer' : 'default', opacity: historyHook.canRedo ? 1 : 0.3, fontSize: '13px', color: d.textMuted },
        }, '↪'),
      ),

      // Share
      React.createElement('button', {
        onClick: () => setShowShare(true), title: 'Invite collaborators to this model',
        style: {
          padding: '7px 14px', minHeight: '36px', background: 'none', color: d.textMuted,
          border: `1px solid ${d.border}`, borderRadius: t.radius.md, cursor: 'pointer',
          fontSize: t.fontSize.sm, fontWeight: t.fontWeight.medium, whiteSpace: 'nowrap', flexShrink: 0,
        },
      }, 'Share'),

      // Export XMILE
      React.createElement('button', {
        onClick: handleExportXmile, title: 'Export this model as a standard XMILE file',
        style: {
          padding: '7px 14px', minHeight: '36px', background: 'none', color: d.textMuted,
          border: `1px solid ${d.border}`, borderRadius: t.radius.md, cursor: 'pointer',
          fontSize: t.fontSize.sm, fontWeight: t.fontWeight.medium, whiteSpace: 'nowrap', flexShrink: 0,
        },
      }, 'Export XMILE'),

      // Save
      React.createElement('button', {
        onClick: handleSave, disabled: !isDirty || saving,
        style: {
          padding: '7px 14px', minHeight: '36px', background: isDirty ? d.accent : 'transparent',
          color: isDirty ? d.accentText : d.textMuted,
          border: `1px solid ${isDirty ? d.accent : d.border}`,
          borderRadius: t.radius.md, cursor: isDirty ? 'pointer' : 'default',
          fontSize: t.fontSize.sm, fontWeight: t.fontWeight.bold, whiteSpace: 'nowrap', flexShrink: 0,
        },
      }, saving ? 'Saving…' : 'Save'),

      React.createElement('div', { style: { flexShrink: 0 } },
        React.createElement(TopBarActions, { userEmail, onSignOut }),
      ),
    ),

    // ── Authoring-mode sub-tabs (only in Design view) ──────────────────────
    activeView === 'model' && React.createElement('div', {
      style: { display: 'flex', background: d.surfaceAlt, borderBottom: `1px solid ${d.border}`, paddingLeft: t.space.lg, flexShrink: 0 },
    },
      ...['forms', 'visual', 'ai'].map(mode =>
        React.createElement('button', {
          key: mode, onClick: () => setAuthoringMode(mode),
          style: {
            padding: '7px 16px', border: 'none', background: 'none', cursor: 'pointer',
            fontSize: t.fontSize.sm,
            fontWeight: authoringMode === mode ? t.fontWeight.semibold : t.fontWeight.normal,
            color: authoringMode === mode ? d.accent : d.textMuted,
            borderBottom: authoringMode === mode ? `2px solid ${d.accent}` : '2px solid transparent',
            marginBottom: '-1px',
          },
        }, mode === 'forms' ? 'Define' : mode === 'visual' ? 'Draw' : 'Describe'),
      ),
    ),

    // ── Content area ───────────────────────────────────────────────────────
    React.createElement('div', { style: { flex: 1, overflow: 'hidden', display: 'flex', flexDirection: 'column', minHeight: 0 } },
      activeView === 'model' && authoringMode === 'forms'  && React.createElement(FormsEditor, { model, onChange: handleModelChange }),
      activeView === 'model' && authoringMode === 'visual' && React.createElement(VisualDesigner, { model, onChange: handleModelChange }),
      activeView === 'model' && authoringMode === 'ai'     && React.createElement(AIDesigner, { model, onChange: handleModelChange, userId }),
      activeView === 'execute' && React.createElement(ExecuteShell, { model, modelId, validationErrors, userId, onChange: handleModelChange }),
      activeView === 'history' && React.createElement(HistoryPanel, { modelId, model }),
      activeView === 'versions' && React.createElement(VersionHistoryPanel, { modelId, userId, model, onRestore: handleModelChange }),
    ),

    showShare && React.createElement(CollaboratorsPanel, { modelId, userId, onClose: () => setShowShare(false) }),
  );
}
