// Satellite constants — a constant referenced by exactly one equation
// renders docked to that consumer instead of as an independent free node
// with its own edge (Ticket 2 of the Loop Canvas Layout series — see
// docs/decisions/ADR-026-satellite-constants-and-pinning.md). Pure module,
// no React/DOM dependency, same convention as ghosts.js/autoLayout.js.
//
// Unlike a ghost (ADR-015, an EXTRA placement of a variable alongside its
// primary), a satellite constant has no separate identity: the SAME React
// Flow node (same id, same model.constants row, same 'constant' type —
// see ConstantNode.jsx's `data.docked` branch) simply renders smaller and
// at a position computed relative to its consumer instead of its own
// stored graph.nodes entry. This means every existing id-based lookup
// (select/resolveVariableId/getNodeType/onNodeClick, rename, sub-model
// container bounding-box math, duplicate/delete) keeps working completely
// unchanged — a satellite is a different RENDERING of the exact same
// variable, never a second thing to resolve. Docking is purely a
// render-time transform, same as buildSubModelContainers'
// live-refit pattern (VisualDesigner.jsx's fittedNodes) — it never writes
// into model.graph.nodes, so a demoted-back-to-full-node constant simply
// reverts to whatever independent position it already had.

import { NODE_SHAPES, DEFAULT_SHAPE } from './nodeShapes.js';
import { classifyVariableReferences } from '../../engine/variableUsage.js';

// A docked chip's own fixed footprint, used both for fan/stack placement
// math here and by ConstantNode.jsx's docked-mode CSS — the two must be
// kept in sync by convention, same as NODE_SHAPES.constant's comment
// already requires for the full-circle rendering.
export const SATELLITE_CHIP_WIDTH = 100;
export const SATELLITE_CHIP_HEIGHT = 42;
const DOCK_GAP = 6; // vertical gap between the consumer's bottom edge and the chip row
const CHIP_GAP = 4; // horizontal gap between fanned siblings

// The footprint of a consumer's docked chip row — width of the fanned row
// (mirrors dockedPosition's own rowWidth math) and how far it extends below
// the consumer's own bottom edge (DOCK_GAP + one chip's height). Single
// source of truth (ADR-030) for every other module that needs to reserve
// this space rather than let an edge/layout treat the chip row as if it
// weren't there: laneLayout.js's lane bounds/spacing and edgeGeometry.js's
// avoidChipRow (edge attachment).
export function chipRowExtent(count) {
  if (!count) return { width: 0, height: 0 };
  return {
    width: count * SATELLITE_CHIP_WIDTH + (count - 1) * CHIP_GAP,
    height: DOCK_GAP + SATELLITE_CHIP_HEIGHT,
  };
}

// Map<constantId, consumerId> — every constant currently docked because
// exactly one stock/flow/auxiliary equation references it (a table
// function's input-variable reference, a causal link, a reference mode,
// and a goal are all deliberately NOT equation references for this
// purpose — see classifyVariableReferences' own `breaking`/`cascade`
// split in variableUsage.js; only `breaking`, i.e. `via === 'equation'`,
// counts). A constant with zero or 2+ equation references is never
// included here and stays a full node.
//
// Built from classifyVariableReferences, which live-scans equation TEXT
// (findIdentifierSpans) rather than reading model.causalLinks —
// deliberately: causalLinks is confirmed additive-only
// (equationCausalLinks.js never removes a link when a reference is edited
// away), so it can be stale. This is why satellite status is always
// correct immediately after an equation edit with no extra invalidation
// step needed — VisualDesigner.jsx recomputes this on every model change
// the same way it already recomputes every other model-derived memo.
export function classifySatelliteConstants(model) {
  const map = new Map();
  for (const c of (model.constants || [])) {
    const { breaking } = classifyVariableReferences(model, c.id);
    if (breaking.length === 1) map.set(c.id, breaking[0].id);
  }
  return map;
}

function consumerBox(consumerNode) {
  const shape = NODE_SHAPES[consumerNode.type] || DEFAULT_SHAPE;
  const w = consumerNode.measured?.width ?? (shape.shape === 'circle' ? shape.diameter : shape.width);
  const h = consumerNode.measured?.height ?? (shape.shape === 'circle' ? shape.diameter : shape.height);
  return { left: consumerNode.position.x, top: consumerNode.position.y, width: w, height: h };
}

// {x,y} top-left for the `index`-th of `count` chips fanned in one
// horizontal row, centered under the consumer's own horizontal center.
// Deterministic given (consumer position/size, index, count) — two
// satellites of the same consumer never swap slots between renders unless
// the docked SET for that consumer actually changes (see
// applySatelliteDocking's sibling ordering).
export function dockedPosition(consumerNode, index, count) {
  const box = consumerBox(consumerNode);
  const rowWidth = count * SATELLITE_CHIP_WIDTH + (count - 1) * CHIP_GAP;
  const rowLeft = box.left + box.width / 2 - rowWidth / 2;
  return { x: rowLeft + index * (SATELLITE_CHIP_WIDTH + CHIP_GAP), y: box.top + box.height + DOCK_GAP };
}

