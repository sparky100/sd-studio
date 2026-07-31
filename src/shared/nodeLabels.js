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
    explanation: 'An amount is something that builds up or drains over time — like water in a bathtub, money in a bank account, or people in a population. It only changes because of the rates connected to it.',
  },
  flow: {
    singular: 'Rate', plural: 'Rates', article: 'a', badge: 'RATE',
    hint: 'A rate that fills or drains an amount',
    explanation: 'A rate is what fills or drains an amount — like the tap running into the bathtub, or interest paid into a bank account. Rates are the only things that change an amount\'s value.',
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
  tableFunction: {
    singular: 'Table Function', plural: 'Table Functions', article: 'a', badge: 'TABLE',
    hint: 'A graphical lookup relationship',
    explanation: 'A table function lets you describe a relationship with a hand-drawn curve instead of a formula. You give it a few points, and it fills in (and smooths between) the right output for any input in between.',
  },
  subscript: {
    singular: 'Subscript', plural: 'Subscripts', article: 'a', badge: 'SUBSCRIPT', hint: null,
    explanation: 'A subscript range lets one variable stand in for several similar things at once — like one "Region" variable covering North, South, East and West — instead of creating a separate variable for each one.',
  },
  sector: {
    singular: 'Sector', plural: 'Sectors', article: 'a', badge: 'SECTOR', hint: null,
    explanation: 'A sector is a color you assign to group related parts of a large model together, purely to make the diagram easier to read. It has no effect on how the model actually runs.',
  },
};

export function labelFor(kind) {
  return NODE_LABELS[kind]?.singular || kind;
}
