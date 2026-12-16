import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// html2canvas is a browser rasteriser and cannot run in jsdom. The unit
// tests cover the part that decides WHAT it is given and what it paints:
// which element is captured, how each edge <svg> is re-sized, and that the
// clone has the marker <defs> it references.
const html2canvas = vi.fn();
vi.mock('html2canvas', () => ({ default: (...args) => html2canvas(...args) }));

import {
  resolveCanvasRoot,
  measureEdgeBoxes,
  prepareClonedCanvas,
  getModelImageDataUrl,
  EDGE_SVG_SELECTOR,
} from '../../src/ui/visual-designer/canvasExport.js';

// A canvas shaped like @xyflow/react 12's: `.react-flow` clips (overflow
// hidden), the renderer does not, an edge is an <svg> with no width/height
// whose <g> holds absolute flow coordinates, and marker <defs> live in a
// sibling <svg>.
function canvasMarkup({ edgePath = 'M60,120 L500,260', extraCanvas = false } = {}) {
  document.body.innerHTML = `
    <div id="host">
      <div class="react-flow" style="overflow:hidden">
        <svg class="react-flow__background"></svg>
        <div class="react-flow__renderer" style="overflow:visible">
          <div class="react-flow__viewport">
            <div class="react-flow__edges">
              <svg class="react-flow__marker"><defs><marker id="arrow"></marker></defs></svg>
              <svg style="z-index:0"><g data-id="e1">
                <path d="${edgePath}" marker-end="url('#arrow')"></path>
              </g></svg>
            </div>
            <div class="react-flow__nodes"></div>
          </div>
        </div>
        <div class="react-flow__minimap"></div>
        <div class="react-flow__controls"></div>
        <div class="react-flow__attribution"></div>
      </div>
    </div>
    ${extraCanvas ? `<div class="react-flow" id="other"><div class="react-flow__edges"></div></div>` : ''}
  `;
  return document.getElementById('host');
}

function withBBox(el, box) {
  el.getBBox = () => box;
  return el;
}

describe('resolveCanvasRoot', () => {
  it('captures the canvas inside the given host, not another one in the page', () => {
    const host = canvasMarkup({ extraCanvas: true });
    const root = resolveCanvasRoot(host);
    expect(root).toBe(host.querySelector('.react-flow'));
    expect(root.id).not.toBe('other');
  });

  it('accepts a React ref, and a document', () => {
    const host = canvasMarkup();
    expect(resolveCanvasRoot({ current: host })).toBe(host.querySelector('.react-flow'));
    expect(resolveCanvasRoot(document)).toBe(host.querySelector('.react-flow'));
  });

  it('prefers a canvas that is actually laid out', () => {
    const host = canvasMarkup({ extraCanvas: true });
    const hidden = host.querySelector('.react-flow');
    const shown = document.getElementById('other');
    hidden.getClientRects = () => [];
    shown.getClientRects = () => [{ width: 10, height: 10 }];
    expect(resolveCanvasRoot(document)).toBe(shown);
  });

  it('returns null when there is no canvas', () => {
    document.body.innerHTML = '<div></div>';
    expect(resolveCanvasRoot(document)).toBe(null);
    expect(resolveCanvasRoot(null)).toBe(null);
  });
});

describe('measureEdgeBoxes', () => {
  it('records each edge content box, keyed by edge id, and skips the marker svg', () => {
    const host = canvasMarkup();
    const g = host.querySelector('g[data-id]');
    withBBox(g, { x: 60, y: 120, width: 440, height: 140 });
    const boxes = measureEdgeBoxes(host.querySelector('.react-flow'));
    expect([...boxes.keys()]).toEqual(['e1']);
    expect(boxes.get('e1')).toEqual({ x: 60, y: 120, w: 440, h: 140 });
  });

  it('skips an edge the browser cannot measure (no getBBox, or empty)', () => {
    const host = canvasMarkup();
    expect(measureEdgeBoxes(host).size).toBe(0);
    withBBox(host.querySelector('g[data-id]'), { x: 0, y: 0, width: 0, height: 0 });
    expect(measureEdgeBoxes(host).size).toBe(0);
  });
});

