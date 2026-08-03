import { NODE_LABELS } from '../../shared/nodeLabels.js';

export const VARIABLE_LIST_KEY = {
  stock: 'stocks',
  flow: 'flows',
  auxiliary: 'auxiliaries',
  constant: 'constants',
  tableFunction: 'tableFunctions',
  annotation: 'annotations',
};

// Fresh-variable constructor, shared by VisualDesigner.addNode and the
// guided "+ Add" flow (GuidedAddFlow). Pure: no theme, no model — `index`
// is the count of existing variables of this kind, used only for the
// auto-name. Keeping it here lets both entry points build identical rows
// and lets the defaults be tested directly.
export function createVariable(kind, id, index) {
  const n = index + 1;
  switch (kind) {
    case 'stock':
      return { id, name: `${NODE_LABELS.stock.singular} ${n}`, units: '', initialEquation: '0', nonNegative: false, description: '' };
    case 'flow':
      return { id, name: `${NODE_LABELS.flow.singular} ${n}`, units: '', equation: '0', sourceStockId: null, destStockId: null, biflow: false, description: '' };
    case 'auxiliary':
      return { id, name: `${NODE_LABELS.auxiliary.singular} ${n}`, units: '', equation: '0', description: '' };
    case 'constant':
      return { id, name: `Constant ${n}`, units: '', value: 1, min: null, max: null, description: '' };
    case 'tableFunction':
      return { id, name: `Table ${n}`, inputVariableId: null, outputUnits: '', xyData: [{ x: 0, y: 0 }, { x: 1, y: 1 }], interpolation: 'linear' };
    case 'annotation':
      return { id, text: '', color: null };
    default:
      throw new Error(`Unknown variable kind: ${kind}`);
  }
}
