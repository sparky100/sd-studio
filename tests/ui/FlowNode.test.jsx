import { describe, test, expect, afterEach } from 'vitest';
import { render, cleanup } from '@testing-library/react';
import { ReactFlowProvider } from '@xyflow/react';
import FlowNode from '../../src/ui/visual-designer/nodes/FlowNode.jsx';
import { NODE_SHAPES } from '../../src/ui/visual-designer/nodeShapes.js';

afterEach(cleanup);

// FlowNode's <Handle>s (@xyflow/react) need a live zustand store from a
// ReactFlowProvider ancestor to render at all — every other node-kind test
// in this codebase either renders through the full VisualDesigner (which
// sets one up internally) or, for an edge component, mocks useInternalNode
// entirely; a plain node component rendered standalone needs this instead.
// ReactFlowProvider itself renders no DOM of its own (pure context), so
// container.firstChild below is still FlowNode's own root element.
function renderFlowNode(data, selected = false) {
  return render(<ReactFlowProvider><FlowNode data={data} selected={selected} /></ReactFlowProvider>);
}

// 2G3 (ADR-031/UX-01): guardrail against NODE_SHAPES.flow and FlowNode's
// own rendered size silently drifting apart — exactly the "two places
// must agree by convention" risk the layout-safety analysis calls out.
// jsdom has no real layout engine (no ResizeObserver-driven measurement),
// so this compares the SOURCE-level declared values (the root element's
// own inline width/minHeight) rather than an actually-computed pixel
// bounding box — the failure mode this guards against (someone changes
// one declaration but not the other) shows up here just as reliably.
describe('FlowNode — measured bounding box matches NODE_SHAPES.flow (2G3 guardrail)', () => {
  test('root width/minHeight equal NODE_SHAPES.flow.width/height', () => {
    const { container } = renderFlowNode({ name: 'Inflow' });
    const root = container.firstChild;
    expect(parseFloat(root.style.width)).toBe(NODE_SHAPES.flow.width);
    expect(parseFloat(root.style.minHeight)).toBe(NODE_SHAPES.flow.height);
  });

  test('NODE_SHAPES.flow itself is a rect (not circle) — the actual 2G3 shape change', () => {
    expect(NODE_SHAPES.flow.shape).toBe('rect');
  });
});

describe('FlowNode — valve-on-pipe rendering (2G3)', () => {
  test('renders the bow-tie valve glyph (2B\'s IconKindFlow shape) by default', () => {
    const { container } = renderFlowNode({ name: 'Inflow' });
    // The bow-tie: a horizontal line plus two triangular <path>s meeting
    // at the center — same geometry as Icon.jsx's IconKindFlow.
    expect(container.querySelector('svg line')).toBeTruthy();
    expect(container.querySelectorAll('svg path').length).toBeGreaterThanOrEqual(2);
  });

  test('shows the variable name', () => {
    const { getByText } = renderFlowNode({ name: 'Adoption Rate' });
    expect(getByText('Adoption Rate')).toBeTruthy();
  });

  test('falls back to the generic "Flow" placeholder with no name', () => {
    const { getByText } = renderFlowNode({});
    expect(getByText('Flow')).toBeTruthy();
  });

  test('shows the scrub value to three significant figures when data.scrubValue is a number', () => {
    const { getByText, queryByText } = renderFlowNode({ name: 'Inflow', scrubValue: 42.74 });
    expect(getByText('42.7')).toBeTruthy();
    expect(queryByText('42.74')).toBeNull();
  });

  test('renders a sparkline once scrubHistory has at least 5 points, not before', () => {
    const short = renderFlowNode({ name: 'Inflow', scrubHistory: [1, 2, 3, 4] });
    expect(short.container.querySelector('polyline')).toBeNull();
    cleanup();
    const long = renderFlowNode({ name: 'Inflow', scrubHistory: [1, 2, 3, 4, 5] });
    expect(long.container.querySelector('polyline')).toBeTruthy();
  });

  test('always reserves the same fixed-height value/sparkline slot, empty in Design and filled in Run', () => {
    const design = renderFlowNode({ name: 'Inflow' });
    const designSlot = design.container.querySelector('[data-testid="node-value-slot"]');
    expect(designSlot).toBeTruthy();
    expect(designSlot.style.height).toBe('12px');
    expect(designSlot.querySelector('[data-testid="node-value"]')).toBeNull();
    expect(designSlot.querySelector('polyline')).toBeNull();
    cleanup();
    const run = renderFlowNode({ name: 'Inflow', scrubValue: 42.7, scrubHistory: [1, 2, 3, 4, 5] });
    const runSlot = run.container.querySelector('[data-testid="node-value-slot"]');
    expect(runSlot.style.height).toBe(designSlot.style.height);
    expect(runSlot.querySelector('[data-testid="node-value"]')).toBeTruthy();
    expect(runSlot.querySelector('polyline')).toBeTruthy();
  });

  test('exposes both target handles (left/top) and both source handles (right/bottom), unchanged from before', () => {
    const { container } = renderFlowNode({ name: 'Inflow' });
    const handles = [...container.querySelectorAll('.react-flow__handle')];
    expect(handles).toHaveLength(4);
  });

  test('selection is a background/shadow highlight, not a border-color swap (there is no permanent border to swap)', () => {
    const unselected = renderFlowNode({ name: 'Inflow' }, false);
    expect(unselected.container.firstChild.style.background).toBe('transparent');
    expect(unselected.container.firstChild.style.boxShadow).toBe('none');
    cleanup();
    const selected = renderFlowNode({ name: 'Inflow' }, true);
    expect(selected.container.firstChild.style.background).not.toBe('transparent');
    expect(selected.container.firstChild.style.boxShadow).not.toBe('none');
  });
});
