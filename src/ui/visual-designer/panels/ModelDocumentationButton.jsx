import { useState } from 'react';
import { buildModelDocumentation, modelDocumentationMarkdown, modelDocumentationHtml } from '../../../reports/modelDocumentation.js';
import { downloadBlob, openAndPrintHtml, safeFileStem } from '../../../reports/reportDownload.js';
import { downloadText } from '../../shared/downloadText.js';
import t from '../../shared/tokens.js';
import { useTheme } from '../../shared/ThemeContext.jsx';
import { IconFile } from '../../shared/Icon.jsx';

// "Model documentation" — the document about the MODEL.
//
// It lives on the Design canvas, next to the diagram export, because it
// describes the model as it is being designed: every variable, what it
// does, and the evidence and assumptions behind it. The Run tab's
// document is about a RUN — its settings, its results, its provenance —
// and having two buttons side by side that both open a print window and
// both look like a report is how a reader ends up unsure which one they
// are holding.
//
// It is built from the live model, so it includes unsaved edits. That is
// the right thing for a design document: it documents the model you are
// working on.

export default function ModelDocumentationButton({ model }) {
  const { C: d } = useTheme();
  const [status, setStatus] = useState(null); // null | 'working' | 'error'
  const [message, setMessage] = useState(null);

  function build() {
    return buildModelDocumentation(model);
  }

  function handlePrint() {
    setMessage(null);
    try {
      const doc = build();
      const html = modelDocumentationHtml(doc);
      const title = `${model?.name || 'Model'} — Model Documentation`;
      if (!openAndPrintHtml(html, title)) {
        // A popup blocker stopped the print window. The document is still
        // produced — hand it over as a file the user can open and print.
        downloadBlob(new Blob([html], { type: 'text/html' }), `${safeFileStem(model?.name)}-documentation.html`);
        setMessage('Your browser blocked the print window, so the documentation was downloaded instead — open it and print to PDF.');
      }
    } catch (err) {
      setStatus('error');
      setMessage(err?.message || 'The documentation could not be built.');
    }
  }

  function handleMarkdown() {
    try {
      const doc = build();
      downloadText(
        modelDocumentationMarkdown(doc),
        `${safeFileStem(model?.name)}-documentation.md`,
        'text/markdown',
      );
    } catch (err) {
      setStatus('error');
      setMessage(err?.message || 'The documentation could not be built.');
    }
  }

  const buttonStyle = {
    display: 'flex', alignItems: 'center', gap: '6px', padding: '0 12px', minHeight: '36px', flexShrink: 0,
    background: 'none', border: `1px solid ${d.border}`, borderRadius: t.radius.md,
    color: d.text, cursor: 'pointer', boxShadow: t.shadow.sm, fontSize: t.fontSize.xs,
    fontWeight: t.fontWeight.semibold, whiteSpace: 'nowrap',
  };

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}>
      <button onClick={handlePrint} title="Open the model documentation — every variable, with the evidence and assumptions behind it — in a print-ready window" style={buttonStyle}>
        <IconFile size={13} />
        <span>Documentation</span>
      </button>
      <button onClick={handleMarkdown} title="Download the model documentation as Markdown" style={{ ...buttonStyle, padding: '0 10px' }}>
        <span>.md</span>
      </button>
      {message && (
        <span role="status" style={{ fontSize: t.fontSize.xs, color: d.textMuted, maxWidth: 260 }}>{message}</span>
      )}
    </div>
  );
}
