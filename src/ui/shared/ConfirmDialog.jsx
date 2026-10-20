import { useEffect, useRef } from 'react';
import t from './tokens.js';
import { useTheme } from './ThemeContext.jsx';

// Shared themed modal shell for confirm/alert dialogs (UX-26) — extracted
// from ConfirmDeleteDialog.jsx (which now renders its own specialized
// cascade-preview content as this component's `children`, keeping its own
// external API unchanged for its existing callers) so every
// window.confirm/window.alert call site in the app can get the same
// keyboard-accessible, on-brand treatment instead of the native browser
// dialog — unstyled, blocks the whole tab, can't be branded/themed, and
// renders inconsistently (or not at all, in an automated test) across
// browsers.
//
// `title`: heading text.
// `children`: body content — a message string, a list, whatever the
//   specific dialog needs.
// `confirmLabel`/`cancelLabel`: button text. Pass `cancelLabel={null}` for
//   an alert-style dialog with a single acknowledgement button (leave
//   `onConfirm` unset too — clicking it then just closes).
// `danger`: styles the confirm/OK button destructively (red) instead of
//   the normal accent color — set for anything a `window.confirm` would
//   have gated (deletes, discarding changes), not for a plain acknowledge.
// `onConfirm()`: optional — runs (if provided) right before `onClose` when
//   the confirm/OK button is clicked, mirroring ConfirmDeleteDialog's own
//   "apply the action, then dismiss" ordering.
// `onClose()`: required — dismiss without confirming (Cancel, Escape,
//   backdrop click, the header's close button) OR immediately after a
//   successful confirm.
// `width`: optional — overrides the dialog's default width. Used by
//   dialogs whose body is a table rather than a sentence (the run
//   reproduction report lists the differing series).
export default function ConfirmDialog({ title, children, confirmLabel = 'Confirm', cancelLabel = 'Cancel', danger = false, onConfirm, onClose, width }) {
  const { C: d } = useTheme();
  const dialogRef = useRef(null);
  // Same double-click/double-tap guard as ConfirmDeleteDialog's own —
  // nothing disables the button synchronously, so two fast clicks landing
  // before the parent re-renders (and this dialog unmounts) would
  // otherwise fire onConfirm twice.
  const confirmedRef = useRef(false);

  function handleConfirm() {
    if (confirmedRef.current) return;
    confirmedRef.current = true;
    if (onConfirm) onConfirm();
    onClose();
  }

  useEffect(() => {
    function onKey(e) { if (e.key === 'Escape') onClose(); }
    window.addEventListener('keydown', onKey);
    const raf = requestAnimationFrame(() => dialogRef.current?.querySelector('button')?.focus());
    return () => { window.removeEventListener('keydown', onKey); cancelAnimationFrame(raf); };
  }, [onClose]);

  return (
    <div
      role="presentation"
      onClick={e => { if (e.target === e.currentTarget) onClose(); }}
      style={{ position: 'fixed', inset: 0, background: d.overlay, display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: t.zIndex.modal, padding: t.space.lg, boxSizing: 'border-box' }}
    >
      <div
        ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="confirm-dialog-heading"
        style={{ background: d.surface, border: `1px solid ${d.border}`, borderRadius: t.radius.lg, width: width || 'min(480px, 100%)', maxHeight: '80vh', display: 'flex', flexDirection: 'column', boxShadow: t.shadow.xl }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: `${t.space.md} ${t.space.lg}`, borderBottom: `1px solid ${d.border}`, flexShrink: 0 }}>
          <div id="confirm-dialog-heading" style={{ fontSize: t.fontSize.lg, fontWeight: t.fontWeight.bold, color: d.text }}>{title}</div>
          <button
            aria-label="Close" onClick={onClose}
            style={{ background: 'none', border: 'none', cursor: 'pointer', color: d.textMuted, fontSize: '16px', lineHeight: 1, padding: '4px', borderRadius: t.radius.sm }}
          >✕</button>
        </div>

        <div style={{ padding: t.space.lg, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: t.space.md, fontSize: t.fontSize.sm, color: d.text, lineHeight: 1.5 }}>
          {children}
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: t.space.sm, padding: `${t.space.md} ${t.space.lg}`, borderTop: `1px solid ${d.border}`, flexShrink: 0 }}>
          {cancelLabel !== null && (
            <button
              onClick={onClose}
              style={{ padding: '8px 16px', background: 'none', border: `1px solid ${d.border}`, borderRadius: t.radius.md, color: d.text, cursor: 'pointer', fontWeight: t.fontWeight.normal, fontSize: t.fontSize.sm }}
            >{cancelLabel}</button>
          )}
          <button
            onClick={handleConfirm}
            style={{ padding: '8px 16px', background: danger ? d.danger : d.accent, color: d.accentText, border: 'none', borderRadius: t.radius.md, cursor: 'pointer', fontWeight: t.fontWeight.bold, fontSize: t.fontSize.sm }}
          >{confirmLabel}</button>
        </div>
      </div>
    </div>
  );
}
