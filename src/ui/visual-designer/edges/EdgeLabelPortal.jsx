import { createPortal } from 'react-dom';
import { useStore } from '@xyflow/react';

// Same as React Flow's <EdgeLabelRenderer>, which portals an edge's HTML label
// into the canvas's label layer, except that it finds that layer once. React
// Flow's version looks it up with querySelector on the whole canvas in a store
// selector, which every edge re-runs on every store update: with ~900 causal
// links that was most of the time taken to select a node.
const layerByDomNode = new WeakMap();

function selectLabelLayer(s) {
  const domNode = s.domNode;
  if (!domNode) return null;
  const cached = layerByDomNode.get(domNode);
  if (cached?.isConnected) return cached;
  const layer = domNode.querySelector('.react-flow__edgelabel-renderer');
  if (layer) layerByDomNode.set(domNode, layer);
  return layer;
}

export default function EdgeLabelPortal({ children }) {
  const layer = useStore(selectLabelLayer);
  return layer ? createPortal(children, layer) : null;
}
