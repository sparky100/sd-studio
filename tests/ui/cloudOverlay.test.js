import { describe, test, expect } from 'vitest';
import { buildCloudOverlay, cloudNodeId, parseCloudNodeId, CLOUD_SRC_PREFIX, CLOUD_DST_PREFIX } from '../../src/ui/visual-designer/cloudOverlay.js';
import { runSDAwareLayoutPipeline } from '../../src/ui/visual-designer/layoutPipeline.js';

function stockNode(id, x) {
  return { id, type: 'stock', position: { x, y: 0 } };
}
function flowNode(id, x) {
  return { id, type: 'flow', position: { x, y: 0 } };
}

describe('cloudNodeId / parseCloudNodeId', () => {
  test('round-trips flowId + field through the id encoding', () => {
    expect(parseCloudNodeId(cloudNodeId('f1', 'sourceStockId'))).toEqual({ flowId: 'f1', field: 'sourceStockId' });
    expect(parseCloudNodeId(cloudNodeId('f1', 'destStockId'))).toEqual({ flowId: 'f1', field: 'destStockId' });
  });

  test('a flow id containing a hyphen still round-trips (prefix match, not split)', () => {
    expect(parseCloudNodeId(cloudNodeId('flow-with-hyphens', 'destStockId'))).toEqual({ flowId: 'flow-with-hyphens', field: 'destStockId' });
  });

  test('returns null for a non-cloud id, and for non-string input', () => {
    expect(parseCloudNodeId('s1')).toBeNull();
    expect(parseCloudNodeId(undefined)).toBeNull();
    expect(parseCloudNodeId(null)).toBeNull();
  });

  test('the two prefixes are distinct', () => {
    expect(CLOUD_SRC_PREFIX).not.toBe(CLOUD_DST_PREFIX);
  });
});

describe('buildCloudOverlay — graph-build produces the right clouds (2G2)', () => {
  test('a fully-connected flow gets no clouds', () => {
    const flows = [{ id: 'f1', sourceStockId: 's1', destStockId: 's2' }];
    const liveNodes = [stockNode('s1', 0), flowNode('f1', 100), stockNode('s2', 200)];
    const { nodes, edges } = buildCloudOverlay(flows, liveNodes);
    expect(nodes).toEqual([]);
    expect(edges).toEqual([]);
  });

  test('a flow missing only sourceStockId gets exactly one source-side cloud', () => {
    const flows = [{ id: 'f1', sourceStockId: null, destStockId: 's2' }];
    const liveNodes = [flowNode('f1', 100), stockNode('s2', 200)];
    const { nodes, edges } = buildCloudOverlay(flows, liveNodes);
    expect(nodes).toHaveLength(1);
    expect(nodes[0].id).toBe(cloudNodeId('f1', 'sourceStockId'));
    expect(nodes[0].type).toBe('cloud');
    expect(nodes[0].data).toEqual({ flowId: 'f1', field: 'sourceStockId' });
    // A source-side cloud is the pipe's SOURCE (material flows cloud -> flow).
    expect(edges).toHaveLength(1);
    expect(edges[0].source).toBe(nodes[0].id);
    expect(edges[0].target).toBe('f1');
    expect(edges[0].type).toBe('pipeFlow');
  });

  test('a flow missing only destStockId gets exactly one dest-side cloud, flow -> cloud', () => {
    const flows = [{ id: 'f1', sourceStockId: 's1', destStockId: null }];
    const liveNodes = [stockNode('s1', 0), flowNode('f1', 100)];
    const { nodes, edges } = buildCloudOverlay(flows, liveNodes);
    expect(nodes).toHaveLength(1);
    expect(nodes[0].id).toBe(cloudNodeId('f1', 'destStockId'));
    expect(edges[0].source).toBe('f1');
    expect(edges[0].target).toBe(nodes[0].id);
  });

  test('a fully disconnected flow gets two clouds, one per end', () => {
    const flows = [{ id: 'f1', sourceStockId: null, destStockId: null }];
    const liveNodes = [flowNode('f1', 100)];
    const { nodes, edges } = buildCloudOverlay(flows, liveNodes);
    expect(nodes).toHaveLength(2);
    expect(new Set(nodes.map(n => n.data.field))).toEqual(new Set(['sourceStockId', 'destStockId']));
    expect(edges).toHaveLength(2);
  });

  test('clouds are never draggable, marquee-selectable, or focusable', () => {
    const flows = [{ id: 'f1', sourceStockId: null, destStockId: 's2' }];
    const liveNodes = [flowNode('f1', 100), stockNode('s2', 200)];
    const { nodes } = buildCloudOverlay(flows, liveNodes);
    expect(nodes[0].draggable).toBe(false);
    expect(nodes[0].selectable).toBe(false);
    expect(nodes[0].focusable).toBe(false);
  });

  test('a flow not present in liveNodes (e.g. hidden/collapsed) produces no clouds, no crash', () => {
    const flows = [{ id: 'f1', sourceStockId: null, destStockId: null }];
    expect(() => buildCloudOverlay(flows, [])).not.toThrow();
    expect(buildCloudOverlay(flows, []).nodes).toEqual([]);
  });

  test('multiple boundary flows each get their own clouds, independently', () => {
    const flows = [
      { id: 'f1', sourceStockId: null, destStockId: 's1' },
      { id: 'f2', sourceStockId: 's1', destStockId: null },
    ];
    const liveNodes = [flowNode('f1', 0), stockNode('s1', 100), flowNode('f2', 200)];
    const { nodes } = buildCloudOverlay(flows, liveNodes);
    expect(nodes).toHaveLength(2);
    expect(nodes.map(n => n.id).sort()).toEqual([cloudNodeId('f1', 'sourceStockId'), cloudNodeId('f2', 'destStockId')].sort());
  });

  test('a cloud is placed opposite the connected stock, continuing the pipe axis', () => {
    // Stock sits to the RIGHT of the flow -> the missing (source) end's
    // cloud should land to the LEFT, so stock->flow->cloud isn't implied
    // to double back on itself.
    const flows = [{ id: 'f1', sourceStockId: null, destStockId: 's2' }];
    const liveNodes = [flowNode('f1', 100), stockNode('s2', 300)];
    const { nodes } = buildCloudOverlay(flows, liveNodes);
    const flowCx = 100 + 84 / 2; // NODE_SHAPES.flow diameter fallback
    expect(nodes[0].position.x + 18).toBeLessThan(flowCx); // cloud center left of the flow
  });

  test('with neither end connected, source defaults left and dest defaults right', () => {
    const flows = [{ id: 'f1', sourceStockId: null, destStockId: null }];
    const liveNodes = [flowNode('f1', 100)];
    const { nodes } = buildCloudOverlay(flows, liveNodes);
    const src = nodes.find(n => n.data.field === 'sourceStockId');
    const dst = nodes.find(n => n.data.field === 'destStockId');
    expect(src.position.x).toBeLessThan(dst.position.x);
  });

  test('does not mutate its inputs', () => {
    const flows = [{ id: 'f1', sourceStockId: null, destStockId: 's2' }];
    const flowsCopy = JSON.parse(JSON.stringify(flows));
    const liveNodes = [flowNode('f1', 100), stockNode('s2', 200)];
    const liveNodesCopy = JSON.parse(JSON.stringify(liveNodes));
    buildCloudOverlay(flows, liveNodes);
    expect(flows).toEqual(flowsCopy);
    expect(liveNodes).toEqual(liveNodesCopy);
  });
});

