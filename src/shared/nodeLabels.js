// Single source of truth for the user-facing names of the core variable
// kinds. Internal code keeps using the kind strings below as keys
// ('stock'/'flow'/'auxiliary'/'constant'/...) — only the *values* shown to
// users live here. Mirrors the "one central place, many consumers" pattern
// src/ui/shared/tokens.js already uses for colors.
//
// Lives outside ui/ and engine/ so both sides can import it: engine/
// (validator.js, xmile.js) never imports from ui/, so a ui/-only location
// would have introduced a new dependency direction.

export const NODE_LABELS = {
  stock: {
    singular: 'Amount', plural: 'Amounts', article: 'an', badge: 'AMOUNT',
    hint: 'An accumulation that changes over time',
    explanation: 'An amount is a quantity that builds up or drains over time and holds its value in between — like the level of water sitting in a bathtub, the balance in a bank account, or the number of people in a population right now. It only changes when a flow feeds it or drains it.',
  },
  flow: {
    singular: 'Flow', plural: 'Flows', article: 'a', badge: 'FLOW',
    hint: 'A flow that fills or drains an amount',
    explanation: 'A flow is the rate at which an amount changes — like how fast water pours from the tap into the tub, or how much interest gets paid into an account each period. Flows are the only things that make an amount go up or down.',
  },
  auxiliary: {
    singular: 'Calculation', plural: 'Calculations', article: 'a', badge: 'CALC',
    hint: 'A computed intermediate variable',
    explanation: 'A calculation is a value worked out from other variables — like a percentage, a rate, or a combination of other numbers. It doesn\'t build up over time; it\'s recalculated fresh at every moment.',
  },
  constant: {
    singular: 'Constant', plural: 'Constants', article: 'a', badge: 'CONSTANT',
    hint: 'A fixed parameter',
    explanation: 'A constant is a fixed number you set once and it stays the same — a price, a percentage, a starting assumption — unless you go in and change it yourself.',
  },
  // "Table Function" and "Subscript" — kept as raw SD jargon in earlier
  // versions even though Stock/Auxiliary were already reframed as
  // Amount/Calculation above, which broke the plain-language pattern
  // exactly where a novice needs it most (see R13). "Lookup Curve"/"Group"
  // match the terms' own `explanation` text below; the SD-standard term
  // still appears there and in `hint` for anyone who already knows it.
  tableFunction: {
    singular: 'Lookup Curve', plural: 'Lookup Curves', article: 'a', badge: 'LOOKUP',
    hint: 'A graphical lookup relationship (also called a "table function")',
    explanation: 'A lookup curve lets you describe a relationship with a hand-drawn curve instead of a formula. You give it a few points, and it fills in (and smooths between) the right output for any input in between.',
  },
  subscript: {
    singular: 'Group', plural: 'Groups', article: 'a', badge: 'GROUP',
    hint: 'A set of similar items one variable stands in for (also called a "subscript")',
    explanation: 'A group lets one variable stand in for several similar things at once — like one "Region" variable covering North, South, East and West — instead of creating a separate variable for each one.',
  },
  // Key name kept as 'sector' (not renamed to 'subModel') — it's referenced
  // by this exact string in several places (FormsEditor.jsx's TAB_KIND,
  // InspectorPanel's kind-keyed lookups) and renaming the key itself would
  // touch every one of those call sites for no behavioral benefit; only the
  // user-facing text below changed as part of the sectors → sub-models
  // upgrade (ADR-024).
  sector: {
    singular: 'Sub-model', plural: 'Sub-models', article: 'a', badge: 'SUB-MODEL', hint: null,
    explanation: 'A sub-model groups related parts of a large model into a named, colored, collapsible container on the Draw canvas — purely organizational, with no effect on how the model actually runs. Collapse it to a small box in Design or Run view once you’re done working on its internals.',
  },
};

export function labelFor(kind) {
  return NODE_LABELS[kind]?.singular || kind;
}
