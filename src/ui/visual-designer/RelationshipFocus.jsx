import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import FocusedDependencyView from './FocusedDependencyView.jsx';
import InspectorPanel from './InspectorPanel.jsx';
import { useTheme } from '../shared/ThemeContext.jsx';
import { useMediaQuery } from '../shared/useMediaQuery.js';
import t from '../shared/tokens.js';

export default function RelationshipFocus({ model, onChange, linkId, variableId, variableKind, subModelId, onClose, returnFocus, renderFormulaEditor, returnLabel, onShowOnCanvas, onShowInExplorer }) {
  const { C: palette } = useTheme();
  const isMobile = useMediaQuery(`(max-width: ${t.breakpoints.mobile}px)`);
  const dialog = useRef(null);
  const link = (model.causalLinks || []).find(item => item.id === linkId);
  const [targetId, setTargetId] = useState(subModelId || variableId || link?.toId);
  const [selection, setSelection] = useState({ id: subModelId || variableId || linkId, kind: subModelId ? 'subModel' : variableKind || 'causalLink' });
  const [formula, setFormula] = useState(null);
  // What "Locate on canvas" opens: whatever is selected in Focus, or for a
  // selected link its target variable (links have no canvas node to centre).
  const selectedLink = selection.kind === 'causalLink' ? (model.causalLinks || []).find(item => item.id === selection.id) : null;
  const canvasTarget = selectedLink
    ? { id: selectedLink.toId, kind: [['stocks', 'stock'], ['flows', 'flow'], ['auxiliaries', 'auxiliary'], ['constants', 'constant'], ['tableFunctions', 'tableFunction']]
        .find(([key]) => (model[key] || []).some(item => item.id === selectedLink.toId))?.[1] }
    : selection.kind === 'referenceMode' ? null : selection.id ? selection : null;
  const explorerTarget = canvasTarget && ['stock', 'flow', 'auxiliary', 'constant', 'tableFunction'].includes(canvasTarget.kind)
    ? canvasTarget : null;
  const [ready, setReady] = useState(false);
  const mainRef = useRef(null);

  // Horizontally resizable inspector (desktop/tablet only), mirroring the
  // Design canvas right panel so long equations and dropdowns don't overflow.
  const INSPECTOR_WIDTH_MIN = 300;
  const INSPECTOR_WIDTH_DEFAULT = 360;
  const [inspectorWidth, setInspectorWidth] = useState(() => {
    try {
      const saved = Number(localStorage.getItem('sd.focusInspectorWidth'));
      if (saved >= INSPECTOR_WIDTH_MIN) return saved;
    } catch { /* ignore */ }
    return INSPECTOR_WIDTH_DEFAULT;
  });
  const [resizing, setResizing] = useState(false);
  const dragRef = useRef(null);
  const inspectorWidthMax = useCallback(() => {
    const width = mainRef.current?.clientWidth || window.innerWidth;
    return Math.max(INSPECTOR_WIDTH_MIN, Math.round(width * 0.5));
  }, []);
  const onResizeMove = useCallback((e) => {
    const r = dragRef.current;
    if (!r) return;
    const next = Math.min(inspectorWidthMax(), Math.max(INSPECTOR_WIDTH_MIN, r.startWidth + (r.startX - e.clientX)));
    setInspectorWidth(next);
  }, [inspectorWidthMax]);
  const onResizeEnd = useCallback(() => {
    if (!dragRef.current) return;
    dragRef.current = null;
    setResizing(false);
    window.removeEventListener('pointermove', onResizeMove);
    window.removeEventListener('pointerup', onResizeEnd);
    window.removeEventListener('pointercancel', onResizeEnd);
    setInspectorWidth(w => { try { localStorage.setItem('sd.focusInspectorWidth', String(w)); } catch { /* ignore */ } return w; });
  }, [onResizeMove]);
  function onResizeStart(e) {
    e.preventDefault();
    dragRef.current = { startX: e.clientX, startWidth: inspectorWidth };
    setResizing(true);
    window.addEventListener('pointermove', onResizeMove);
    window.addEventListener('pointerup', onResizeEnd);
    window.addEventListener('pointercancel', onResizeEnd);
  }
  useEffect(() => () => {
    window.removeEventListener('pointermove', onResizeMove);
    window.removeEventListener('pointerup', onResizeEnd);
    window.removeEventListener('pointercancel', onResizeEnd);
  }, [onResizeMove, onResizeEnd]);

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
          {onShowOnCanvas && canvasTarget && (
            <button type="button" style={buttonStyle} onClick={() => onShowOnCanvas(canvasTarget.id, canvasTarget.kind)}>Locate on canvas</button>
          )}
          {onShowInExplorer && explorerTarget && (
            <button type="button" style={buttonStyle} onClick={() => onShowInExplorer(explorerTarget.id, explorerTarget.kind)}>Show in Explorer</button>
          )}
          <button type="button" style={buttonStyle} onClick={onClose}>{returnLabel || 'Close Focus'}</button>
        </div>
        <div ref={mainRef} style={{ flex: 1, minHeight: 0, display: formula ? 'none' : 'flex', flexDirection: isMobile ? 'column' : 'row' }}>
          <div style={{ flex: 1, minHeight: 0, position: 'relative', display: variableKind === 'referenceMode' ? 'none' : undefined }}>
            {ready && <FocusedDependencyView model={model} targetId={targetId} subModelId={subModelId} selectedId={selection.id} palette={palette}
              onSelect={(id, kind) => setSelection({ id, kind })} onRefocus={setTargetId} onExit={onClose} />}
          </div>
          <aside aria-label="Focus inspector" style={{
            width: isMobile || variableKind === 'referenceMode' ? '100%' : inspectorWidth,
            maxHeight: isMobile ? '45%' : undefined,
            height: isMobile || variableKind === 'referenceMode' ? undefined : '100%',
            overflow: 'hidden',
            flexShrink: 0,
            borderLeft: isMobile || variableKind === 'referenceMode' ? 'none' : `1px solid ${palette.border}`,
            background: palette.surfaceAlt,
            position: 'relative',
            transition: resizing ? 'none' : 'width 0.15s',
          }}>
            {!isMobile && variableKind !== 'referenceMode' && (
              <div
                onPointerDown={onResizeStart}
                role="separator"
                aria-orientation="vertical"
                aria-label="Resize inspector panel"
                tabIndex={0}
                title="Drag to resize"
                style={{ position: 'absolute', left: '-2px', top: 0, bottom: 0, width: '10px', cursor: 'col-resize', zIndex: 5, touchAction: 'none' }}
              />
            )}
            <div style={{ width: '100%', height: '100%', overflowY: 'auto' }}>
              {linkId && <button type="button" style={buttonStyle} onClick={() => setSelection({ id: linkId, kind: 'causalLink' })}>Show relationship details</button>}
              {subModelId && <button type="button" style={buttonStyle} onClick={() => { setTargetId(subModelId); setSelection({ id: subModelId, kind: 'subModel' }); }}>Show sub-model</button>}
              <InspectorPanel model={model} onChange={onChange} selectedId={selection.id} selectedType={selection.kind}
                onSwitchToForms={(id, location) => setFormula({ id, location })}
                onSelect={(id, kind) => setSelection({ id, kind })} isMobile={isMobile} embedded />
            </div>
          </aside>
        </div>
        {formula && <div style={{ flex: 1, minHeight: 0 }}>
          {renderFormulaEditor?.(formula.id, formula.location)}
        </div>}
      </div>
    </dialog>, document.body,
  );
}
