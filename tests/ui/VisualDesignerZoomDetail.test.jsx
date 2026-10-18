import { describe, test, expect, beforeAll, afterEach } from 'vitest';
import { render, fireEvent, cleanup, waitFor } from '@testing-library/react';
import VisualDesigner, { MIN_ZOOM, LOW_DETAIL_ZOOM } from '../../src/ui/visual-designer/VisualDesigner.jsx';
import SubModelNode from '../../src/ui/visual-designer/nodes/SubModelNode.jsx';
import { ReactFlowProvider } from '@xyflow/react';

beforeAll(() => {
  global.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
});
afterEach(() => { cleanup(); localStorage.clear(); });

const model = {
  stocks: [{ id: 's1', name: 'reservoir', units: '', initialEquation: '100' }],
  flows: [], auxiliaries: [], constants: [], tableFunctions: [], causalLinks: [],
  graph: { nodes: {}, edges: [] },
  experimentDefaults: {},
};

function canvasWrapper(container) {
  return container.querySelector('.react-flow').parentElement;
}

// Large models couldn't be fitted on screen: Fit view never zooms below
// minZoom, which was 0.5. Far out, the canvas switches to an overview look.
describe('Zooming far out', () => {
  test('the zoom floor allows a large model to be fitted, with the overview look kicking in before it', () => {
    expect(MIN_ZOOM).toBeLessThanOrEqual(0.1);
    expect(LOW_DETAIL_ZOOM).toBeGreaterThan(MIN_ZOOM);
  });

  test('the canvas tracks the zoom and switches to the overview look once zoomed far out', async () => {
    const { container, getByTitle } = render(<VisualDesigner model={model} />);
    const wrapper = canvasWrapper(container);
    await waitFor(() => expect(wrapper.style.getPropertyValue('--sd-inv-zoom')).not.toBe(''));
    expect(wrapper.classList.contains('sd-low-detail')).toBe(false);
    for (let i = 0; i < 12; i++) fireEvent.click(getByTitle('Zoom Out'));
    await waitFor(() => expect(wrapper.classList.contains('sd-low-detail')).toBe(true));
    expect(Number(wrapper.style.getPropertyValue('--sd-inv-zoom'))).toBeGreaterThan(1 / LOW_DETAIL_ZOOM);
  });
});

describe('Sub-model overview title', () => {
  test('expanded and collapsed sub-models carry a large title for the overview look', () => {
    for (const collapsed of [false, true]) {
      const { container, unmount } = render(
        <ReactFlowProvider><SubModelNode id="sm1" data={{ name: 'Heat', color: '#3498DB', collapsed, memberCount: 3 }} selected={false} /></ReactFlowProvider>
      );
      const title = container.querySelector('.sd-overview-title');
      expect(title?.textContent).toBe('Heat');
      expect(title.getAttribute('aria-hidden')).toBe('true');
      unmount();
    }
  });
});
