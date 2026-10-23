import { describe, test, expect } from 'vitest';
import { srgbColorToRgba, replaceUnsupportedColors, rewriteUnsupportedColors } from '../../src/ui/shared/html2canvasColors.js';

// html2canvas 1.4.1 throws on color()/oklch()/… and aborts the whole
// capture. Chrome reports a color-mix() (the sub-model overview titles)
// as color(srgb …), which broke "Download diagram" for any model with a
// sub-model.
describe('html2canvasColors', () => {
  test('converts color(srgb …) to rgb()', () => {
    expect(srgbColorToRgba('color(srgb 0.692745 0.800392 0.969804)')).toBe('rgb(177, 204, 247)');
  });

  test('keeps alpha', () => {
    expect(srgbColorToRgba('color(srgb 1 0 0 / 0.5)')).toBe('rgba(255, 0, 0, 0.5)');
    expect(srgbColorToRgba('color(srgb 1 0 0 / 25%)')).toBe('rgba(255, 0, 0, 0.25)');
  });

  test('ignores colour spaces other than srgb', () => {
    expect(srgbColorToRgba('color(display-p3 1 0 0)')).toBeNull();
  });

  test('rewrites every unsupported function inside a compound value', () => {
    expect(replaceUnsupportedColors('color(srgb 0 0 0 / 0.1) 0px 1px 2px 0px, color(srgb 1 1 1) 0px 0px 0px 1px'))
      .toBe('rgba(0, 0, 0, 0.1) 0px 1px 2px 0px, rgb(255, 255, 255) 0px 0px 0px 1px');
  });

  test('leaves supported values alone', () => {
    expect(replaceUnsupportedColors('rgb(15, 25, 35)')).toBe('rgb(15, 25, 35)');
  });

  test('rewrites the cloned document, not just one element', () => {
    const doc = document.implementation.createHTMLDocument('');
    const el = doc.createElement('div');
    doc.body.appendChild(el);
    const fakeWin = { getComputedStyle: node => ({ getPropertyValue: p => (node === el && p === 'background-color' ? 'color(srgb 1 0 0)' : '') }) };
    Object.defineProperty(doc, 'defaultView', { value: fakeWin });
    rewriteUnsupportedColors(doc);
    expect(el.style.getPropertyValue('background-color')).toBe('rgb(255, 0, 0)');
  });
});
