import React, { useState, useEffect, useCallback } from 'react';
import { getModel, updateModel } from '../db/models.js';
import { validateModel } from '../engine/validator.js';
import { modelJsonToXmile } from '../engine/xmile.js';
import FormsEditor from './editors/FormsEditor.jsx';
import VisualDesigner from './visual-designer/VisualDesigner.jsx';
import AIDesigner from './ai-designer/AIDesigner.jsx';
import ExecuteShell from './execute/ExecuteShell.jsx';
import TimeScrubber from './execute/TimeScrubber.jsx';
import HistoryPanel from './execute/HistoryPanel.jsx';
import VersionHistoryPanel from './shared/VersionHistoryPanel.jsx';
import CollaboratorsPanel from './shared/CollaboratorsPanel.jsx';
import { useModelHistory } from './shared/useModelHistory.js';
import TopBarActions from './shared/TopBarActions.jsx';
import t from './shared/tokens.js';
import { useTheme } from './shared/ThemeContext.jsx';

// Bordered pill-style tab, matching DES Studio's tab treatment (as opposed
// to this app's older underline-tab style, still used for the Define/Draw/
// Describe authoring sub-tabs one level down).
function PillTab({ label, active, onClick, badge }) {
  const { C: d } = useTheme();
  return React.createElement('button', {
    role: 'tab', 'aria-selected': active, onClick,
    style: {
      display: 'flex', alignItems: 'center', gap: '6px',
      padding: '7px 16px', minHeight: '36px', boxSizing: 'border-box',
      border: `1px solid ${active ? d.accent : d.border}`, borderRadius: t.radius.full,
      background: active ? d.accent + '14' : 'none', cursor: 'pointer',
      fontSize: t.fontSize.sm, fontWeight: active ? t.fontWeight.semibold : t.fontWeight.normal,
      color: active ? d.accent : d.textMuted, whiteSpace: 'nowrap', flexShrink: 0,
    },
  },
    label,
    typeof badge === 'number' && badge > 0 && React.createElement('span', {
      style: {
        display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
        minWidth: '16px', height: '16px', padding: '0 4px', borderRadius: t.radius.full,
        background: d.warning, color: '#1a1200', fontSize: '10px', fontWeight: t.fontWeight.bold,
      },
    }, badge),
  );
}

