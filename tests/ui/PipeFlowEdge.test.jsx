import { describe, test, expect, afterEach, vi } from 'vitest';
import { render, cleanup } from '@testing-library/react';

// Same isolation approach as CausalLinkEdge.test.jsx — jsdom has no layout
// engine, so ResizeObserver never fires and React Flow's node registration
// never completes, meaning PipeFlowEdge's own `!sourceNode || !targetNode`
// early-return would otherwise make it render nothing at all under this
// repo's test setup. useInternalNode is mocked to bypass that; BaseEdge
// itself is kept real (spread from the actual module) since, unlike
// EdgeLabelRenderer, it's a plain presentational component with no live
// store dependency.
vi.mock('@xyflow/react', async () => {
  const actual = await vi.importActual('@xyflow/react');
  return {
    ...actual,
    useInternalNode: id => ({
      id,
      type: id === 'n1' ? 'stock' : 'flow',
      measured: { width: 84, height: 84 },
      internals: { positionAbsolute: { x: id === 'n1' ? 0 : 300, y: 0 } },
      data: {},
    }),
  };
});

const { default: PipeFlowEdge } = await import('../../src/ui/visual-designer/edges/PipeFlowEdge.jsx');
const { PIPE_STROKE_COLOR } = await import('../../src/ui/visual-designer/edges/pipeStyle.js');

afterEach(cleanup);

function renderPipe() {
  // stroke color comes from VisualDesigner.jsx's defaultEdgeOptions in the
  // real app (React Flow merges it onto every edge that doesn't set its
  // own `style`, then passes the result down as this `style` prop) — pass
  // the same shape directly here since this test renders the edge
  // component in isolation, without that merge step.
  const { container } = render(<PipeFlowEdge id="e1" source="n1" target="n2" style={{ stroke: PIPE_STROKE_COLOR, strokeWidth: 2 }} markerEnd="url(#m)" />);
  // BaseEdge itself renders TWO paths — the real visible one
  // ('react-flow__edge-path') and an invisible, wider click hit-area
  // ('react-flow__edge-interaction', interactionWidth defaults to 20).
  // PipeFlowEdge's own decorative inner stroke is the one <path> with
  // neither class.
  const outer = container.querySelector('path.react-flow__edge-path');
  const hitArea = container.querySelector('path.react-flow__edge-interaction');
  const inner = [...container.querySelectorAll('path')].find(p => p !== outer && p !== hitArea);
  return { container, outer, hitArea, inner };
}

// 2G1 (ADR-031/UX-03): classic double-line pipe effect — the same curve
// rendered twice, a heavy outer stroke in the pipe color and a narrower
// inner stroke in the canvas background color on top of it.
describe('PipeFlowEdge — double-line pipe rendering (2G1)', () => {
  test('renders BaseEdge\'s outer path plus exactly one decorative inner path, sharing the same "d"', () => {
    const { outer, inner } = renderPipe();
    expect(outer).toBeTruthy();
    expect(inner).toBeTruthy();
    expect(inner.getAttribute('d')).toBe(outer.getAttribute('d'));
  });

  test('the outer path is heavier than the old 2px pipe and keeps the pipe color', () => {
    const { outer } = renderPipe();
    expect(outer.style.stroke).toBe(PIPE_STROKE_COLOR);
    expect(parseFloat(outer.style.strokeWidth)).toBeGreaterThan(2);
  });

  test('the outer path carries the id and markerEnd (it is the real, interactive edge)', () => {
    const { outer } = renderPipe();
    expect(outer.getAttribute('id')).toBe('e1');
    expect(outer.getAttribute('marker-end')).toBe('url(#m)');
  });

  test('the inner path is narrower than the outer one and has no marker/id/pointer events (purely decorative)', () => {
    const { outer, inner } = renderPipe();
    const outerWidth = parseFloat(outer.style.strokeWidth);
    const innerWidth = parseFloat(inner.getAttribute('stroke-width'));
    expect(innerWidth).toBeLessThan(outerWidth);
    expect(inner.getAttribute('id')).toBeFalsy();
    expect(inner.getAttribute('marker-end')).toBeNull();
    expect(inner.getAttribute('pointer-events')).toBe('none');
  });

  test('the inner path is NOT the pipe color (it stands in for the canvas background, not the pipe itself)', () => {
    const { inner } = renderPipe();
    expect(inner.getAttribute('stroke')).not.toBe(PIPE_STROKE_COLOR);
  });

  test('no replay dots outside a replay (no data.flowRate)', () => {
    const { container } = renderPipe();
    expect(container.querySelector('[data-testid="pipe-flow-dots"]')).toBeNull();
  });

  test('replay: a positive flow draws dots running forward along the same path', () => {
    const { container } = render(<PipeFlowEdge id="e1" source="n1" target="n2" style={{ stroke: PIPE_STROKE_COLOR }} data={{ flowRate: 0.6, replayPlaying: true }} />);
    const dots = container.querySelector('[data-testid="pipe-flow-dots"]');
    expect(dots).toBeTruthy();
    expect(dots.getAttribute('data-direction')).toBe('forward');
    expect(dots.getAttribute('d')).toBe(container.querySelector('path.react-flow__edge-path').getAttribute('d'));
    expect(dots.getAttribute('pointer-events')).toBe('none');
  });

  test('replay: a negative flow runs its dots in reverse, in a different colour', () => {
    const fwd = render(<PipeFlowEdge id="e1" source="n1" target="n2" style={{}} data={{ flowRate: 0.6 }} />);
    const fwdStroke = fwd.container.querySelector('[data-testid="pipe-flow-dots"]').getAttribute('stroke');
    cleanup();
    const { container } = render(<PipeFlowEdge id="e1" source="n1" target="n2" style={{}} data={{ flowRate: -0.6 }} />);
    const dots = container.querySelector('[data-testid="pipe-flow-dots"]');
    expect(dots.getAttribute('data-direction')).toBe('reverse');
    expect(dots.getAttribute('stroke')).not.toBe(fwdStroke);
  });

  test('replay: a zero flow shows no dots', () => {
    const { container } = render(<PipeFlowEdge id="e1" source="n1" target="n2" style={{}} data={{ flowRate: 0 }} />);
    expect(container.querySelector('[data-testid="pipe-flow-dots"]')).toBeNull();
  });

  test('renders nothing when a node has not mounted yet (e.g. mid-delete) — unchanged from before', async () => {
    vi.doMock('@xyflow/react', async () => {
      const actual = await vi.importActual('@xyflow/react');
      return { ...actual, useInternalNode: () => undefined };
    });
    vi.resetModules();
    const { default: FreshPipeFlowEdge } = await import('../../src/ui/visual-designer/edges/PipeFlowEdge.jsx');
    const { container } = render(<FreshPipeFlowEdge id="e1" source="n1" target="n2" style={{}} />);
    expect(container.querySelectorAll('path').length).toBe(0);
  });
});