// ADR-031's layout-safety analysis: clouds are never a dagre participant —
// buildCloudOverlay is called AFTER a layout pass resolves real-node
// positions (VisualDesigner.jsx's cloudOverlay memo, downstream of
// fittedNodes), and its output never feeds back into model.graph.nodes or
// any layout function. This proves that guarantee directly: computing the
// cloud overlay off a layout's own output changes nothing about running
// that SAME layout again.
describe('buildCloudOverlay never perturbs dagre\'s output for real nodes', () => {
  function boundaryFlowModel() {
    return {
      stocks: [{ id: 's1' }],
      // Boundary on BOTH ends here (worst case — two clouds) plus a fully
      // connected second flow, so the test covers both flow shapes at once.
      flows: [
        { id: 'f1', sourceStockId: null, destStockId: null },
        { id: 'f2', sourceStockId: 's1', destStockId: null },
      ],
      auxiliaries: [{ id: 'a1', equation: 's1' }],
      constants: [], tableFunctions: [],
      causalLinks: [{ id: 'cl1', fromId: 's1', toId: 'a1' }],
    };
  }

  test('real-node positions are identical whether or not the cloud overlay was ever computed in between', () => {
    const model = boundaryFlowModel();
    const first = runSDAwareLayoutPipeline(model);

    // Exactly what VisualDesigner.jsx's cloudOverlay memo does every
    // render: build fittedNodes-shaped objects from the layout's own
    // output and hand them to buildCloudOverlay.
    const fittedNodes = Object.entries(first.mergedNodes).map(([id, position]) => ({
      id, position,
      type: model.stocks.some(s => s.id === id) ? 'stock' : model.flows.some(f => f.id === id) ? 'flow' : 'auxiliary',
    }));
    buildCloudOverlay(model.flows, fittedNodes);

    // Re-running the SAME layout on the SAME (untouched) model must
    // produce the exact same result — nothing about calling
    // buildCloudOverlay above could have fed back into it.
    const second = runSDAwareLayoutPipeline(model);
    expect(second.mergedNodes).toEqual(first.mergedNodes);
    expect(second.positions).toEqual(first.positions);
  });
});

// A flow in a hidden or collapsed sub-model is on the node list with
// hidden: true; its clouds used to be drawn anyway, floating on their own.
describe('buildCloudOverlay — hidden flows', () => {
  test('a hidden flow gets no clouds; a visible one still does', () => {
    const flows = [{ id: 'f1', sourceStockId: null, destStockId: null }, { id: 'f2', sourceStockId: null, destStockId: null }];
    const liveNodes = [{ ...flowNode('f1', 0), hidden: true }, flowNode('f2', 300)];
    const { nodes, edges } = buildCloudOverlay(flows, liveNodes);
    expect(nodes.map(n => n.data.flowId)).toEqual(['f2', 'f2']);
    expect(edges.every(e => e.source === 'f2' || e.target === 'f2')).toBe(true);
  });
});
