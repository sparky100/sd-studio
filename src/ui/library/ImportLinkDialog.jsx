import { useEffect, useRef, useState } from 'react';
import t from '../shared/tokens.js';
import { useTheme } from '../shared/ThemeContext.jsx';

// The preview for a model opened from an AI app ("open in Loop" link,
// src/shared/importLink.js). With `target` (the model the file was exported
// from, which this user may edit) it offers to update that model; otherwise
// it saves a new one, like Import JSON.
//
// `model`: the imported model JSON. `errors`/`warnings`: its validation.
// `targetId`: the model the link names. `target`: that model, or null.
// `targetReason`: why there is no target ('missing' | 'readonly' | null).
// `checkingTarget`: true while the target is being looked up.
// `onUpdate()` / `onSaveNew()`: async; the dialog shows a failure inline.
export default function ImportLinkDialog({ model, errors = [], warnings = [], targetId = null, target = null, targetReason = null, checkingTarget = false, onUpdate, onSaveNew, onClose }) {
  const { C: d } = useTheme();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState('');
  const dialogRef = useRef(null);

  useEffect(() => {
    function onKey(e) { if (e.key === 'Escape' && !busy) onClose(); }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, busy]);

  async function run(action) {
    if (busy) return;
    setBusy(true);
    setFailure('');
    try { await action(); }
    catch (e) { setFailure(e?.message || 'Something went wrong.'); setBusy(false); }
  }

  const variables = (model?.stocks?.length || 0) + (model?.flows?.length || 0) + (model?.auxiliaries?.length || 0) + (model?.constants?.length || 0);
  const btn = primary => ({
    padding: '8px 16px', minHeight: '38px', borderRadius: t.radius.md, cursor: busy ? 'default' : 'pointer', fontSize: t.fontSize.sm,
    ...(primary
      ? { background: d.accent, color: d.accentText, border: 'none', fontWeight: t.fontWeight.bold }
      : { background: 'none', color: d.text, border: `1px solid ${d.border}`, fontWeight: t.fontWeight.normal }),
  });
  const note = text => <p style={{ margin: 0, color: d.textMuted, fontSize: t.fontSize.sm }}>{text}</p>;

  return (
    <div role="presentation" style={{ position: 'fixed', inset: 0, background: d.overlay, display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: t.zIndex.modal, padding: t.space.lg, boxSizing: 'border-box' }}>
      <div ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="import-link-heading"
        style={{ background: d.surface, border: `1px solid ${d.border}`, borderRadius: t.radius.lg, width: 'min(520px, 100%)', maxHeight: '80vh', display: 'flex', flexDirection: 'column', boxShadow: t.shadow.xl }}>
        <div style={{ padding: `${t.space.md} ${t.space.lg}`, borderBottom: `1px solid ${d.border}` }}>
          <div style={{ fontSize: t.fontSize.xs, color: d.accent, fontWeight: t.fontWeight.bold, letterSpacing: '1px' }}>FROM YOUR AI APP</div>
          <div id="import-link-heading" style={{ fontSize: t.fontSize.lg, fontWeight: t.fontWeight.bold, color: d.text }}>{model?.name || 'Unnamed model'}</div>
        </div>
        <div style={{ padding: t.space.lg, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: t.space.md, fontSize: t.fontSize.sm, color: d.text, lineHeight: 1.5 }}>
          {model?.description && note(model.description)}
          <p style={{ margin: 0 }}>{variables} variable{variables === 1 ? '' : 's'}{Array.isArray(model?.scenarios) && model.scenarios.length ? `, ${model.scenarios.length} saved scenario${model.scenarios.length === 1 ? '' : 's'}` : ''}.</p>
          {errors.length > 0
            ? <div role="alert" style={{ color: d.danger }}>
                {errors.length} validation error{errors.length === 1 ? '' : 's'}: it can be saved, but won't run until they're fixed.
                <ul style={{ margin: '4px 0 0', paddingLeft: '18px' }}>{errors.slice(0, 5).map((e, i) => <li key={i}>{e}</li>)}</ul>
              </div>
            : <p style={{ margin: 0, color: d.success || d.text }}>No validation errors{warnings.length ? ` (${warnings.length} warning${warnings.length === 1 ? '' : 's'})` : ''}.</p>}
          {checkingTarget && note('Looking for the model this came from…')}
          {!checkingTarget && target && note(<>This is an edited copy of <strong style={{ color: d.text }}>{target.name}</strong>. Updating it saves the current model as a version first, so you can go back from Version history.</>)}
          {!checkingTarget && !target && targetId && note(targetReason === 'readonly'
            ? "It came from a model you can only view, so it will be saved as a new model."
            : "The model it came from isn't available to you any more, so it will be saved as a new model.")}
          {failure && <div role="alert" style={{ color: d.danger }}>{failure}</div>}
        </div>
        <div style={{ display: 'flex', justifyContent: 'flex-end', flexWrap: 'wrap', gap: t.space.sm, padding: `${t.space.md} ${t.space.lg}`, borderTop: `1px solid ${d.border}` }}>
          <button onClick={onClose} disabled={busy} style={btn(false)}>Dismiss</button>
          {target
            ? <>
                <button onClick={() => run(onSaveNew)} disabled={busy} style={btn(false)}>Save as a new model</button>
                <button onClick={() => run(onUpdate)} disabled={busy} style={btn(true)}>{busy ? 'Saving…' : `Update “${target.name}”`}</button>
              </>
            : <button onClick={() => run(onSaveNew)} disabled={busy || checkingTarget} style={btn(true)}>{busy ? 'Saving…' : 'Save to my models'}</button>}
        </div>
      </div>
    </div>
  );
}
