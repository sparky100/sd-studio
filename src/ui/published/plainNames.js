// Names as a visitor reads them. A model's variables are named the way a
// modeller types them: "free_cash", "price_shock_start". On the published
// page those become "Free cash" and "Price shock start". This only changes
// how a name reads on the page; the model and the engine still use the
// original names.
//
// A real label per variable (the author writes "Free cash, £" once) would
// need a field in the model. This is the tidy version until then.
export function plainName(raw) {
  const text = String(raw ?? '').replace(/_/g, ' ').replace(/\s+/g, ' ').trim();
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : text;
}

// A chart's label: the variable's name, then any [segment] in brackets.
export function plainSeriesLabel(label) {
  return String(label ?? '').replace(/^[^[]+/, name => plainName(name));
}

// The model with its variables' names tidied, for display only.
export function plainModel(model) {
  if (!model) return model;
  const tidy = list => (list || []).map(v => ({ ...v, name: plainName(v.name) }));
  return { ...model, constants: tidy(model.constants), stocks: tidy(model.stocks), flows: tidy(model.flows), auxiliaries: tidy(model.auxiliaries) };
}
