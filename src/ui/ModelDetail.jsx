import React, { useState, useEffect, useCallback } from 'react';
import { useMediaQuery } from './shared/useMediaQuery.js';
import { getModel, updateModel } from '../db/models.js';
import { validateModel } from '../engine/validator.js';
import { modelJsonToXmile } from '../engine/xmile.js';
import { findValidationMessageVariable } from './execute/errorVariableLink.js';
import FormsEditor from './editors/FormsEditor.jsx';
import TableTab from './editors/TableTab.jsx';
import VisualDesigner from './visual-designer/VisualDesigner.jsx';
import AIDesigner from './ai-designer/AIDesigner.jsx';
import InterviewDesigner from './interview-designer/InterviewDesigner.jsx';
import ExecuteShell from './execute/ExecuteShell.jsx';
import ResultsShell from './execute/ResultsShell.jsx';
import VersionHistoryPanel from './shared/VersionHistoryPanel.jsx';
import CollaboratorsPanel from './shared/CollaboratorsPanel.jsx';
import ValidationPanel from './shared/ValidationPanel.jsx';
import OverviewTab from './overview/OverviewTab.jsx';
import { useModelHistory } from './shared/useModelHistory.js';
import TopBarActions from './shared/TopBarActions.jsx';
import t from './shared/tokens.js';
import { useTheme } from './shared/ThemeContext.jsx';
import { IconLock } from './shared/Icon.jsx';
import DismissibleHint from './shared/DismissibleHint.jsx';

// Bordered pill-style tab, matching DES Studio's tab treatment (as opposed
// to this app's older underline-tab style, still used for the Table/Define/
// Draw/Describe authoring sub-tabs one level down).
function PillTab({ label, active, onClick, badge, isMobile }) {
  const { C: d } = useTheme();
  return React.createElement('button', {
    role: 'tab', 'aria-selected': active, onClick,
    style: {
      display: 'flex', alignItems: 'center', gap: '6px',
      padding: isMobile ? '6px 10px' : '7px 16px', minHeight: '36px', boxSizing: 'border-box',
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

// Recursively finds every non-finite number (NaN/Infinity) in a model,
// reporting its path — JSON.stringify silently turns any of these into
// `null`, which is easy to miss since the export otherwise "succeeds".
// A transient invalid numeric input (e.g. TableTab's bare Number(e.target.
// value) producing NaN for a lone "-" mid-edit) can end up saved this way.
export function findNonFiniteNumbers(value, path = '') {
  const bad = [];
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) bad.push(path || '(root)');
    return bad;
  }
  if (Array.isArray(value)) {
    value.forEach((v, i) => bad.push(...findNonFiniteNumbers(v, `${path}[${i}]`)));
    return bad;
  }
  if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) {
      bad.push(...findNonFiniteNumbers(v, path ? `${path}.${k}` : k));
    }
  }
  return bad;
}

