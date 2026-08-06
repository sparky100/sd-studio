import { useEffect, useRef } from 'react';
import t from '../shared/tokens.js';
import { useTheme } from '../shared/ThemeContext.jsx';
import { IconPencil, IconFile, IconSparkles } from '../shared/Icon.jsx';

// Shown the first time someone lands on the Model Library on a given page
// load — the exact "point of entry" gap flagged in the modeller-experience
// assessment: the only other proactive nudge in the app (OverviewTab's
// StartChecklist) lives INSIDE a model, so a brand-new user who hasn't
// created one yet never sees it.
//
// Deliberately NOT persisted to localStorage (unlike DismissibleHint.jsx's
// usual 'sd.hint.*' convention, which this originally used) — by explicit
// product decision, this should reappear on every browser reload, not stay
// suppressed forever after the very first time. A plain module-level
// variable is the right primitive for that: it survives ordinary
// client-side navigation within the same page load (so going Library -> a
// model -> back to Library doesn't re-show it mid-session), but resets to
// false whenever the page is actually reloaded, since the module itself
// gets re-evaluated fresh at that point.
let seenThisPageLoad = false;

export function welcomeModalSeen() {
  return seenThisPageLoad;
}

export function markWelcomeModalSeen() {
  seenThisPageLoad = true;
}

// Every card action closes the modal AND marks it seen — clicking any card
// is at least as strong a signal as the explicit "Skip" button that the
// user doesn't need to see this again, and marking it separately in every
// one of 4 callers would be easy to forget once for a new card added later.
// Closing matters here for more than tidiness: onCreateModel opens the New
// Model dialog and onOpenHelp opens the Help Assistant panel — leaving this
// modal mounted underneath would stack two overlays on screen at once.
function useCardAction(onClose, onAction) {
  return () => { markWelcomeModalSeen(); onClose(); onAction(); };
}