export default function ModelDetail({ modelId, userId, userEmail, isAdmin, initialAuthoringMode, onSignOut, onBackToLibrary }) {
  const { C: d } = useTheme();
  const [rawModel, setRawModel]     = useState(null);
  const [savedModel, setSavedModel] = useState(null);
  const [activeView, setActiveView] = useState('model');
  const [authoringMode, setAuthoringMode] = useState(initialAuthoringMode || 'forms');
  const [focusTableFunctionId, setFocusTableFunctionId] = useState(null);
  const [loading, setLoading]       = useState(true);
  const [loadError, setLoadError]   = useState(null);
  const [saving, setSaving]         = useState(false);
  const [editingName, setEditingName] = useState(false);
  const [tempName, setTempName]     = useState('');

  // Simulation replay state — shared between the Draw canvas (renders
  // sparklines + the scrub bar directly once a run exists) and the Run
  // tab's Run/Sensitivity/Scenarios sub-tabs (which produce the result).
  // Single source of truth here rather than duplicated in ExecuteShell, so
  // scrubbing/sparklines work the same whichever tab you're looking at.
  const [simulationResult, setSimulationResult] = useState(null);
  const [scrubIndex, setScrubIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [showSparklines, setShowSparklines] = useState(false);

  const historyHook = useModelHistory(null);

  useEffect(() => {
    setLoading(true);
    getModel(modelId).then(({ data, error }) => {
      if (error || !data) { setLoadError('Failed to load model.'); setLoading(false); return; }
      const fullModel = { ...data.model_json, id: data.id, name: data.name, description: data.description, is_public: data.is_public };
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

  // Warn before an accidental reload/close/tab-close drops unsaved work.
  // Browsers ignore any custom message text here for security reasons and
  // just show their own generic "leave site?" prompt — the preventDefault +
  // returnValue combo is what actually triggers it, not the string itself.
  useEffect(() => {
    if (!isDirty) return;
    function onBeforeUnload(e) { e.preventDefault(); e.returnValue = ''; }
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [isDirty]);

  function handleBackToLibrary() {
    if (isDirty && !window.confirm('You have unsaved changes. Leave without saving?')) return;
    onBackToLibrary();
  }

  function handleModelChange(updated) { historyHook.pushChange(updated); }

  async function handleSave() {
    if (!isDirty || !model) return;
    setSaving(true);
    const { id, name, description, is_public, ...model_json } = model;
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
    style: { display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100dvh', color: d.textMuted, fontFamily: t.fontFamily, background: d.bg },
  }, 'Loading model…');

  if (loadError) return React.createElement('div', {
    style: { padding: t.space.xxl, textAlign: 'center', background: d.bg, minHeight: '100vh', color: d.text, fontFamily: t.fontFamily },
  },
    React.createElement('p', { style: { color: d.danger } }, loadError),
    React.createElement('button', { onClick: () => location.reload(), style: { marginTop: t.space.md, color: d.accent, background: 'none', border: `1px solid ${d.accent}`, borderRadius: t.radius.md, padding: '6px 14px', cursor: 'pointer' } }, 'Retry'),
  );

  if (!model) return null;

  const TABS = [
    { key: 'model',    label: 'Design',   badge: validationErrors.length },
    { key: 'execute',  label: 'Run' },
    { key: 'history',  label: 'Results' },
    { key: 'access',   label: 'Access' },
    { key: 'versions', label: 'Versions' },
  ];

  // 100dvh (not 100vh) — on mobile, the browser's address-bar chrome makes
  // 100vh taller than the actually-visible viewport, which pushed the
  // ReactFlow canvas's bottom-left zoom controls below the fold.
  return React.createElement('div', { style: { display: 'flex', flexDirection: 'column', height: '100dvh', fontFamily: t.fontFamily, background: d.bg, color: d.text } },

    // ── Row 1: app bar (wordmark + account cluster) — same furniture as
    // ModelLibrary's header, so it persists whether or not a model is open,
    // matching DES Studio's pattern of always showing this row. ──────────
    React.createElement('header', {
      style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: t.space.md, padding: `${t.space.sm} ${t.space.lg}`, background: d.surfaceAlt, borderBottom: `1px solid ${d.border}`, flexShrink: 0, overflowX: 'auto' },
    },
      React.createElement('button', {
        onClick: handleBackToLibrary, title: 'Back to library',
        style: { background: 'none', border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: t.space.xs, padding: 0, flexShrink: 0 },
      },
        React.createElement('span', { style: { fontWeight: t.fontWeight.bold, fontSize: t.fontSize.xl, color: d.accent, letterSpacing: '-0.02em' } }, 'SD Studio'),
      ),
      React.createElement(TopBarActions, { userEmail, userId, isAdmin, onSignOut }),
    ),

    // ── Row 2: back / title / visibility badge / undo-redo / export / save ─
    React.createElement('div', {
      style: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: t.space.sm, padding: `${t.space.sm} ${t.space.lg}`, borderBottom: `1px solid ${d.border}`, flexShrink: 0 },
    },
      React.createElement('button', {
        onClick: handleBackToLibrary,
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

      React.createElement('span', {
        style: {
          fontSize: t.fontSize.xs, fontWeight: t.fontWeight.semibold, letterSpacing: '0.06em', textTransform: 'uppercase',
          color: d.accent, border: `1px solid ${d.accent}`, borderRadius: t.radius.sm, padding: '2px 8px', flexShrink: 0,
        },
      }, model.is_public ? 'Public' : 'Private'),

      isDirty && React.createElement('span', { title: 'Unsaved changes', style: { width: '7px', height: '7px', borderRadius: '50%', background: d.warning, flexShrink: 0 } }),

      React.createElement('div', { style: { display: 'flex', gap: t.space.sm, alignItems: 'center', marginLeft: 'auto', flexShrink: 0 } },
        // Undo / Redo
        activeView === 'model' && React.createElement('div', { style: { display: 'flex', gap: '2px' } },
          React.createElement('button', {
            onClick: historyHook.undo, disabled: !historyHook.canUndo, title: 'Undo (Ctrl+Z)',
            style: { background: 'none', border: `1px solid ${d.border}`, borderRadius: t.radius.sm, padding: '3px 8px', cursor: historyHook.canUndo ? 'pointer' : 'default', opacity: historyHook.canUndo ? 1 : 0.3, fontSize: '13px', color: d.textMuted },
          }, '↩'),
          React.createElement('button', {
            onClick: historyHook.redo, disabled: !historyHook.canRedo, title: 'Redo (Ctrl+Y)',
            style: { background: 'none', border: `1px solid ${d.border}`, borderRadius: t.radius.sm, padding: '3px 8px', cursor: historyHook.canRedo ? 'pointer' : 'default', opacity: historyHook.canRedo ? 1 : 0.3, fontSize: '13px', color: d.textMuted },
          }, '↪'),
        ),

        React.createElement('button', {
          onClick: handleExportXmile, title: 'Export this model as a standard XMILE file',
          style: {
            padding: '7px 14px', minHeight: '36px', background: 'none', color: d.textMuted,
            border: `1px solid ${d.border}`, borderRadius: t.radius.md, cursor: 'pointer',
            fontSize: t.fontSize.sm, fontWeight: t.fontWeight.medium, whiteSpace: 'nowrap',
          },
        }, 'Export XMILE'),

        React.createElement('button', {
          onClick: handleSave, disabled: !isDirty || saving,
          style: {
            padding: '7px 14px', minHeight: '36px', background: isDirty ? d.accent : 'transparent',
            color: isDirty ? d.accentText : d.textMuted,
            border: `1px solid ${isDirty ? d.accent : d.border}`,
            borderRadius: t.radius.md, cursor: isDirty ? 'pointer' : 'default',
            fontSize: t.fontSize.sm, fontWeight: t.fontWeight.bold, whiteSpace: 'nowrap',
          },
        }, saving ? 'Saving…' : 'Save'),
      ),
    ),

    // ── Row 3: pill-style view tabs ──────────────────────────────────────
    React.createElement('div', {
      style: { display: 'flex', gap: t.space.sm, padding: `${t.space.sm} ${t.space.lg}`, background: d.surfaceAlt, borderBottom: `1px solid ${d.border}`, flexShrink: 0, overflowX: 'auto' },
    },
      ...TABS.map(tb => React.createElement(PillTab, {
        key: tb.key, label: tb.label, badge: tb.badge,
        active: activeView === tb.key, onClick: () => setActiveView(tb.key),
      })),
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
      activeView === 'model' && authoringMode === 'forms'  && React.createElement(FormsEditor, {
        model, onChange: handleModelChange,
        focusTableFunctionId, onClearFocus: () => setFocusTableFunctionId(null),
      }),
      activeView === 'model' && authoringMode === 'visual' && React.createElement('div', { style: { flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' } },
        React.createElement('div', { style: { flex: 1, minHeight: 0 } },
          React.createElement(VisualDesigner, {
            model, onChange: handleModelChange,
            simulationResult, scrubIndex, showSparklines,
            onSwitchToForms: (id) => { setFocusTableFunctionId(id); setAuthoringMode('forms'); },
          }),
        ),
        simulationResult && React.createElement(TimeScrubber, {
          result: simulationResult, index: scrubIndex, onIndexChange: setScrubIndex,
          playing, onPlayingChange: setPlaying,
          showSparklines, onShowSparklinesChange: setShowSparklines,
        }),
      ),
      activeView === 'model' && authoringMode === 'ai'     && React.createElement(AIDesigner, { model, onChange: handleModelChange, userId }),
      activeView === 'execute' && React.createElement(ExecuteShell, {
        model, modelId, validationErrors, userId, onChange: handleModelChange,
        simulationResult, onResult: setSimulationResult,
      }),
      activeView === 'history' && React.createElement(HistoryPanel, { modelId, model }),
      activeView === 'access' && React.createElement('div', { style: { flex: 1, overflowY: 'auto', display: 'flex', justifyContent: 'center' } }, React.createElement('div', { style: { width: '100%', maxWidth: '800px' } }, React.createElement(CollaboratorsPanel, { modelId, userId, inline: true }))),
      activeView === 'versions' && React.createElement('div', { style: { flex: 1, overflowY: 'auto', display: 'flex', justifyContent: 'center' } }, React.createElement('div', { style: { width: '100%', maxWidth: '800px' } }, React.createElement(VersionHistoryPanel, { modelId, userId, model, onRestore: handleModelChange }))),
    ),
  );
}
