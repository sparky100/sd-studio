import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import FocusedDependencyView from './FocusedDependencyView.jsx';
import InspectorPanel from './InspectorPanel.jsx';
import { useTheme } from '../shared/ThemeContext.jsx';
import { useMediaQuery } from '../shared/useMediaQuery.js';
import t from '../shared/tokens.js';

export default function RelationshipFocus({ model, onChange, linkId, variableId, variableKind, subModelId, onClose, returnFocus, renderFormulaEditor, returnLabel }) {
  const { C: palette } = useTheme();
  const isMobile = useMediaQuery(`(max-width: ${t.breakpoints.mobile}px)`);
  const dialog = useRef(null);
  const link = (model.causalLinks || []).find(item => item.id === linkId);
  const [targetId, setTargetId] = useState(subModelId || variableId || link?.toId);
  const [selection, setSelection] = useState({ id: subModelId || variableId || linkId, kind: subModelId ? 'subModel' : variableKind || 'causalLink' });
  const [formula, setFormula] = useState(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    dialog.current?.showModal?.();
    setReady(true);
    return () => returnFocus?.focus({ preventScroll: true });
  }, [returnFocus]);
  const buttonStyle = { minHeight: 44, padding: '6px 12px', background: palette.surfaceAlt, color: palette.text,
    border: `1px solid ${palette.border}`, borderRadius: t.radius.sm, cursor: 'pointer' };
  return createPortal(
    <dialog ref={dialog} aria-label={returnLabel ? 'Model panel Focus' : 'Relationship Focus'} onCancel={event => { event.preventDefault(); onClose(); }}
      onKeyDown={event => event.stopPropagation()}
      style={{ position: 'fixed', inset: 0, margin: 0, padding: 0, width: '100vw', height: '100dvh', maxWidth: 'none', maxHeight: 'none',
        border: 'none', background: palette.bg, color: palette.text }}>
      <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', padding: 8, borderBottom: `1px solid ${palette.border}` }}>
          <strong style={{ flex: 1 }}>{subModelId ? `Focus · ${(model.subModels || []).find(item => item.id === subModelId)?.name || 'Sub-model'}` : 'Focus'}</strong>
          {formula && <button type="button" style={buttonStyle} onClick={() => setFormula(null)}>Back to Focus</button>}
          <button type="button" style={buttonStyle} onClick={onClose}>{returnLabel || 'Close Focus'}</button>
        </div>
        <div style={{ flex: 1, minHeight: 0, display: formula ? 'none' : 'flex', flexDirection: isMobile ? 'column' : 'row' }}>
          <div style={{ flex: 1, minHeight: 0, position: 'relative', display: variableKind === 'referenceMode' ? 'none' : undefined }}>
            {ready && <FocusedDependencyView model={model} targetId={targetId} subModelId={subModelId} selectedId={selection.id} palette={palette}
              onSelect={(id, kind) => setSelection({ id, kind })} onRefocus={setTargetId} onExit={onClose} />}
          </div>
          <aside aria-label="Focus inspector" style={{ width: isMobile || variableKind === 'referenceMode' ? '100%' : 360, maxHeight: isMobile ? '45%' : undefined, overflowY: 'auto', flexShrink: 0 }}>
            {linkId && <button type="button" style={buttonStyle} onClick={() => setSelection({ id: linkId, kind: 'causalLink' })}>Show relationship details</button>}
            {subModelId && <button type="button" style={buttonStyle} onClick={() => { setTargetId(subModelId); setSelection({ id: subModelId, kind: 'subModel' }); }}>Show sub-model</button>}
            <InspectorPanel model={model} onChange={onChange} selectedId={selection.id} selectedType={selection.kind}
              onSwitchToForms={(id, location) => setFormula({ id, location })}
              onSelect={(id, kind) => setSelection({ id, kind })} isMobile={isMobile} embedded />
          </aside>
        </div>
        {formula && <div style={{ flex: 1, minHeight: 0 }}>
          {renderFormulaEditor?.(formula.id, formula.location)}
        </div>}
      </div>
    </dialog>, document.body,
  );
}