// Applies live docking to a React Flow node array (VisualDesigner.jsx's
// `nodes` hook state, or any array in that shape): every node whose id is
// a key in `satelliteByConstantId` gets repositioned under its consumer,
// marked `draggable: false` (a docked chip has no independent position to
// drag — see the module comment) and `data.docked: true` (ConstantNode.jsx
// branches on this). Every other node passes through with its EXACT
// original object reference, so this is cheap to call every render
// (VisualDesigner.jsx's fittedNodes memo) without churning unrelated nodes.
//
// A satellite whose consumer node is itself currently hidden (e.g. the
// consumer's sub-model is collapsed while the constant's own isn't — a
// rare cross-sub-model edge case) is hidden too, rather than rendered as a
// chip floating with nothing visible to dock to.
export function applySatelliteDocking(liveNodes, satelliteByConstantId, { visibleTypes = null, hiddenElementIds = new Set() } = {}) {
  if (satelliteByConstantId.size === 0) return liveNodes;
  const nodeById = new Map(liveNodes.map(n => [n.id, n]));
  const kinds = visibleTypes && new Set(visibleTypes);

  // Group by consumer, preserving classifySatelliteConstants' own
  // model.constants iteration order (Map preserves insertion order) for a
  // stable left-to-right fan.
  // Only chips that will actually be drawn take a slot in the fan and count
  // towards the consumer's dockedChipCount. A chip is not drawn when
  // constants are off-canvas (visibleTypes, Structure view) or that constant
  // was hidden by hand. Counting it anyway made edge attachment
  // (avoidChipRow) stop every link at the bottom of an invisible chip row,
  // so links into the consumer ended in empty space below it.
  const chipShown = constantId => (!kinds || kinds.has('constant')) && !hiddenElementIds.has(constantId);
  const siblingsByConsumer = new Map();
  for (const [constantId, consumerId] of satelliteByConstantId) {
    if (!nodeById.has(constantId)) continue; // defensive — a stale id should never crash this
    if (!chipShown(constantId)) continue;
    const list = siblingsByConsumer.get(consumerId) || [];
    list.push(constantId);
    siblingsByConsumer.set(consumerId, list);
  }

  return liveNodes.map(n => {
    const consumerId = satelliteByConstantId.get(n.id);
    if (consumerId) {
      const consumerNode = nodeById.get(consumerId);
      if (!consumerNode) return n; // dangling reference (shouldn't happen) — leave as an ordinary free node rather than crash
      // A chip that isn't drawn keeps a nominal slot of its own; where it
      // sits doesn't matter, only that it doesn't push shown chips aside.
      const siblings = siblingsByConsumer.get(consumerId) || [n.id];
      const index = Math.max(0, siblings.indexOf(n.id));
      const position = dockedPosition(consumerNode, index, siblings.includes(n.id) ? siblings.length : 1);
      const consumerHidden = consumerNode.hidden || (kinds && !kinds.has(consumerNode.type)) || hiddenElementIds.has(consumerId);
      return { ...n, position, draggable: false, ...(consumerHidden ? { hidden: true } : {}),
        data: { ...n.data, docked: true, dockedConsumerId: consumerId,
          undockedPosition: n.data?.undockedPosition || n.position } };
    }
    // Not a satellite constant itself — but it may BE a consumer that one
    // or more satellites dock under. Stamping dockedChipCount here (rather
    // than a separate pass) lets edge attachment (edgeGeometry.js's
    // avoidChipRow, ADR-030) know to nudge an incoming/outgoing edge's
    // attachment point clear of the chip row when it's genuinely
    // approaching from underneath, instead of landing on it. Only produces
    // a new object when the count actually differs, so an unrelated node's
    // identity is preserved.
    const siblings = siblingsByConsumer.get(n.id);
    const count = siblings ? siblings.length : 0;
    if ((n.data?.dockedChipCount || 0) === count) return n;
    return { ...n, data: { ...n.data, dockedChipCount: count } };
  });
}

// Enclosure only: never replace data.subModelId, which still controls model
// membership, collapsed ports, hiding and saved independent coordinates.
// Ghosts keep their own explicit placement and existing logical behaviour.
export function visualHostId(node, nodeById) {
  if (node.data?.docked && !node.data?.isGhost) {
    const consumer = nodeById.get(node.data.dockedConsumerId);
    if (consumer) return consumer.data?.subModelId || null;
  }
  return node.data?.subModelId || null;
}

// True when an edge is a docked satellite's own absorbed connection to its
// consumer — VisualDesigner.jsx's edge-building filter uses this to skip
// drawing it entirely (see that file's own comment on why: the chip's
// physical proximity IS the connection now). Extracted as its own pure
// predicate — matching laneLayout.js's edgeCrossesLane — because no edge
// ever renders as a DOM node under this repo's jsdom test setup at all
// (ResizeObserver never fires, so React Flow's internal node registration
// never completes and every edge component early-returns null; confirmed
// while building Ticket 3's own cross-lane-edge tests), so the decision
// needs a verification path that doesn't depend on that.
export function isDockedSatelliteEdge(source, target, satelliteByConstantId) {
  return satelliteByConstantId.get(source) === target;
}
