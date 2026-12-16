import { useState } from 'react';
import { getModelImageDataUrl } from '../canvasExport.js';
import { safeFileStem } from '../../../reports/reportDownload.js';
import { IconDownload, IconPrinter } from '../../shared/Icon.jsx';
import { isStaleAppError } from '../../shared/loadHtml2canvas.js';

// Both outputs use the same clipped viewport, never fitting or moving the graph.
export default function FocusViewExport({ canvasRoot, modelName, targetName, direction, arrangeBy, palette, buttonStyle }) {
  const [working, setWorking] = useState(null);
  const [error, setError] = useState(null);

  async function capture(action) {
    setError(null);
    // Open during the click, before async capture, to avoid popup blocking.
    const printWindow = action === 'print' ? window.open('', '_blank') : null;
    if (action === 'print' && !printWindow) {
      setError('Allow pop-ups to print this view, or download the image.');
      return;
    }
    setWorking(action);
    try {
      if (printWindow) {
        printWindow.opener = null;
        printWindow.document.body.textContent = 'Preparing Focus image…';
      }
      const image = await getModelImageDataUrl({ root: canvasRoot, backgroundColor: palette.bg });
      if (!image) throw new Error('Capture unavailable');
      if (action === 'download') {
        const link = document.createElement('a');
        link.href = image;
        link.download = `${safeFileStem(modelName)}-focus-${direction}-${safeFileStem(targetName)}.png`;
        link.click();
        setWorking(null);
        return;
      }
      if (printWindow.closed) throw new Error('Print window closed');
      const doc = printWindow.document;
      const title = direction === 'loop' ? `Loop · ${targetName}`
        : direction === 'boundary' ? `Sub-model boundary · ${targetName}`
        : `${direction === 'both' ? 'Dependencies and influences' : direction === 'influences' ? 'Influences' : 'Dependencies'} of ${targetName}`;
      doc.title = title;
      doc.body.replaceChildren();
      const style = doc.createElement('style');
      style.textContent = '@page { size: landscape; margin: 12mm; } body { margin: 0; font-family: system-ui, sans-serif; color: #111; } h1 { font-size: 18px; margin: 0 0 8px; } p { font-size: 12px; margin: 0 0 12px; } img { display: block; max-width: 100%; max-height: 75vh; object-fit: contain; break-inside: avoid; print-color-adjust: exact; -webkit-print-color-adjust: exact; }';
      doc.head.append(style);
      const heading = doc.createElement('h1');
      heading.textContent = title;
      const context = doc.createElement('p');
      const arrangement = { relationship: 'Relationship type', 'sub-model': 'Sub-model', alphabetical: 'Alphabetical' }[arrangeBy];
      // A loop is always drawn in its own order, so there is no arrangement to name.
      context.textContent = [modelName, direction === 'loop' ? null : `Arrange by: ${arrangement}`].filter(Boolean).join(' · ');
      const img = doc.createElement('img');
      img.alt = title;
      img.onload = () => {
        setWorking(null);
        if (!printWindow.closed) {
          try { printWindow.focus(); printWindow.print(); }
          catch (_) { setError('Could not open printing. Try again or download the image.'); }
        }
      };
      img.onerror = () => {
        setWorking(null);
        printWindow.close();
        setError('Could not prepare the print image. Try again.');
      };
      img.src = image;
      doc.body.append(heading, context, img);
    } catch (err) {
      printWindow?.close();
      setWorking(null);
      setError(isStaleAppError(err)
        ? 'Loop has been updated since this page was opened. Reload the page, then try again.'
        : 'Could not capture this view. Try again.');
    }
  }

  return <>
    <button type="button" style={buttonStyle} disabled={!!working} onClick={() => capture('download')}
      aria-label="Download image" aria-busy={working === 'download'}
      title={working === 'download' ? 'Capturing…' : 'Download image: save the visible diagram as a PNG'}>
      <IconDownload size={16} />
    </button>
    <button type="button" style={buttonStyle} disabled={!!working} onClick={() => capture('print')}
      aria-label="Print" aria-busy={working === 'print'}
      title={working === 'print' ? 'Preparing…' : 'Print the visible diagram, or save it as a PDF'}>
      <IconPrinter size={16} />
    </button>
    {error && <span role="alert" style={{ color: palette.danger }}>{error}</span>}
  </>;
}
