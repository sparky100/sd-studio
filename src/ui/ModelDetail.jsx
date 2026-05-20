import React, { useState, useEffect, useCallback } from 'react';
import { getModel, updateModel } from '../db/models.js';
import { validateModel } from '../engine/validator.js';
import FormsEditor from './editors/FormsEditor.jsx';
import VisualDesigner from './visual-designer/VisualDesigner.jsx';
import AIDesigner from './ai-designer/AIDesigner.jsx';
import ExecutePanel from './execute/ExecutePanel.jsx';
import HistoryPanel from './execute/HistoryPanel.jsx';
import { useModelHistory } from './shared/useModelHistory.js';
import t from './shared/tokens.js';

export default function ModelDetail({ modelId, userId, onBackToLibrary }) {
  const [rawModel, setRawModel] = useState(null);
  const [savedModel, setSavedModel] = useState(null);
  const [activeView, setActiveView] = useState('model'); // 'model' | 'execute' | 'history'
  const [authoringMode, setAuthoringMode] = useState('forms'); // 'forms' | 'visual' | 'ai'
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [saving, setSaving] = useState(false);
  const [editingName, setEditingName] = useState(false);
  const [tempName, setTempName] = useState('');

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

  // Keyboard shortcuts for undo/redo
  useEffect(() => {
    function onKey(e) {
      if ((e.ctrlKey || e.metaKey) && e.key === 'z') { e.preventDefault(); historyHook.undo(); }
      if ((e.ctrlKey || e.metaKey) && (e.key === 'y' || (e.shiftKey && e.key === 'z'))) { e.preventDefault(); historyHook.redo(); }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [historyHook]);

  const isDirty = model && savedModel && JSON.stringify(model) !== JSON.stringify(savedModel);

  function handleModelChange(updatedModel) {
    historyHook.pushChange(updatedModel);
  }

  async function handleSave() {
    if (!isDirty || !model) return;
    setSaving(true);
    const { id, name, description, ...model_json } = model;
    await updateModel(modelId, { model_json, name, description });
    setSavedModel(model);
    setSaving(false);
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

  if (loading) return React.createElement('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100vh', color: '#777', fontFamily: t.fontFamily } }, 'Loading model…');
  if (loadError) return React.createElement('div', { style: { padding: t.space.xxl, textAlign: 'center' } },
    React.createElement('p', { style: { color: t.danger } }, loadError),
    React.createElement('button', { onClick: () => location.reload() }, 'Retry'),
  );
  if (!model) return null;

  return React.createElement('div', { style: { display: 'flex', flexDirection: 'column', height: '100vh', fontFamily: t.fontFamily, background: t.surface.background } },
    // Top bar
    React.createElement('header', { style: { display: 'flex', alignItems: 'center', gap: t.space.md, padding: `${t.space.sm} ${t.space.lg}`, background: t.surface.panel, borderBottom: `1px solid ${t.surface.border}`, flexShrink: 0 } },
      React.createElement('button', {
        onClick: onBackToLibrary,
        style: { background: 'none', border: 'none', cursor: 'pointer', color: t.navy, fontWeight: t.fontWeight.medium, fontSize: t.fontSize.sm, whiteSpace: 'nowrap' },
      }, '← Back'),

      editingName
        ? React.createElement('input', {
            autoFocus: true, value: tempName,
            onChange: e => setTempName(e.target.value),
            onBlur: handleNameBlur,
            onKeyDown: e => e.key === 'Enter' && e.target.blur(),
            style: { fontWeight: t.fontWeight.bold, fontSize: t.fontSize.lg, border: `1px solid ${t.navy}`, borderRadius: t.radius.sm, padding: '2px 8px', minWidth: '200px' },
          })
        : React.createElement('span', {
            onClick: () => { setTempName(model.name); setEditingName(true); },
            style: { fontWeight: t.fontWeight.bold, fontSize: t.fontSize.lg, cursor: 'text', color: t.navy },
          }, model.name),

      isDirty && React.createElement('span', { title: 'Unsaved changes', style: { width: '7px', height: '7px', borderRadius: '50%', background: t.warning, flexShrink: 0 } }),

      // Undo/redo
      activeView === 'model' && React.createElement('div', { style: { display: 'flex', gap: '2px' } },
        React.createElement('button', {
          onClick: historyHook.undo, disabled: !historyHook.canUndo,
          title: 'Undo (Ctrl+Z)',
          style: { background: 'none', border: `1px solid ${t.surface.border}`, borderRadius: t.radius.sm, padding: '4px 8px', cursor: historyHook.canUndo ? 'pointer' : 'default', opacity: historyHook.canUndo ? 1 : 0.4, fontSize: '13px' },
        }, '↩'),
        React.createElement('button', {
          onClick: historyHook.redo, disabled: !historyHook.canRedo,
          title: 'Redo (Ctrl+Y)',
          style: { background: 'none', border: `1px solid ${t.surface.border}`, borderRadius: t.radius.sm, padding: '4px 8px', cursor: historyHook.canRedo ? 'pointer' : 'default', opacity: historyHook.canRedo ? 1 : 0.4, fontSize: '13px' },
        }, '↪'),
      ),

      // View tabs
      React.createElement('div', { style: { display: 'flex', gap: '2px', background: t.surface.hover, borderRadius: t.radius.md, padding: '3px', marginLeft: 'auto' } },
        ...['model', 'execute', 'history'].map(view =>
          React.createElement('button', {
            key: view, onClick: () => setActiveView(view),
            style: {
              padding: '5px 14px', border: 'none', borderRadius: t.radius.sm, cursor: 'pointer',
              fontSize: t.fontSize.sm, fontWeight: activeView === view ? t.fontWeight.semibold : t.fontWeight.normal,
              background: activeView === view ? t.surface.panel : 'transparent',
              color: activeView === view ? t.navy : '#666',
              boxShadow: activeView === view ? t.shadow.sm : 'none',
              textTransform: 'capitalize',
            },
          }, view),
        ),
      ),

      React.createElement('button', {
        onClick: handleSave, disabled: !isDirty || saving,
        style: {
          padding: '6px 14px', background: isDirty ? t.navy : '#ccc', color: t.white, border: 'none',
          borderRadius: t.radius.md, cursor: isDirty ? 'pointer' : 'default', fontSize: t.fontSize.sm, fontWeight: t.fontWeight.semibold,
          whiteSpace: 'nowrap',
        },
      }, saving ? 'Saving…' : 'Save'),
    ),

    // Authoring mode sub-tabs (only in model view)
    activeView === 'model' && React.createElement('div', { style: { display: 'flex', gap: 0, borderBottom: `1px solid ${t.surface.border}`, background: t.surface.panel, flexShrink: 0, paddingLeft: t.space.lg } },
      ...['forms', 'visual', 'ai'].map(mode =>
        React.createElement('button', {
          key: mode, onClick: () => setAuthoringMode(mode),
          style: {
            padding: '7px 16px', border: 'none', background: 'none', cursor: 'pointer',
            fontSize: t.fontSize.sm, fontWeight: authoringMode === mode ? t.fontWeight.semibold : t.fontWeight.normal,
            color: authoringMode === mode ? t.navy : '#777',
            borderBottom: authoringMode === mode ? `2px solid ${t.navy}` : '2px solid transparent',
            marginBottom: '-1px',
            textTransform: 'capitalize',
          },
        }, mode === 'forms' ? 'Forms Editor' : mode === 'visual' ? 'Visual Designer' : 'AI Designer'),
      ),
    ),

    // Content
    React.createElement('div', { style: { flex: 1, overflow: 'hidden', display: 'flex', flexDirection: 'column', minHeight: 0 } },
      activeView === 'model' && authoringMode === 'forms' && React.createElement(FormsEditor, { model, onChange: handleModelChange }),
      activeView === 'model' && authoringMode === 'visual' && React.createElement(VisualDesigner, { model, onChange: handleModelChange }),
      activeView === 'model' && authoringMode === 'ai' && React.createElement(AIDesigner, { model, onChange: handleModelChange, userId }),
      activeView === 'execute' && React.createElement(ExecutePanel, { model, validationErrors, userId }),
      activeView === 'history' && React.createElement(HistoryPanel, { modelId, model }),
    ),
  );
}
