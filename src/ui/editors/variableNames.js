// getVariableNames(model, context, excludeId?) → Set<string>
// Returns the valid variable names for a given equation context.

export function getVariableNames(model, context, excludeId = null) {
  const { stocks = [], flows = [], auxiliaries = [], constants = [], tableFunctions = [] } = model;

  const names = new Set();

  const addNames = (arr, excludeId) => {
    for (const item of arr) {
      if (item.id !== excludeId && item.name) names.add(item.name);
    }
  };

  switch (context) {
    case 'stock-initial':
      // Only constants are valid — no stocks, no TIME
      addNames(constants, null);
      break;

    case 'flow':
      addNames(stocks, null);
      addNames(auxiliaries, null);
      addNames(constants, null);
      addNames(tableFunctions, null);
      names.add('TIME');
      break;

    case 'auxiliary':
      addNames(stocks, null);
      addNames(auxiliaries, excludeId); // exclude self
      addNames(constants, null);
      addNames(tableFunctions, null);
      names.add('TIME');
      break;

    case 'table-input':
      addNames(stocks, null);
      addNames(auxiliaries, null);
      addNames(constants, null);
      names.add('TIME');
      break;

    default:
      addNames(stocks, null);
      addNames(flows, null);
      addNames(auxiliaries, null);
      addNames(constants, null);
      addNames(tableFunctions, null);
      names.add('TIME');
  }

  return names;
}
