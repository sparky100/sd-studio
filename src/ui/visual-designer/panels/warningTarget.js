import { labelFor } from '../../../shared/nodeLabels.js';

export function warningTarget(model, message) {
  const candidates = [];
  const variables = [];
  for (const [list, kind] of [['stocks', 'stock'], ['flows', 'flow'], ['auxiliaries', 'auxiliary'], ['constants', 'constant'], ['tableFunctions', 'tableFunction']]) {
    for (const variable of model[list] || []) {
      variables.push(variable);
      if (message.startsWith(`${labelFor(kind)} '${variable.name}'`) || message.startsWith(`'${variable.name}':`)) {
        candidates.push({ id: variable.id, kind });
      }
    }
  }
  // Evidence and assumption records are named by the validator as
  // `Assumption '<name>'` (falling back to the id when unnamed), so match on
  // that label, exactly as variables are matched above. Records open in Define,
  // not on the canvas, so the kind tells the caller which surface to use.
  for (const [list, kind, label] of [['evidence', 'evidence', 'Evidence'], ['assumptions', 'assumption', 'Assumption']]) {
    for (const record of model[list] || []) {
      if (message.startsWith(`${label} '${record.name || record.id}'`)) candidates.push({ id: record.id, kind });
    }
  }
  if (message.startsWith('Causal link ')) {
    const matches = (model.causalLinks || []).filter(link => {
      const from = variables.find(variable => variable.id === link.fromId);
      const to = variables.find(variable => variable.id === link.toId);
      return (from && to && message.startsWith(`Causal link '${from.name}' → '${to.name}':`)) ||
        message.startsWith(`Causal link '${link.id}' (${link.fromId} → ${link.toId}):`) ||
        message.startsWith(`Causal link '${link.id}':`);
    });
    return matches.length === 1 ? { id: matches[0].id, kind: 'causalLink' } : null;
  }
  for (const subModel of model.subModels || []) {
    if (message.startsWith(`Sub-model '${subModel.name}':`)) candidates.push({ id: subModel.id, kind: 'subModel' });
  }
  return candidates.length === 1 ? candidates[0] : null;
}