export default function ModelDetail({ modelId, userId, userEmail, isAdmin, initialAuthoringMode, initialModelView, onSignOut, onBackToLibrary }) {
  const { C: d } = useTheme();
  const isMobile = useMediaQuery(`(max-width: ${t.breakpoints.mobile}px)`);
  const [rawModel, setRawModel]     = useState(null);
  const [savedModel, setSavedModel] = useState(null);
  const [activeView, setActiveView] = useState(initialModelView || 'model');
  // 'table' is Design's default landing view (a spreadsheet of every
  // variable) — Draw (the canvas, authoringMode 'visual') stays a click
  // away for structural/loop work. initialAuthoringMode overrides this,
  // e.g. ModelLibrary sending a freshly-imported model straight to Draw.
  const [authoringMode, setAuthoringMode] = useState(initialAuthoringMode || 'table');
  const [focusTableFunctionId, setFocusTableFunctionId] = useState(null);
  // Set when a simulation error names a variable (ExecutePanel's error
  // banner "Go to <kind> ..." link) -- switches to Draw and tells
  // VisualDesigner which node to select/focus. Same one-shot "focus prop +
  // onClear" shape as focusTableFunctionId above, just jumping to Draw
  // instead of Define.
  const [focusVariableId, setFocusVariableId] = useState(null);
  const [loading, setLoading]       = useState(true);
  const [loadError, setLoadError]   = useState(null);
  const [saving, setSaving]         = useState(false);
  const [editingName, setEditingName] = useState(false);
  const [tempName, setTempName]     = useState('');

  // Simulation result — produced by Run/Sensitivity/Scenarios sub-tabs.
  // Consumed by Draw (for editor reference) and Run's Diagram view.
  const [simulationResult, setSimulationResult] = useState(null);

  const historyHook = useModelHistory(null);

  useEffect(() => {
    setLoading(true);
    getModel(modelId).then(({ data, error }) => {
      if (error || !data) { setLoadError('Failed to load model.'); setLoading(false); return; }
      const fullModel = { ...data.model_json, id: data.id, name: data.name, description: data.description, is_public: data.is_public, is_locked: data.is_locked };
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

  function handleModelChange(updated) {
    if (model?.is_locked) return;
    historyHook.pushChange(updated);
  }

  // "Go to <kind> ..." link in ExecutePanel's error banner — jump to Draw
  // and tell VisualDesigner which node to select/focus.
  function handleFocusVariable(variableId) {
    setFocusVariableId(variableId);
    setAuthoringMode('visual');
    setActiveView('model');
  }

  async function handleSave() {
    if (!isDirty || !model || model.is_locked) return;
    setSaving(true);
    const { id, name, description, is_public, is_locked, ...model_json } = model;
    await updateModel(modelId, { model_json, name, description, is_public });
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

  function handleExportJson() {
    if (!model) return;
    // Strip the same row-level fields handleSave keeps out of model_json —
    // they're this DB row's own metadata (id, visibility, lock state), not
    // part of the model itself. Left in, re-importing the file would carry
    // the OLD model's id/is_public/is_locked as ordinary-looking (but
    // meaningless once re-imported) top-level fields, which a user
    // hand-editing the exported JSON could easily misread as significant.
    const { id, is_public, is_locked, ...exportable } = model;
    const badPaths = findNonFiniteNumbers(exportable);
    if (badPaths.length > 0) {
      window.alert(
        `Can't export — the following field(s) have an invalid number (NaN or Infinity), which would silently turn into null:\n\n` +
        badPaths.join('\n') +
        `\n\nFix them first, then export again.`
      );
      return;
    }
    const json = JSON.stringify(exportable, null, 2);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(model.name || 'model').replace(/[^a-z0-9]+/gi, '_').toLowerCase()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleNameBlur() {
    setEditingName(false);
    if (tempName.trim() && model && !model.is_locked && tempName !== model.name) {
      const updated = { ...model, name: tempName.trim() };
      historyHook.pushChange(updated);
      await updateModel(modelId, { name: tempName.trim() });
      setSavedModel(prev => prev ? { ...prev, name: tempName.trim() } : prev);
    }
  }

  const { errors: validationErrors, warnings: validationWarnings } = model ? validateModel(model) : { errors: [], warnings: [] };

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
    { key: 'overview', label: 'Overview' },
    { key: 'model',    label: 'Design',   badge: validationErrors.length },
    { key: 'execute',  label: 'Run' },
    { key: 'history',  label: 'Results' },
    { key: 'access',   label: 'Access & Sharing' },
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
        React.createElement('span', { style: { fontWeight: t.fontWeight.bold, fontSize: t.fontSize.xl, color: d.accent, letterSpacing: '-0.02em' } }, 'Loop'),
      ),
      React.createElement(TopBarActions, {
        userEmail, userId, isAdmin, onSignOut, currentView: 'model',
        // Help Assistant's tab vocabulary (draw/define/describe/interview/run)
        // is coarser than this app's own state: activeView only distinguishes
        // Design from Run/Results/Access/Versions, and authoringMode only
        // applies within Design. Sensitivity/Scenarios/AI Insights (their own
        // local state inside ExecuteShell.jsx) all collapse to 'run' here
        // rather than lifting that state up just for this.
        currentTab: activeView === 'model'
          ? (authoringMode === 'forms' ? 'define' : authoringMode === 'visual' ? 'draw' : authoringMode === 'ai' ? 'describe' : authoringMode === 'table' ? 'table' : 'interview')
          : activeView === 'execute' ? 'run' : null,
      }),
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
            style: { fontWeight: t.fontWeight.bold, fontSize: t.fontSize.lg, background: d.inputBg, border: `1px solid ${d.accent}`, borderRadius: t.radius.sm, padding: '2px 8px', color: d.text, minWidth: isMobile ? '100px' : '200px', flexShrink: 0 },
          })
        : React.createElement('span', {
            onClick: () => { if (model.is_locked) return; setTempName(model.name); setEditingName(true); },
            style: { fontWeight: t.fontWeight.bold, fontSize: t.fontSize.lg, cursor: model.is_locked ? 'default' : 'text', color: d.text, whiteSpace: 'nowrap', flexShrink: 0, overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: isMobile ? '120px' : 'none' },
          }, model.name),

      React.createElement('span', {
        style: {
          fontSize: t.fontSize.xs, fontWeight: t.fontWeight.semibold, letterSpacing: '0.06em', textTransform: 'uppercase',
          color: d.accent, border: `1px solid ${d.accent}`, borderRadius: t.radius.sm, padding: '2px 8px', flexShrink: 0,
        },
      }, model.is_public ? 'Public' : 'Private'),

      model.is_locked && React.createElement('span', {
        title: 'This model is locked — edits are disabled until it is unlocked from the library.',
        style: {
          fontSize: t.fontSize.xs, fontWeight: t.fontWeight.semibold, letterSpacing: '0.06em', textTransform: 'uppercase',
          color: d.warning, border: `1px solid ${d.warning}`, borderRadius: t.radius.sm, padding: '2px 8px', flexShrink: 0,
          display: 'inline-flex', alignItems: 'center', gap: '4px',
        },
      }, React.createElement(IconLock, { size: 11 }), 'Locked'),

      isDirty && React.createElement('span', { title: 'Unsaved changes', style: { width: '7px', height: '7px', borderRadius: '50%', background: d.warning, flexShrink: 0 } }),

      // Mobile: Save is the one action people reach for constantly (every
      // edit dirties the model) and used to be buried a tap deep inside the
      // ⋮ menu alongside Undo/Redo/Export XMILE — pull it out as its own
      // always-visible button, matching desktop's layout below. Undo/Redo
      // are just as essential on a phone (no Ctrl+Z) and were the menu's
      // only remaining contents after Export XMILE moved to Access &
      // Sharing, so they come out beside Save too and the ⋮ menu is gone
      // entirely.
      isMobile
        ? React.createElement(React.Fragment, null,
            activeView === 'model' && React.createElement('div', { style: { display: 'flex', gap: '6px', alignItems: 'center', flexShrink: 0 } },
              React.createElement('button', {
                onClick: historyHook.undo, disabled: !historyHook.canUndo, title: 'Undo (Ctrl+Z)', 'aria-label': 'Undo',
                style: { background: 'none', border: `1px solid ${d.border}`, borderRadius: t.radius.sm, padding: '7px 10px', minHeight: '36px', cursor: historyHook.canUndo ? 'pointer' : 'default', opacity: historyHook.canUndo ? 1 : 0.3, fontSize: '13px', color: d.textMuted },
              }, '↩'),
              React.createElement('button', {
                onClick: historyHook.redo, disabled: !historyHook.canRedo, title: 'Redo (Ctrl+Y)', 'aria-label': 'Redo',
                style: { background: 'none', border: `1px solid ${d.border}`, borderRadius: t.radius.sm, padding: '7px 10px', minHeight: '36px', cursor: historyHook.canRedo ? 'pointer' : 'default', opacity: historyHook.canRedo ? 1 : 0.3, fontSize: '13px', color: d.textMuted },
              }, '↪'),
            ),
            React.createElement('button', {
              onClick: handleSave, disabled: !isDirty || saving,
              style: { padding: '7px 12px', minHeight: '36px', background: isDirty ? d.accent : 'transparent', color: isDirty ? d.accentText : d.textMuted, border: `1px solid ${isDirty ? d.accent : d.border}`, borderRadius: t.radius.md, cursor: isDirty ? 'pointer' : 'default', fontSize: t.fontSize.sm, fontWeight: t.fontWeight.bold, whiteSpace: 'nowrap', flexShrink: 0 },
            }, saving ? 'Saving…' : 'Save'),
          )
        : React.createElement('div', { style: { display: 'flex', gap: t.space.sm, alignItems: 'center', marginLeft: 'auto', flexShrink: 0 } },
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
              onClick: handleSave, disabled: !isDirty || saving,
              style: { padding: '7px 14px', minHeight: '36px', background: isDirty ? d.accent : 'transparent', color: isDirty ? d.accentText : d.textMuted, border: `1px solid ${isDirty ? d.accent : d.border}`, borderRadius: t.radius.md, cursor: isDirty ? 'pointer' : 'default', fontSize: t.fontSize.sm, fontWeight: t.fontWeight.bold, whiteSpace: 'nowrap' },
            }, saving ? 'Saving…' : 'Save'),
          ),
    ),

    // ── Validation banner — visible on every tab, not just Define, so a
    // model with broken equations/references is never silently opened
    // without the user seeing why it can't run. Superseded FormsEditor's
    // own copy of this same banner (removed there to avoid showing it
    // twice on the Define sub-tab). ─────────────────────────────────────
    (validationErrors.length > 0 || validationWarnings.length > 0) && React.createElement('div', {
      style: { padding: `${t.space.xs} ${t.space.lg}`, flexShrink: 0 },
    },
      React.createElement(ValidationPanel, {
        errors: validationErrors, warnings: validationWarnings,
        getItemLink: msg => findValidationMessageVariable(model, msg)?.id ?? null,
        onGoTo: handleFocusVariable,
      }),
    ),

    // ── Row 3: pill-style view tabs ──────────────────────────────────────
    React.createElement('div', {
      style: { display: 'flex', gap: isMobile ? t.space.xs : t.space.sm, padding: `${t.space.sm} ${t.space.lg}`, background: d.surfaceAlt, borderBottom: `1px solid ${d.border}`, flexShrink: 0, overflowX: 'auto', WebkitOverflowScrolling: 'touch' },
    },
      ...TABS.map(tb => React.createElement(PillTab, {
        key: tb.key, label: tb.label, badge: tb.badge, isMobile,
        active: activeView === tb.key, onClick: () => setActiveView(tb.key),
      })),
    ),

    // ── Authoring-mode sub-tabs (only in Design view) ──────────────────────
    activeView === 'model' && React.createElement('div', {
      style: { display: 'flex', background: d.surfaceAlt, borderBottom: `1px solid ${d.border}`, paddingLeft: t.space.lg, flexShrink: 0, overflowX: 'auto', WebkitOverflowScrolling: 'touch' },
    },
      ...['table', 'visual', 'forms', 'ai', 'interview'].map(mode =>
        React.createElement('button', {
          key: mode, onClick: () => setAuthoringMode(mode),
          style: {
            padding: isMobile ? '7px 10px' : '7px 16px', border: 'none', background: 'none', cursor: 'pointer',
            fontSize: t.fontSize.sm, whiteSpace: 'nowrap', flexShrink: 0,
            fontWeight: authoringMode === mode ? t.fontWeight.semibold : t.fontWeight.normal,
            color: authoringMode === mode ? d.accent : d.textMuted,
            borderBottom: authoringMode === mode ? `2px solid ${d.accent}` : '2px solid transparent',
            marginBottom: '-1px',
          },
        }, mode === 'table' ? 'Table' : mode === 'forms' ? 'Define' : mode === 'visual' ? 'Draw' : mode === 'ai' ? 'Describe' : 'Interview'),
      ),
    ),

    // R11: these five sub-tabs all edit the SAME model with no stated
    // relationship between them — worth being explicit about once, rather
    // than leaving a first-time user to infer it. Shown at most once ever
    // (DismissibleHint's localStorage bookkeeping), any device/tab.
    // Tab label is "Define" (see the ['table','visual','forms','ai','interview']
    // map below) — the copy used to say "Forms", the internal authoringMode
    // key, not what's actually printed on the tab. Also no longer calls
    // both AI tabs "from scratch": Describe greets with a summary of the
    // current model and is explicitly built for editing it (AIDesigner.jsx),
    // only Interview is a from-scratch guided elicitation.
    activeView === 'model' && React.createElement(DismissibleHint, { storageKey: 'tabsExplainedV2' },
      'Table, Draw, and Define all edit the same model — pick whichever fits the task. Describe drafts or edits the model from a plain-language description; Interview is a guided Q&A for building structure from scratch when you don\'t know it yet.',
    ),

    // R6: Draw's node sizes are fixed regardless of viewport, so a
    // model with more than a handful of variables means heavy pan/zoom on
    // a phone-width screen — Table (this app's default landing tab) is the
    // better phone-first authoring surface for that. Gated to isMobile so
    // it never shows on a tablet/desktop where Draw is comfortable, and to
    // authoringMode === 'visual' so it only appears when actually relevant,
    // not burning its one-time showing on a session that never opens Draw.
    activeView === 'model' && authoringMode === 'visual' && isMobile && React.createElement(DismissibleHint, { storageKey: 'drawOnPhoneTable' },
      'Draw works well for viewing structure on a small screen — for heavy editing, Table is usually faster here.',
    ),

    // ── Content area ───────────────────────────────────────────────────────
    React.createElement('div', { style: { flex: 1, overflow: 'hidden', display: 'flex', flexDirection: 'column', minHeight: 0 } },
      activeView === 'overview' && React.createElement(OverviewTab, { model, onChange: handleModelChange }),
      activeView === 'model' && authoringMode === 'table'  && React.createElement(TableTab, { model, onChange: handleModelChange }),
      activeView === 'model' && authoringMode === 'forms'  && React.createElement(FormsEditor, {
        model, onChange: handleModelChange,
        focusTableFunctionId, onClearFocus: () => setFocusTableFunctionId(null),
      }),
      activeView === 'model' && authoringMode === 'visual' && React.createElement('div', { style: { flex: 1, minHeight: 0 } },
        React.createElement(VisualDesigner, {
          model, onChange: handleModelChange,
          historyRestoreToken: historyHook.restoreToken,
          onSwitchToForms: (id) => { setFocusTableFunctionId(id); setAuthoringMode('forms'); },
          focusVariableId, onClearFocusVariable: () => setFocusVariableId(null),
        }),
      ),
      activeView === 'model' && authoringMode === 'ai'     && React.createElement(AIDesigner, { model, onChange: handleModelChange, userId }),
      activeView === 'model' && authoringMode === 'interview' && React.createElement(InterviewDesigner, { model, onChange: handleModelChange, userId, modelId }),
      activeView === 'execute' && React.createElement(ExecuteShell, {
        model, modelId, validationErrors, userId, onChange: handleModelChange,
        simulationResult, onResult: setSimulationResult,
        onFocusVariable: handleFocusVariable,
      }),
      activeView === 'history' && React.createElement(ResultsShell, { modelId, model, userId }),
      activeView === 'access' && React.createElement('div', { style: { flex: 1, overflowY: 'auto', overflowX: 'hidden', WebkitOverflowScrolling: 'touch', display: 'flex', justifyContent: 'center' } }, React.createElement('div', { style: { width: '100%', maxWidth: '800px' } }, React.createElement(CollaboratorsPanel, { modelId, userId, model, onChange: handleModelChange, onExportXmile: handleExportXmile, onExportJson: handleExportJson, inline: true }))),
      activeView === 'versions' && React.createElement('div', { style: { flex: 1, overflowY: 'auto', display: 'flex', justifyContent: 'center' } }, React.createElement('div', { style: { width: '100%', maxWidth: '800px' } }, React.createElement(VersionHistoryPanel, { modelId, userId, model, onRestore: handleModelChange }))),
    ),
  );
}
