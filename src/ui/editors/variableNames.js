// getVariableNames(model, context, excludeId?) → Set<string>
// Returns the valid variable names for a given equation context.

export function getVariableNames(model, context, excludeId = null) {
  const { stocks = [], flows = [], auxiliaries = [], constants = [], tableFunctions = [] } = model;

  const names = new Set();
  // DATE mirrors TIME everywhere below, but only when a Start Date is
  // configured — validateModel (E12) blocks any equation referencing DATE
  // without one, so keeping it out of autocomplete until then avoids
  // suggesting a name that would fail validation.
  const dateAvailable = !!model.experimentDefaults?.startDate;

  const addNames = (arr, excludeId) => {
    for (const item of arr) {
      if (item.id !== excludeId && item.name) names.add(item.name);
    }
  };

  switch (context) {
    case 'stock-initial':
      // Only constants are valid — no stocks, no TIME (and so no DATE either)
      addNames(constants, null);
      break;

    case 'flow':
      addNames(stocks, null);
      addNames(flows, excludeId); // flows may reference other flows (exclude self)
      addNames(auxiliaries, null);
      addNames(constants, null);
      addNames(tableFunctions, null);
      names.add('TIME');
      if (dateAvailable) names.add('DATE');
      break;

    case 'auxiliary':
      addNames(stocks, null);
      addNames(flows, null); // a calculation may read a flow's rate (engine evaluates them together)
      addNames(auxiliaries, excludeId); // exclude self
      addNames(constants, null);
      addNames(tableFunctions, null);
      names.add('TIME');
      if (dateAvailable) names.add('DATE');
      break;

    case 'table-input':
      addNames(stocks, null);
      addNames(auxiliaries, null);
      addNames(constants, null);
      names.add('TIME');
      if (dateAvailable) names.add('DATE');
      break;

    default:
      addNames(stocks, null);
      addNames(flows, null);
      addNames(auxiliaries, null);
      addNames(constants, null);
      addNames(tableFunctions, null);
      names.add('TIME');
      if (dateAvailable) names.add('DATE');
  }

  return names;
}
