import { createPortal } from 'react-dom';
import t from '../../shared/tokens.js';
import { useTheme } from '../../shared/ThemeContext.jsx';
import { usePopover } from '../../shared/usePopover.js';
import { IconChevronDown } from '../../shared/Icon.jsx';
import { NODE_LABELS } from '../../../shared/nodeLabels.js';
import { viewPresetLabel } from '../viewPresets.js';

// The canvas "View" menu — the ONE place every display-only setting lives,
// for both the Design canvas and the readOnly Run diagram. It replaced five
// scattered controls (Design/S+F switcher, Sub-models dropdown, Causal links
// and Loop labels toolbar toggles, and the Variable Explorer's tiny per-kind
// show/hide icons), which overlapped (S+F vs. the kind icons), hid the most
// useful filter inside a collapsed panel, and wrapped into a canvas-wide row
// on phones. Nothing here edits the model: every setting is a per-browser,
// per-model view preference (see VisualDesigner's loadViewPrefs).
//
// Diagram: "Full" is the hand-arranged layout filtered by the kind
// checkboxes; "Stocks & flows" is the stock-and-flow backbone on its own,
// separately persisted layout (graph.structureNodes) — so the kind
// checkboxes only apply to Full and are disabled (with a note) otherwise.
// Stocks and Flows are always shown: they're the model's backbone, and
// locking them means the canvas can never be filtered down to nothing.

export const DIAGRAM_LABELS = { full: 'Full', stocksFlows: 'Stocks & flows' };

const KIND_ROWS = [
  { kind: 'stock', locked: true },
  { kind: 'flow', locked: true },
  { kind: 'auxiliary' },
  { kind: 'constant' },
  { kind: 'tableFunction' },
];

