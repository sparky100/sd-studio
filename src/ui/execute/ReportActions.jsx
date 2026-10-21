import { useState } from 'react';
import { generateReport } from '../../reports/reportGenerator.js';
import { downloadBlob, openAndPrintHtml, safeFileStem, blobToText } from '../../reports/reportDownload.js';
import t from '../shared/tokens.js';
import { useTheme } from '../shared/ThemeContext.jsx';
import { IconFile } from '../shared/Icon.jsx';

// The run report — the document about a RUN.
//
// The HTML report generator has existed since Sprint S6 and built a
// competent 7-section document — model summary with the diagram,
// experiment configuration, results with goal status, narrative,
// statistical notes, recommendations and run provenance. Nothing in the
// UI called it: `grep -ri "generateReport" src` returned only the
// definition. DEPLOYMENT.md listed this as a known gap. This is that
// button.
//
// The report is opened in a print-ready window with the browser's print
// dialog already up, so "Save as PDF" is the next click. There is no PDF
// library in the app and adding one is not worth a dependency (docx was
// dropped in Sprint S6 over a Vite bundling incompatibility) — the
// browser is already a PDF engine, and the output is exactly what the
// user sees.
//
// The model documentation used to sit here too, and the two buttons were
// hard to tell apart: both opened a print window, both looked like a
// report, and one was about the model and the other about the run. The
// model documentation now lives on the Design canvas, next to the
// diagram export — it is the model's document, built from the live model.
// This one is the run's document, built from the run's own snapshot, so
// it is a statement about that run and not about the model as it is
// today.

export default function ReportActions({ model, run }) {
  const { C: d } = useTheme();
  const [status, setStatus] = useState(null); // null | 'working' | 'error'
  const [message, setMessage] = useState(null);

  const result = run?.results;
  const snapshot = run?.model_snapshot || model;

  async function handleReport() {
    if (!result) return;
    setStatus('working');
    setMessage(null);
    try {
      const blob = await generateReport(
        snapshot,
        result,
        run?.experiment_config || {},
        {
          runId: run?.id,
          runLabel: run?.run_label || 'Untitled run',
          engineVersion: run?.engine_version,
          seed: run?.base_seed,
          prnAlgorithm: run?.prng_algorithm || 'mulberry32',
          runTimestamp: run?.run_at,
          narrativeText: run?.narrative_text,
          modelDescriptionText: run?.model_description_text,
        },
      );
      const html = await blobToText(blob);
      const title = `${snapshot?.name || 'Model'} — Simulation Report`;
      const opened = openAndPrintHtml(html, title);
      if (!opened) {
        // A popup blocker stopped the print window. The report is still
        // produced — hand it over as a file the user can open and print.
        downloadBlob(blob, `${safeFileStem(snapshot?.name)}-report.html`);
        setMessage('Your browser blocked the print window, so the report was downloaded instead — open it and print to PDF.');
      }
      setStatus(null);
    } catch (err) {
      setStatus('error');
      setMessage(err?.message || 'The report could not be generated.');
    }
  }

  const buttonStyle = {
    padding: '5px 12px', display: 'flex', alignItems: 'center', gap: '5px',
    border: `1px solid ${d.border}`, borderRadius: t.radius.md, background: 'none',
    cursor: 'pointer', fontSize: t.fontSize.xs, color: d.text,
  };

  if (!result) return null;

  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: t.space.sm }}>
      <button onClick={handleReport} disabled={status === 'working'} style={{ ...buttonStyle, opacity: status === 'working' ? 0.6 : 1 }} title="Open the run report in a print-ready window, where the browser can save it as a PDF">
        <IconFile size={13} />{status === 'working' ? 'Preparing…' : 'Run report (PDF)'}
      </button>
      {message && (
        <span role="status" style={{ fontSize: t.fontSize.xs, color: status === 'error' ? d.danger : d.textMuted }}>
          {message}
        </span>
      )}
    </div>
  );
}