// onCreateModel/onBrowseTemplates/onDownloadPromptPack/onOpenHelp: callbacks
// wired to ModelLibrary.jsx's existing openBlankModal/setActiveTab('templates')/
// handleDownloadPromptPack/TopBarActions help-open signal — this component
// stays a plain presentational shell, no knowledge of how each action is
// actually implemented.
export default function WelcomeModal({ onClose, onCreateModel, onBrowseTemplates, onDownloadPromptPack, onOpenHelp }) {
  const { C: d } = useTheme();
  const dialogRef = useRef(null);

  function handleClose() {
    markWelcomeModalSeen();
    onClose();
  }

  const handleCreate = useCardAction(onClose, onCreateModel);
  const handleTemplates = useCardAction(onClose, onBrowseTemplates);
  const handleAiTools = useCardAction(onClose, onDownloadPromptPack);
  const handleHelp = useCardAction(onClose, onOpenHelp);

  useEffect(() => {
    function onKey(e) { if (e.key === 'Escape') handleClose(); }
    window.addEventListener('keydown', onKey);
    const raf = requestAnimationFrame(() => dialogRef.current?.querySelector('button')?.focus());
    return () => { window.removeEventListener('keydown', onKey); cancelAnimationFrame(raf); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const cardStyle = {
    display: 'flex', flexDirection: 'column', gap: '6px', textAlign: 'left',
    padding: t.space.lg, background: d.bg, border: `1px solid ${d.border}`, borderRadius: t.radius.lg,
    cursor: 'pointer', color: 'inherit', font: 'inherit',
  };
  const cardIconStyle = { color: d.textMuted, marginBottom: '2px' };
  const cardTitleStyle = { fontSize: t.fontSize.base, fontWeight: t.fontWeight.bold, color: d.text };
  const cardSubtitleStyle = { fontSize: t.fontSize.sm, fontWeight: t.fontWeight.semibold, color: d.accent, lineHeight: 1.4 };
  const cardBodyStyle = { fontSize: t.fontSize.xs, color: d.textMuted, lineHeight: 1.5 };

  return (
    <div
      role="presentation"
      onClick={e => { if (e.target === e.currentTarget) handleClose(); }}
      style={{ position: 'fixed', inset: 0, background: d.overlay, display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: t.zIndex.modal, padding: t.space.lg, boxSizing: 'border-box' }}
    >
      <div
        ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="welcome-modal-heading"
        style={{ background: d.surface, border: `1px solid ${d.border}`, borderRadius: t.radius.lg, width: 'min(640px, 100%)', maxHeight: '85vh', display: 'flex', flexDirection: 'column', boxShadow: t.shadow.xl }}
      >
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', padding: `${t.space.lg} ${t.space.lg} 0` }}>
          <div>
            <div id="welcome-modal-heading" style={{ fontSize: t.fontSize.xl, fontWeight: t.fontWeight.bold, color: d.text, marginBottom: '4px' }}>
              Welcome to Loop
            </div>
            <div style={{ fontSize: t.fontSize.sm, color: d.textMuted }}>How would you like to get started?</div>
          </div>
          <button
            aria-label="Close" onClick={handleClose}
            style={{ background: 'none', border: 'none', cursor: 'pointer', color: d.textMuted, fontSize: '16px', lineHeight: 1, padding: '4px', borderRadius: t.radius.sm, flexShrink: 0 }}
          >✕</button>
        </div>

        <div style={{ padding: t.space.lg, overflowY: 'auto' }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: t.space.md }}>
            <button onClick={handleCreate} style={cardStyle}>
              <IconPencil size={20} style={cardIconStyle} />
              <div style={cardTitleStyle}>Create a Model</div>
              <div style={cardSubtitleStyle}>Choose how to build one — describe it to AI, draw it, or define it directly</div>
              <div style={cardBodyStyle}>Open the model builder and choose your approach: describe your system to the AI assistant, draw it on the visual canvas, or define it directly in the editors.</div>
            </button>

            <button onClick={handleTemplates} style={cardStyle}>
              <IconFile size={20} style={cardIconStyle} />
              <div style={cardTitleStyle}>Browse Templates</div>
              <div style={cardSubtitleStyle}>Start from a ready-to-run example model</div>
              <div style={cardBodyStyle}>Explore ready-to-run example models — population growth, inventory, epidemics, and more. Use any one as your starting point, then make it your own.</div>
            </button>

            <button onClick={handleAiTools} style={cardStyle}>
              <IconSparkles size={20} style={cardIconStyle} />
              <div style={cardTitleStyle}>Build with AI Tools</div>
              <div style={cardSubtitleStyle}>Let an external AI design your model — then import it in one click</div>
              <div style={cardBodyStyle}>Download the Loop AI Prompt Pack: the full schema as a ready-to-paste prompt. Give it to Claude, ChatGPT, or any AI assistant, describe your system, and import the JSON response back here via + New Model → Import.</div>
            </button>

            <button onClick={handleHelp} style={cardStyle}>
              <span style={{ ...cardIconStyle, fontSize: '20px', lineHeight: 1, display: 'block' }} aria-hidden="true">?</span>
              <div style={cardTitleStyle}>Get Help</div>
              <div style={cardSubtitleStyle}>Learn how Loop works</div>
              <div style={cardBodyStyle}>Open the Help Assistant for guidance on Amounts, Flows, Calculations, and how simulation works in Loop.</div>
            </button>
          </div>
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', padding: `0 ${t.space.lg} ${t.space.lg}` }}>
          <button
            onClick={handleClose}
            style={{ padding: '8px 16px', background: 'none', border: `1px solid ${d.border}`, borderRadius: t.radius.md, color: d.text, cursor: 'pointer', fontWeight: t.fontWeight.normal, fontSize: t.fontSize.sm }}
          >Skip for now — browse the library</button>
        </div>
      </div>
    </div>
  );
}
