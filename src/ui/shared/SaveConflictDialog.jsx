import { useEffect, useRef } from 'react';
import t from './tokens.js';
import { useTheme } from './ThemeContext.jsx';

// Shown by ModelDetail.jsx's handleSave when updateModel/updateModelField
// reports SD_VERSION_CONFLICT (see docs/decisions/ADR-023-optimistic-concurrency.md)
// — someone else (another tab, another collaborator) saved this model since
// it was loaded. Purely presentational: the parent owns the async
// checkpoint-then-resolve sequencing (onKeepMine/onTakeTheirs are async) and
// passes `busy`/`error` back down, following the same split ConfirmDeleteDialog
// uses for its synchronous confirm/cancel pair.
//
// `theirName`/`theirUpdatedAt`: display context for whose save is on the
// server right now — not this dialog's job to diff the two models field by
// field, just to name the choice clearly.
// `busy`: disables both action buttons while the parent's async sequence is
// in flight (checkpoint insert, then the actual save/reload).
// `error`: a checkpoint-or-save failure message from the parent's in-flight
// attempt — rendered role="alert" and the dialog stays open so nothing was
// silently lost (see ModelDetail.jsx's handleConflictKeepMine/TakeTheirs:
// a failed auto-checkpoint aborts before touching either side's data).
// `onKeepMine()` / `onTakeTheirs()`: async resolution actions.
// `onClose()`: dismiss without resolving (the model stays dirty/unsaved).
export default function SaveConflictDialog({ theirName, theirUpdatedAt, busy, error, onKeepMine, onTakeTheirs, onClose }) {
  const { C: d } = useTheme();
  const dialogRef = useRef(null);
  // Guards against a double-click firing the same async action twice before
  // the parent's `busy` prop has a chance to re-render and disable the
  // buttons — same reasoning as ConfirmDeleteDialog's confirmedRef, just
  // covering two separate actions instead of one.
  const choseRef = useRef(false);

  function handleKeepMine() {
    if (choseRef.current || busy) return;
    choseRef.current = true;
    onKeepMine();
  }
  function handleTakeTheirs() {
    if (choseRef.current || busy) return;
    choseRef.current = true;
    onTakeTheirs();
  }

  // A prior attempt failed (error set) — the dialog stays open for another
  // try, so the guard must reset, or every button would be permanently dead
  // after one failure.
  useEffect(() => { if (error) choseRef.current = false; }, [error]);

  useEffect(() => {
    function onKey(e) { if (e.key === 'Escape' && !busy) onClose(); }
    window.addEventListener('keydown', onKey);
    const raf = requestAnimationFrame(() => dialogRef.current?.querySelector('button')?.focus());
    return () => { window.removeEventListener('keydown', onKey); cancelAnimationFrame(raf); };
  }, [onClose, busy]);

  // UX-36: both actions are equal-weight — accent-filling "Keep mine" as
  // the primary action implied it was the recommended/default choice,
  // when overwriting a collaborator's save is exactly as consequential as
  // discarding your own. The automatic version backup (see this dialog's
  // own explanatory copy above) is what actually makes either choice safe,
  // not a visual nudge toward one of them.
  const btnStyle = { padding: '8px 16px', background: 'none', border: `1px solid ${d.border}`, borderRadius: t.radius.md, color: d.text, cursor: busy ? 'default' : 'pointer', fontWeight: t.fontWeight.normal, fontSize: t.fontSize.sm, opacity: busy ? 0.5 : 1 };

  return (
    <div
      role="presentation"
      onClick={e => { if (e.target === e.currentTarget && !busy) onClose(); }}
      style={{ position: 'fixed', inset: 0, background: d.overlay, display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: t.zIndex.modal, padding: t.space.lg, boxSizing: 'border-box' }}
    >
      <div
        ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="save-conflict-heading"
        style={{ background: d.surface, border: `1px solid ${d.border}`, borderRadius: t.radius.lg, width: 'min(480px, 100%)', maxHeight: '80vh', display: 'flex', flexDirection: 'column', boxShadow: t.shadow.xl }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: `${t.space.md} ${t.space.lg}`, borderBottom: `1px solid ${d.border}`, flexShrink: 0 }}>
          <div id="save-conflict-heading" style={{ fontSize: t.fontSize.lg, fontWeight: t.fontWeight.bold, color: d.text }}>
            This model changed since you opened it
          </div>
          {!busy && (
            <button
              aria-label="Close" onClick={onClose}
              style={{ background: 'none', border: 'none', cursor: 'pointer', color: d.textMuted, fontSize: '16px', lineHeight: 1, padding: '4px', borderRadius: t.radius.sm }}
            >✕</button>
          )}
        </div>

        <div style={{ padding: t.space.lg, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: t.space.md }}>
          <div style={{ fontSize: t.fontSize.sm, color: d.text, lineHeight: 1.5 }}>
            {theirName
              ? `"${theirName}" was saved elsewhere${theirUpdatedAt ? ` (${new Date(theirUpdatedAt).toLocaleString()})` : ''} while you were editing — probably another tab, or a collaborator.`
              : 'This model was saved elsewhere while you were editing — probably another tab, or a collaborator.'}
          </div>
          <div style={{ fontSize: t.fontSize.xs, color: d.textMuted, lineHeight: 1.5 }}>
            Whichever side you don't keep is automatically saved as a version first, so nothing is ever lost — you can find it later on the Versions tab.
          </div>
          {error && (
            <div role="alert" style={{ fontSize: t.fontSize.xs, color: d.danger, lineHeight: 1.5 }}>{error}</div>
          )}
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: t.space.sm, padding: `${t.space.md} ${t.space.lg}`, borderTop: `1px solid ${d.border}`, flexShrink: 0 }}>
          <button onClick={handleTakeTheirs} disabled={busy} style={btnStyle}>Discard my changes — load theirs</button>
          <button onClick={handleKeepMine} disabled={busy} style={btnStyle}>Keep my changes — overwrite theirs</button>
        </div>
      </div>
    </div>
  );
}
