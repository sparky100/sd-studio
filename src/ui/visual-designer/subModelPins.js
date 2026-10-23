// Port pins on a COLLAPSED sub-model container (ADR-042 step 1b).
//
// A sub-model that has declared its interface (src/engine/subModelInterface.js)
// shows its ports as pins on the edge of its collapsed box: input ports on
// the left, output ports on the right, flow ports along the bottom. An edge
// that ADR-024 reroutes to the collapsed container ends at the pin of the
// port it really connects to, instead of at the box's nearest edge, so a
// folded sub-model still says which way each connection goes.
//
// Positions are fractions along an edge, not pixels: SubModelNode draws the
// pins with them, and the edge components turn them into points from the
// container's live measured bounds (pinAnchor), so both agree however tall
// the collapsed box renders.
//
// Pure — no React.

import { isInterfaceDeclared, subModelPorts } from '../../engine/subModelInterface.js';

const SIDE_FOR_PORT = { in: 'left', out: 'right', flow: 'bottom' };

/**
 * The pins of one declared sub-model, in model order within each side.
 * [] when the sub-model is unknown or has not declared its interface.
 */
export function collapsedPinsFor(model, subModelId) {
  const subModel = (model?.subModels || []).find(sm => sm && sm.id === subModelId);
  if (!isInterfaceDeclared(subModel)) return [];
  const ports = subModelPorts(model, subModelId);
  const pins = [];
  for (const side of ['left', 'right', 'bottom']) {
    const onSide = ports.filter(p => SIDE_FOR_PORT[p.port] === side);
    onSide.forEach((p, i) => {
      pins.push({ portId: p.id, name: p.name, port: p.port, side, frac: (i + 1) / (onSide.length + 1) });
    });
  }
  return pins;
}

/**
 * Map<variableId, pin> for every port of every collapsed, declared
 * sub-model. Empty when nothing is collapsed, so the common case costs
 * nothing.
 */
export function buildCollapsedPinMap(model) {
  const map = new Map();
  const layout = model?.graph?.subModelLayout || {};
  for (const sm of model?.subModels || []) {
    if (!sm || !layout[sm.id]?.collapsed) continue;
    for (const pin of collapsedPinsFor(model, sm.id)) map.set(pin.portId, pin);
  }
  return map;
}

/**
 * The point on a box's edge where a pin sits. `box` is the edge
 * components' floating-node shape: {cx, cy, width, height}.
 */
export function pinAnchor(box, pin) {
  const left = box.cx - box.width / 2;
  const top = box.cy - box.height / 2;
  if (pin.side === 'left') return { x: left, y: top + box.height * pin.frac };
  if (pin.side === 'right') return { x: left + box.width, y: top + box.height * pin.frac };
  return { x: left + box.width * pin.frac, y: top + box.height };
}