describe('prepareClonedCanvas', () => {
  let clone;
  beforeEach(() => {
    const host = canvasMarkup();
    clone = host.querySelector('.react-flow').cloneNode(true);
  });

  it('sizes an edge svg to its content, 1:1 where the paths already are', () => {
    const boxes = new Map([['e1', { x: 60, y: 120, w: 440, h: 140 }]]);
    const res = prepareClonedCanvas(clone, { boxes });
    expect(res.edgesFixed).toBe(1);
    const svg = Array.from(clone.querySelectorAll(EDGE_SVG_SELECTOR))
      .find(s => !s.classList.contains('react-flow__marker'));
    const pad = 12;
    expect(Number(svg.getAttribute('width'))).toBe(440 + pad * 2);
    expect(Number(svg.getAttribute('height'))).toBe(140 + pad * 2);
    expect(svg.getAttribute('viewBox')).toBe(`${60 - pad} ${120 - pad} ${440 + pad * 2} ${140 + pad * 2}`);
    // The CSS box is what html2canvas draws the serialised image into.
    expect(svg.style.width).toBe(`${440 + pad * 2}px`);
    expect(svg.style.height).toBe(`${140 + pad * 2}px`);
    expect(svg.style.left).toBe(`${60 - pad}px`);
    expect(svg.style.top).toBe(`${120 - pad}px`);
    expect(svg.style.overflow).toBe('visible');
  });

  it('inlines the marker defs the arrowheads reference, and does not double them', () => {
    const boxes = new Map([['e1', { x: 0, y: 0, w: 100, h: 100 }]]);
    const edgeSvg = () => Array.from(clone.querySelectorAll(EDGE_SVG_SELECTOR))
      .find(s => !s.classList.contains('react-flow__marker'));
    prepareClonedCanvas(clone, { boxes });
    expect(edgeSvg().querySelectorAll('defs marker#arrow').length).toBe(1);
    // A second pass over an already-prepared clone must not stack defs.
    prepareClonedCanvas(clone, { boxes });
    expect(edgeSvg().querySelectorAll('defs').length).toBe(1);
  });

  it('leaves an unmeasured edge alone rather than inventing a size', () => {
    const res = prepareClonedCanvas(clone, { boxes: new Map() });
    expect(res.edgesFixed).toBe(0);
    expect(res.edgesSkipped).toBe(1);
    const edgeSvg = Array.from(clone.querySelectorAll(EDGE_SVG_SELECTOR))
      .find(s => !s.classList.contains('react-flow__marker'));
    expect(edgeSvg.getAttribute('width')).toBe(null);
  });

  it('removes the canvas chrome that is not part of the diagram', () => {
    const res = prepareClonedCanvas(clone, {});
    expect(res.chromeRemoved).toBe(3);
    expect(clone.querySelector('.react-flow__minimap')).toBe(null);
    expect(clone.querySelector('.react-flow__controls')).toBe(null);
    expect(clone.querySelector('.react-flow__attribution')).toBe(null);
  });

  it('gives the dot grid the canvas size it needs to be drawn at all', () => {
    const res = prepareClonedCanvas(clone, { canvasSize: { w: 639, h: 620 } });
    expect(res.backgroundFixed).toBe(true);
    const bg = clone.querySelector('.react-flow__background');
    expect(bg.getAttribute('width')).toBe('639');
    expect(bg.getAttribute('height')).toBe('620');
    expect(bg.style.width).toBe('639px');
  });

  it('does nothing without a document', () => {
    expect(prepareClonedCanvas(null).edgesFixed).toBe(0);
  });
});

