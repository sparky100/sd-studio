import { useState } from 'react';
import { getModelImageDataUrl } from '../canvasExport.js';
import t from '../../shared/tokens.js';
import { useTheme } from '../../shared/ThemeContext.jsx';
import { IconDownload } from '../../shared/Icon.jsx';
import { isStaleAppError } from '../../shared/loadHtml2canvas.js';

// "Download diagram" — saves the model canvas as a PNG.
//
// The canvas capture already existed (canvasExport.js) but was only ever
// used *inside* the HTML report, as Figure 1. There was no way to get the
// diagram out on its own, which is the thing a consultant actually
// wants: the picture of the model, for a deck.
//
// It lives on the Design canvas, not the Run diagram, because the Design
// canvas is where the model's structure is drawn. (The Run diagram is the
// replay canvas, and the two show different things.)
//
// The capture is of whatever is currently on screen — the visible kinds,
// the current zoom, hidden elements still hidden. That is deliberate: it
// is a picture of the diagram as the modeller arranged it.

export default function DownloadDiagramButton({ modelName, canvasRoot = null, compact = false }) {
  const { C: d } = useTheme();
  const [status, setStatus] = useState(null); // null | 'working' | 'error' | 'stale'

  async function handleClick() {
    // Loop was updated while this page was open, so the capture code can no
    // longer be fetched. Only a reload fixes that; autosave (and the
    // in-flight-save guard in ModelDetail) keeps the model safe.
    if (status === 'stale') { window.location.reload(); return; }
    setStatus('working');
    try {
      const dataUrl = await getModelImageDataUrl({ root: canvasRoot });
      if (!dataUrl) {
        setStatus('error');
        return;
      }
      const stem = String(modelName || 'model')
        .replace(/[^\w\-. ]+/g, '')
        .trim()
        .replace(/\s+/g, '-')
        .slice(0, 60) || 'model';
      const a = document.createElement('a');
      a.href = dataUrl;
      a.download = `${stem}-diagram.png`;
      a.click();
      setStatus(null);
    } catch (err) {
      setStatus(isStaleAppError(err) ? 'stale' : 'error');
    }
  }

  const failed = status === 'error' || status === 'stale';
  const label = status === 'working' ? 'Capturing…' : status === 'stale' ? 'Reload to download' : status === 'error' ? 'Diagram unavailable' : 'Diagram';
  const title = status === 'stale'
    ? 'Loop has been updated since this page was opened. Click to reload the page, then download the diagram.'
    : compact && status === 'error' ? 'Diagram unavailable — tap to retry' : 'Save the model diagram as a PNG image';

  return (
    <button
      onClick={handleClick}
      disabled={status === 'working'}
      aria-label={compact ? status === 'working' ? 'Capturing diagram' : status === 'stale' ? 'Reload to download diagram' : status === 'error' ? 'Diagram unavailable' : 'Download diagram' : undefined}
      title={title}
      style={{
        display: 'flex', alignItems: 'center', gap: '6px', padding: '0 12px', minHeight: '36px', flexShrink: 0,
        background: failed ? d.danger + '14' : d.surfaceAlt, border: `1px solid ${failed ? d.danger : d.border}`,
        borderRadius: t.radius.md, color: failed ? d.danger : d.text, cursor: status === 'working' ? 'default' : 'pointer',
        boxShadow: t.shadow.sm, fontSize: t.fontSize.xs, fontWeight: t.fontWeight.semibold, whiteSpace: 'nowrap',
        ...(compact ? { width: 44, minHeight: 44, padding: 0, justifyContent: 'center', gap: 0 } : null),
      }}
    >
      <IconDownload size={compact ? 18 : 13} />
      {!compact && <span>{label}</span>}
    </button>
  );
}
