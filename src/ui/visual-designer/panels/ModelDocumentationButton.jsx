import { buildModelDocumentation, modelDocumentationMarkdown, modelDocumentationHtml } from '../../../reports/modelDocumentation.js';
import { safeFileStem } from '../../../reports/reportDownload.js';
import DocumentMenu from '../../shared/DocumentMenu.jsx';

// "Model documentation" — the document about the MODEL.
//
// It lives on the Design canvas, next to the diagram export, because it
// describes the model as it is being designed: every variable, what it
// does, and the evidence and assumptions behind it. The Run tab's
// document is about a RUN — its settings, its results, its provenance.
//
// One document, one button: the menu offers it as a web page, a PDF, or
// a Markdown or HTML download. It used to go straight to the print
// dialog, which was in the way when the reader only wanted to look.
//
// It is built from the live model, so it includes unsaved edits. That is
// the right thing for a design document: it documents the model you are
// working on.

export default function ModelDocumentationButton({ model, compact = false }) {
  return (
    <DocumentMenu
      label="Documentation"
      compact={compact}
      title="The model documentation — every variable, with the evidence and assumptions behind it. Open it as a web page, save it as a PDF, or download it."
      documentTitle={`${model?.name || 'Model'} — Model Documentation`}
      fileStem={`${safeFileStem(model?.name)}-documentation`}
      buildHtml={() => modelDocumentationHtml(buildModelDocumentation(model))}
      buildMarkdown={() => modelDocumentationMarkdown(buildModelDocumentation(model))}
    />
  );
}