describe('getModelImageDataUrl', () => {
  const drawing = {
    toDataURL: () => 'data:image/png;base64,AAA',
  };

  beforeEach(() => {
    html2canvas.mockReset();
    html2canvas.mockResolvedValue(drawing);
  });

  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('captures the clipped canvas root with its own background, and prepares the clone', async () => {
    const host = canvasMarkup();
    const root = host.querySelector('.react-flow');
    const g = root.querySelector('g[data-id]');
    withBBox(g, { x: 60, y: 120, width: 440, height: 140 });
    root.getBoundingClientRect = () => ({ width: 500, height: 400, top: 0, left: 0, right: 500, bottom: 400 });

    const url = await getModelImageDataUrl({ root: { current: host } });

    expect(url).toBe('data:image/png;base64,AAA');
    expect(html2canvas).toHaveBeenCalledTimes(1);
    const [el, options] = html2canvas.mock.calls[0];
    // `.react-flow`, not `.react-flow__renderer`: the clip lives on the root,
    // and html2canvas only clips what is inside the element it is given.
    expect(el).toBe(root);
    expect(options.backgroundColor).toBe(null); // the theme's canvas colour, not white
    expect(options.scale).toBe(2);

    const clonedDoc = document.implementation.createHTMLDocument('clone');
    clonedDoc.body.innerHTML = root.outerHTML;
    options.onclone(clonedDoc);
    const edge = Array.from(clonedDoc.querySelectorAll(EDGE_SVG_SELECTOR))
      .find(s => !s.classList.contains('react-flow__marker'));
    expect(edge.getAttribute('width')).not.toBe(null);
  });

  it('returns null when there is no canvas to capture', async () => {
    document.body.innerHTML = '<div></div>';
    expect(await getModelImageDataUrl()).toBe(null);
    expect(html2canvas).not.toHaveBeenCalled();
  });

  it('uses the captured canvas own marker definitions and background when another canvas coexists', async () => {
    const host = canvasMarkup();
    const root = host.querySelector('.react-flow');
    withBBox(root.querySelector('g[data-id]'), { x: -300, y: -120, width: 440, height: 140 });
    root.getBoundingClientRect = () => ({ width: 500, height: 400 });
    await getModelImageDataUrl({ root, backgroundColor: '#080c10' });
    const options = html2canvas.mock.calls[0][1];
    expect(options.backgroundColor).toBe('#080c10');
    const clone = document.implementation.createHTMLDocument('clone');
    clone.body.innerHTML = `<div class="react-flow"><svg class="react-flow__background"></svg>
      <svg class="react-flow__marker"><defs><marker id="wrong-arrow"></marker></defs></svg></div>${root.outerHTML}`;
    const captured = clone.querySelectorAll('.react-flow')[1];
    options.onclone(clone, captured);
    const edge = [...captured.querySelectorAll(EDGE_SVG_SELECTOR)].find(svg => !svg.classList.contains('react-flow__marker'));
    expect(edge.querySelector('marker').id).toBe('arrow');
    expect(edge.getAttribute('viewBox')).toBe('-312 -132 464 164');
    expect(captured.querySelector('.react-flow__background').getAttribute('width')).toBe('500');
    expect(clone.querySelector('.react-flow__background').hasAttribute('width')).toBe(false);
    expect(root.querySelector('.react-flow__controls')).toBeTruthy();
  });

  it('returns null when the capture fails, instead of throwing at the caller', async () => {
    canvasMarkup();
    html2canvas.mockRejectedValue(new Error('unsupported color'));
    expect(await getModelImageDataUrl()).toBe(null);
  });

  it('throws a StaleAppError when the capture code cannot be loaded, so the caller can ask for a reload', async () => {
    canvasMarkup();
    vi.resetModules();
    vi.doMock('html2canvas', () => { throw new TypeError('Failed to load module script: text/html'); });
    try {
      const fresh = await import('../../src/ui/visual-designer/canvasExport.js');
      await expect(fresh.getModelImageDataUrl()).rejects.toMatchObject({ name: 'StaleAppError' });
    } finally {
      vi.doUnmock('html2canvas');
      vi.resetModules();
    }
  });
});