export default function ViewMenu({
  structureView, onSelectFull, onSelectStocksFlows,
  visibleTypes, onToggleType,
  showOverlays, showCausalLinks, onToggleCausalLinks, causalLinkCount,
  hasLoops, showLoopLabels, onToggleLoopLabels,
  loopEdgesOnly, onToggleLoopEdgesOnly,
  sectors = [], hiddenSubModelIds, onToggleSubModelHidden, flattenSubModels, onToggleFlattenSubModels, onManageSubModels,
  collapsedSubModelIds = null, onToggleSubModelCollapsed, onCollapseAllSubModels, onExpandAllSubModels,
  hiddenElementCount = 0, onShowHiddenElements,
  onApplyViewPreset = null,
}) {
  const { C: d } = useTheme();
  const { open, setOpen, triggerRef, popoverRef, pos } = usePopover();
  const diagramLabel = structureView ? DIAGRAM_LABELS.stocksFlows : DIAGRAM_LABELS.full;

  const sectionTitle = text => (
    <div style={{ fontSize: t.fontSize.xs, fontWeight: t.fontWeight.semibold, color: d.textMuted, textTransform: 'uppercase', letterSpacing: '0.04em', margin: `${t.space.sm} 6px 4px` }}>{text}</div>
  );
  const divider = <div style={{ borderTop: `1px solid ${d.border}`, margin: `${t.space.xs} 0` }} />;
  const rowStyle = disabled => ({ display: 'flex', alignItems: 'center', gap: '8px', padding: '4px 6px', borderRadius: t.radius.sm, cursor: disabled ? 'default' : 'pointer', opacity: disabled ? 0.55 : 1, minHeight: '28px' });
  const labelText = { fontSize: t.fontSize.sm, color: d.text };
  const segStyle = active => ({
    flex: 1, padding: '6px 8px', minHeight: '32px', border: 'none', cursor: 'pointer',
    background: active ? d.accent : 'transparent', color: active ? d.surface : d.textMuted,
    fontSize: t.fontSize.xs, fontWeight: t.fontWeight.semibold,
  });

  return (
    <>
      <button
        ref={triggerRef}
        onClick={() => setOpen(o => !o)}
        title="View options — what the canvas shows" aria-label={`View: ${diagramLabel}`} aria-haspopup="dialog" aria-expanded={open}
        style={{
          display: 'flex', alignItems: 'center', gap: '6px', padding: '0 12px', minHeight: '36px', flexShrink: 0,
          background: open ? d.surfaceHover : d.surfaceAlt, border: `1px solid ${d.border}`, borderRadius: t.radius.md,
          color: d.text, cursor: 'pointer', boxShadow: t.shadow.sm, fontSize: t.fontSize.xs, fontWeight: t.fontWeight.semibold,
          whiteSpace: 'nowrap',
        }}
      >
        <span>View</span>
        <span style={{ color: d.accent }}>{diagramLabel}</span>
        <IconChevronDown size={12} />
      </button>

      {open && createPortal(
        <div
          ref={popoverRef} role="dialog" aria-label="View options"
          style={{
            position: 'fixed', top: `${pos.top}px`, left: `${pos.left}px`,
            width: 'min(280px, 90vw)', boxSizing: 'border-box', maxHeight: '75vh', overflowY: 'auto',
            background: d.surfaceAlt, border: `1px solid ${d.border}`, borderRadius: t.radius.md,
            boxShadow: t.shadow.lg, zIndex: t.zIndex.modal, opacity: pos.visible ? 1 : 0,
            padding: t.space.sm,
          }}
          // A click inside must not bubble to a document-level listener
          // (e.g. the canvas's onPaneClick) and be mistaken for one.
          onClick={e => e.stopPropagation()}
        >
          {onApplyViewPreset && (
            <>
              {sectionTitle('Views')}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '2px', padding: '0 2px' }}>
                {[
                  { preset: 'everything' },
                  { preset: 'stocksFlows' },
                  ...sectors.map(sm => ({ preset: 'oneSubModel', subModelId: sm.id, name: sm.name })),
                ].map(item => (
                  <button
                    key={item.preset + (item.subModelId || '')}
                    onClick={() => { onApplyViewPreset(item.preset, item.subModelId); setOpen(false); }}
                    style={{ textAlign: 'left', padding: '6px', minHeight: '28px', background: 'transparent', border: 'none', borderRadius: t.radius.sm, cursor: 'pointer', color: d.text, fontSize: t.fontSize.sm }}
                  >
                    {viewPresetLabel(item.preset, item.name)}
                  </button>
                ))}
              </div>
              {divider}
            </>
          )}
          {sectionTitle('Diagram')}
          <div role="group" aria-label="Diagram" style={{ display: 'flex', border: `1px solid ${d.border}`, borderRadius: t.radius.md, overflow: 'hidden', margin: '0 6px' }}>
            <button onClick={onSelectFull} aria-pressed={!structureView} title="Full diagram — your layout, with the kinds ticked below" style={segStyle(!structureView)}>{DIAGRAM_LABELS.full}</button>
            <button onClick={onSelectStocksFlows} aria-pressed={structureView} title="Stocks & flows only, on their own separate layout" style={segStyle(structureView)}>{DIAGRAM_LABELS.stocksFlows}</button>
          </div>

          {sectionTitle('Show on canvas')}
          {KIND_ROWS.map(({ kind, locked }) => {
            const disabled = locked || structureView || !onToggleType;
            const checked = locked || (!structureView && visibleTypes.has(kind));
            return (
              <label key={kind} style={rowStyle(disabled)} title={locked ? `${NODE_LABELS[kind].plural} are always shown` : undefined}>
                <input type="checkbox" checked={checked} disabled={disabled} onChange={() => onToggleType(kind)} />
                <span style={labelText}>{NODE_LABELS[kind].plural}</span>
                {locked && <span style={{ fontSize: t.fontSize.xs, color: d.textMuted, marginLeft: 'auto' }}>always</span>}
              </label>
            );
          })}
          {structureView && (
            <div style={{ fontSize: t.fontSize.xs, color: d.textMuted, padding: '2px 6px 4px' }}>
              The Stocks &amp; flows diagram shows only stocks and flows. Switch to Full to show other kinds.
            </div>
          )}
          {hiddenElementCount > 0 && onShowHiddenElements && (
            <div style={{ ...rowStyle(false), cursor: 'default' }} title="Elements you hid one at a time (right-click → Hide from canvas, or the eye in the Variable Explorer)">
              <span style={{ ...labelText, flex: 1 }}>{hiddenElementCount} hidden individually</span>
              <button
                onClick={onShowHiddenElements}
                style={{ background: 'none', border: 'none', padding: '2px 4px', color: d.accent, fontSize: t.fontSize.sm, cursor: 'pointer' }}
              >Show all</button>
            </div>
          )}

          {showOverlays && (
            <>
              {divider}
              {sectionTitle('Overlays')}
              <label style={rowStyle(false)}>
                <input type="checkbox" checked={showCausalLinks} onChange={e => onToggleCausalLinks(e.target.checked)} />
                <span style={labelText}>Causal links</span>
                {causalLinkCount > 0 && <span style={{ fontSize: t.fontSize.xs, color: d.textMuted, marginLeft: 'auto' }}>{causalLinkCount}</span>}
              </label>
              {hasLoops && (
                <label style={rowStyle(false)} title="R/B loop markers on the canvas">
                  <input type="checkbox" checked={showLoopLabels} onChange={e => onToggleLoopLabels(e.target.checked)} />
                  <span style={labelText}>Loop labels (R/B)</span>
                </label>
              )}
              {hasLoops && showCausalLinks && (
                <label style={rowStyle(false)} title="Hide causal links that lie on no feedback loop">
                  <input type="checkbox" checked={!!loopEdgesOnly} onChange={e => onToggleLoopEdgesOnly?.(e.target.checked)} />
                  <span style={labelText}>Loop links only</span>
                </label>
              )}
            </>
          )}

          {sectors.length > 0 && (
            <>
              {divider}
              {sectionTitle('Sub-models')}
              {sectors.map(sm => {
                const collapsed = !!collapsedSubModelIds?.has(sm.id);
                const foldDisabled = flattenSubModels || !onToggleSubModelCollapsed;
                return (
                  <div key={sm.id} style={rowStyle(false)}>
                    <label style={{ display: 'flex', alignItems: 'center', gap: '8px', flex: 1, minWidth: 0, cursor: 'pointer' }}>
                      <input type="checkbox" checked={!hiddenSubModelIds.has(sm.id)} onChange={() => onToggleSubModelHidden(sm.id)} />
                      <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: sm.color, flexShrink: 0 }} />
                      <span style={{ ...labelText, flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{sm.name}</span>
                    </label>
                    <button
                      onClick={() => onToggleSubModelCollapsed?.(sm.id)}
                      disabled={foldDisabled}
                      aria-label={`${collapsed ? 'Expand' : 'Collapse'} ${sm.name}`}
                      title={flattenSubModels
                        ? 'Flatten sub-models expands them all — turn Flatten off first'
                        : collapsed ? 'Expand this sub-model' : 'Collapse this sub-model'}
                      style={{
                        background: 'none', border: 'none', padding: '0 4px', flexShrink: 0, cursor: foldDisabled ? 'default' : 'pointer',
                        color: d.textMuted, fontSize: t.fontSize.xs, opacity: foldDisabled ? 0.55 : 1, lineHeight: 1,
                      }}
                    >{collapsed ? '▸' : '▾'}</button>
                  </div>
                );
              })}
              {onCollapseAllSubModels && onExpandAllSubModels && (
                <div style={{ display: 'flex', gap: '6px', margin: '4px 6px 2px' }}>
                  <button
                    onClick={onCollapseAllSubModels}
                    disabled={flattenSubModels}
                    title={flattenSubModels ? 'Flatten sub-models expands them all — turn Flatten off first' : 'Fold every sub-model into its collapsed box'}
                    style={{
                      flex: 1, padding: '4px 6px', background: 'none', border: `1px solid ${d.border}`, borderRadius: t.radius.sm,
                      color: flattenSubModels ? d.textMuted : d.text, fontSize: t.fontSize.xs, cursor: flattenSubModels ? 'default' : 'pointer',
                      opacity: flattenSubModels ? 0.55 : 1,
                    }}
                  >Collapse all</button>
                  <button
                    onClick={onExpandAllSubModels}
                    disabled={flattenSubModels}
                    title={flattenSubModels ? 'Already expanded — Flatten shows every sub-model flat' : 'Open every sub-model box'}
                    style={{
                      flex: 1, padding: '4px 6px', background: 'none', border: `1px solid ${d.border}`, borderRadius: t.radius.sm,
                      color: flattenSubModels ? d.textMuted : d.text, fontSize: t.fontSize.xs, cursor: flattenSubModels ? 'default' : 'pointer',
                      opacity: flattenSubModels ? 0.55 : 1,
                    }}
                  >Expand all</button>
                </div>
              )}
              <label
                style={rowStyle(false)}
                title="Expand every sub-model and hide its colored container — members render flat on the canvas. Turning this off restores the colored boxes and each sub-model's own fold state."
              >
                <input type="checkbox" checked={flattenSubModels} onChange={e => onToggleFlattenSubModels(e.target.checked)} />
                <span style={labelText}>Flatten sub-models</span>
              </label>
              {onManageSubModels && (
                <button
                  onClick={() => { onManageSubModels(); setOpen(false); }}
                  style={{ width: '100%', textAlign: 'left', padding: '4px 6px', background: 'none', border: 'none', color: d.accent, fontSize: t.fontSize.sm, cursor: 'pointer' }}
                >Manage sub-models…</button>
              )}
            </>
          )}
        </div>,
        document.body,
      )}
    </>
  );
}
