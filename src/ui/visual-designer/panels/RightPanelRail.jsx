import { useMemo } from 'react';
import t from '../../shared/tokens.js';
import { useTheme } from '../../shared/ThemeContext.jsx';
import { validateModel } from '../../../engine/validator.js';
import { summariseHealth } from './ModelHealthPanel.jsx';
import { labelFor } from '../../../shared/nodeLabels.js';
import CollapseToggle from './CollapseToggle.jsx';

// listKey mirrors InspectorPanel.jsx's own map — kept as a separate literal
// here rather than importing it (InspectorPanel doesn't export it) since
// it's a 5-entry constant, not worth threading a new export through for.
const VARIABLE_LIST_KEY = { stock: 'stocks', flow: 'flows', auxiliary: 'auxiliaries', constant: 'constants', tableFunction: 'tableFunctions' };

// Best-effort short name for whatever's currently selected, for the rail's
// Variable icon tooltip. Variables and sub-models have a real `.name`;
// everything else selectable (causal links, feedback loops, reference
// modes) doesn't carry a short display name of its own, so those fall back
// to their kind label (labelFor('feedbackLoop') etc.) — "something is
// selected" beats no tooltip at all.
function selectedName(model, selectedId, selectedType) {
  if (!selectedId || !selectedType) return null;
  const listKey = VARIABLE_LIST_KEY[selectedType];
  if (listKey) return (model[listKey] || []).find(v => v.id === selectedId)?.name || null;
  if (selectedType === 'sector') return (model.subModels || model.sectors || []).find(s => s.id === selectedId)?.name || null;
  return labelFor(selectedType) || null;
}

// Collapsed ~44px rail — what RightPanel.jsx becomes once the user
// collapses it (Step 3, design-panel-consolidation sprint). Just the
// expand chevron plus one icon button per scope; clicking a scope icon
// expands the panel straight into THAT scope (not whichever was last
// active — see VisualDesigner.jsx's onExpand wiring). The Model icon
// carries the same warning-count badge ModelTab's Health section shows
// (same validateModel/summariseHealth call as ModelTab.jsx — see that
// file's comment on why this is a deliberately separate computation
// instance). The Variable icon's tooltip mirrors the current selection so
// a collapsed rail still answers "what's selected" without expanding —
// selecting a node while collapsed only ever updates this tooltip/badge,
// never forces the panel open (see VisualDesigner.jsx's select()).
export default function RightPanelRail({ model, selectedId, selectedType, scope, onExpand }) {
  const { C: d } = useTheme();

  const validation = useMemo(() => validateModel(model), [model]);
  const { errors, warningCount } = summariseHealth(validation);
  const healthTone = errors.length > 0 ? 'danger' : warningCount > 0 ? 'warning' : null;

  const varName = selectedName(model, selectedId, selectedType);

  function iconStyle(active) {
    return {
      width: '36px', height: '36px', display: 'flex', alignItems: 'center', justifyContent: 'center',
      position: 'relative', background: active ? d.surfaceAlt : 'none',
      border: `1px solid ${active ? d.accent : d.border}`, borderRadius: t.radius.md,
      color: active ? d.accent : d.textMuted, fontSize: t.fontSize.sm, fontWeight: t.fontWeight.bold,
      cursor: 'pointer', flexShrink: 0,
    };
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: t.space.sm, padding: `${t.space.sm} 0` }}>
      <CollapseToggle open={false} onClick={() => onExpand(scope)} label="Expand panel" icon="‹" />
      <button
        onClick={() => onExpand('model')}
        title={warningCount > 0 ? `Model (${warningCount} warning${warningCount === 1 ? '' : 's'})` : 'Model'}
        aria-label={warningCount > 0 ? `Model, ${warningCount} warning${warningCount === 1 ? '' : 's'}` : 'Model'}
        aria-pressed={scope === 'model'} style={iconStyle(scope === 'model')}
      >
        M
        {healthTone && (
          <span style={{
            position: 'absolute', top: '-6px', right: '-6px', minWidth: '16px', height: '16px', padding: '0 3px',
            borderRadius: t.radius.full, background: d[healthTone], color: d.surface || '#fff',
            fontSize: '10px', fontWeight: t.fontWeight.bold, display: 'flex', alignItems: 'center', justifyContent: 'center', lineHeight: 1,
          }}>{warningCount > 99 ? '99+' : warningCount}</span>
        )}
      </button>
      <button
        onClick={() => onExpand('variable')}
        title={varName ? `Variable: ${varName}` : 'Variable'}
        aria-label={varName ? `Variable: ${varName}` : 'Variable'}
        aria-pressed={scope === 'variable'} style={iconStyle(scope === 'variable')}
      >
        V
      </button>
    </div>
  );
}
