// Captures the @xyflow/react canvas as a base64 PNG data URL.

import { rewriteUnsupportedColors } from '../shared/html2canvasColors.js';

export async function getModelImageDataUrl() {
  const el = document.querySelector('.react-flow__renderer');
  if (!el) return null;
  try {
    const { default: html2canvas } = await import('html2canvas');
    const canvas = await html2canvas(el, { backgroundColor: '#ffffff', scale: 2, onclone: rewriteUnsupportedColors });
    return canvas.toDataURL('image/png');
  } catch (_) {
    return null;
  }
}
