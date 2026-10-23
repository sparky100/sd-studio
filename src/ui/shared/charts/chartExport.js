// Chart-to-PNG export, mirroring the html2canvas usage in
// src/ui/visual-designer/canvasExport.js (already an installed dependency).

import { rewriteUnsupportedColors } from '../html2canvasColors.js';

export async function exportChartAsPng(containerEl, filename, backgroundColor) {
  if (!containerEl) return;
  const { default: html2canvas } = await import('html2canvas');
  const canvas = await html2canvas(containerEl, { backgroundColor, scale: 2, onclone: rewriteUnsupportedColors });
  await new Promise(resolve => {
    canvas.toBlob(blob => {
      if (!blob) { resolve(); return; }
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.click();
      URL.revokeObjectURL(url);
      resolve();
    }, 'image/png');
  });
}
