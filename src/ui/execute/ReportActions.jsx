import { buildRunReport, runReportHtml, runReportMarkdown } from '../../reports/reportGenerator.js';
import { safeFileStem } from '../../reports/reportDownload.js';
import DocumentMenu from '../shared/DocumentMenu.jsx';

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
  const result = run?.results;
  const snapshot = run?.model_snapshot || model;

  if (!result) return null;

  // The report is built once per click (the diagram capture and the LLM
  // recommendations are the slow part) and rendered to whichever format
  // the menu item asks for. The menu may ask for HTML and Markdown from
  // the same click path, so the built report is memoised on the promise.
  let building = null;
  function build() {
    if (!building) {
      building = buildRunReport(snapshot, result, run?.experiment_config || {}, {
        runId: run?.id,
        runLabel: run?.run_label || 'Untitled run',
        engineVersion: run?.engine_version,
        seed: run?.base_seed,
        prnAlgorithm: run?.prng_algorithm || 'mulberry32',
        runTimestamp: run?.run_at,
        narrativeText: run?.narrative_text,
        modelDescriptionText: run?.model_description_text,
      });
      building.catch(() => { building = null; });
    }
    return building;
  }

  return (
    <DocumentMenu
      label="Run report"
      title="Open the run report as a web page, save it as a PDF, or download it as Markdown"
      documentTitle={`${snapshot?.name || 'Model'} — Simulation Report`}
      fileStem={`${safeFileStem(snapshot?.name)}-report`}
      buildHtml={async () => runReportHtml(await build())}
      buildMarkdown={async () => runReportMarkdown(await build())}
    />
  );
}
