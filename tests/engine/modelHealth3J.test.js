import { describe, test, expect } from 'vitest';
import { validateModel } from '../../src/engine/validator.js';

// 3J (FN-18 + CR-39 + CR-40): model-health linter fixes —
//  - W3 orphan detection is AST-based, not a substring scan (CR-39), and
//    stock INITIAL equations count as referencing contexts;
//  - W6 missing-element warnings cover multi-dimensional constants via the
//    sanctioned getSubscripts/elementsOfSubscripts accessors (CR-40);
//  - new W22: a causal link whose target equation doesn't reference its
//    source gets a neutral drift warning (sync-created and hand-drawn links
//    are indistinguishable — no provenance field — so the message never
//    presumes which side is wrong).

function base(overrides = {}) {
  return {
    stocks: [], flows: [], auxiliaries: [], constants: [], tableFunctions: [],
    causalLinks: [], goals: [],
    experimentDefaults: { stopTime: 10, dt: 1, integrationMethod: 'euler', warmupPeriod: 0, seed: null, stochasticTerms: false },
    ...overrides,
  };
}

const orphanWarning = (warnings, name) => warnings.some(w => w.includes(`'${name}'`) && w.includes('not referenced'));

describe('W3 orphan check is AST-based (CR-39)', () => {
  test("the review's own false-positive: 'growth_rate' does not mark an aux named 'rate' as referenced", () => {
    const m = base({
      auxiliaries: [
        { id: 'a1', name: 'rate', units: '', equation: '0.05' },
        { id: 'a2', name: 'growth_rate', units: '', equation: '0.1' },
        { id: 'a3', name: 'growth', units: '', equation: 'growth_rate * 2' },
      ],
      experimentDefaults: { stopTime: 10, dt: 1, outputVariables: ['a3'] },
    });
    const { warnings } = validateModel(m);
    // 'rate' is a substring of 'growth_rate' in a3's equation text, but not
    // an actual reference — it IS an orphan and must be flagged.
    expect(orphanWarning(warnings, 'rate')).toBe(true);
    expect(orphanWarning(warnings, 'growth_rate')).toBe(false);
  });

  test('an aux genuinely referenced by another equation is not flagged', () => {
    const m = base({
      auxiliaries: [
        { id: 'a1', name: 'rate', units: '', equation: '0.05' },
        { id: 'a2', name: 'growth', units: '', equation: 'rate * 2' },
      ],
      experimentDefaults: { stopTime: 10, dt: 1, outputVariables: ['a2'] },
    });
    expect(orphanWarning(validateModel(m).warnings, 'rate')).toBe(false);
  });

  test('an aux curated only into an output group is not an orphan', () => {
    // Output groups are the Run settings' named sections (outputGroups.js);
    // membership is curation, the same as the flat list used to be. Reading
    // only experimentDefaults.outputVariables would report this as an orphan
    // and send the modeller looking for a use it already has.
    const m = base({
      auxiliaries: [
        { id: 'a1', name: 'spare', units: '', equation: '1' },
        { id: 'a2', name: 'other', units: '', equation: '2' },
      ],
      outputGroups: [{ id: 'g1', name: 'Reported', variableIds: ['a1'] }],
      experimentDefaults: { stopTime: 10, dt: 1, outputVariables: ['a2', 'a1'] },
    });
    expect(orphanWarning(validateModel(m).warnings, 'spare')).toBe(false);
    // Taking it out of the group makes it an orphan again — the warning is
    // still doing its job.
    const ungrouped = { ...m, outputGroups: [], experimentDefaults: { stopTime: 10, dt: 1, outputVariables: ['a2'] } };
    expect(orphanWarning(validateModel(ungrouped).warnings, 'spare')).toBe(true);
  });

  test('an aux referenced ONLY by a stock initial equation is not an orphan', () => {
    const m = base({
      stocks: [{ id: 's1', name: 'S', units: '', initialEquation: 'seed_level', nonNegative: false }],
      flows: [{ id: 'f1', name: 'fill', units: '', equation: '1', sourceStockId: null, destStockId: 's1', biflow: false }],
      constants: [{ id: 'c1', name: 'k', units: '', value: 10 }],
      auxiliaries: [{ id: 'a1', name: 'seed_level', units: '', equation: 'k * 2' }],
    });
    const { errors, warnings } = validateModel(m);
    expect(errors).toHaveLength(0); // constants-only aux is a legal initial reference (3G)
    expect(orphanWarning(warnings, 'seed_level')).toBe(false);
  });

  test('an aux referenced only inside a per-element equation override is not an orphan', () => {
    const m = base({
      subscriptRanges: [{ id: 'region', name: 'Region', elements: ['North', 'South'] }],
      constants: [{ id: 'c1', name: 'k', units: '', value: 2 }],
      auxiliaries: [
        { id: 'a1', name: 'boost', units: '', equation: 'k * 3' },
        { id: 'a2', name: 'demand', units: '', subscripts: ['region'], equation: '5', exceptEquations: { North: 'boost' } },
      ],
      experimentDefaults: { stopTime: 10, dt: 1, outputVariables: ['a2'] },
    });
    expect(orphanWarning(validateModel(m).warnings, 'boost')).toBe(false);
  });
});

describe('W6 missing-element warning covers multi-dimensional constants (CR-40)', () => {
  const ranges = [
    { id: 'region', name: 'Region', elements: ['North', 'South'] },
    { id: 'product', name: 'Product', elements: ['A', 'B'] },
  ];

  test('a 2-D constant with a missing composite element warns', () => {
    const m = base({
      subscriptRanges: ranges,
      constants: [{ id: 'c1', name: 'grid', units: '', subscripts: ['region', 'product'], value: { 'North|A': 1, 'North|B': 2, 'South|A': 3 } }],
    });
    const { warnings } = validateModel(m);
    expect(warnings.some(w => w.includes("'grid'") && w.includes('South|B'))).toBe(true);
  });

  test('a fully-populated 2-D constant does not warn', () => {
    const m = base({
      subscriptRanges: ranges,
      constants: [{ id: 'c1', name: 'grid', units: '', subscripts: ['region', 'product'], value: { 'North|A': 1, 'North|B': 2, 'South|A': 3, 'South|B': 4 } }],
    });
    expect(validateModel(m).warnings.some(w => w.includes("'grid'") && w.includes('no value set'))).toBe(false);
  });

  test('the legacy singular-subscript shape still warns exactly as before', () => {
    const m = base({
      subscriptRanges: [ranges[0]],
      constants: [{ id: 'c1', name: 'pop', units: '', subscript: 'region', value: { North: 1 } }],
    });
    expect(validateModel(m).warnings.some(w => w.includes("'pop'") && w.includes('South'))).toBe(true);
  });
});

describe('W22 equation ↔ causal-link drift', () => {
  function linkedModel() {
    return base({
      constants: [
        { id: 'c1', name: 'price', units: '', value: 10 },
        { id: 'c2', name: 'quality', units: '', value: 5 },
      ],
      auxiliaries: [{ id: 'a1', name: 'demand', units: '', equation: '100 / price' }],
      causalLinks: [
        { id: 'l1', fromId: 'c1', toId: 'a1', polarity: '-' }, // backed: demand references price
        { id: 'l2', fromId: 'c2', toId: 'a1', polarity: '+' }, // drifted: demand no longer references quality
      ],
      experimentDefaults: { stopTime: 10, dt: 1, outputVariables: ['a1'] },
    });
  }

  test('a link whose target equation lost the reference warns, neutrally; a backed link stays silent', () => {
    const { warnings } = validateModel(linkedModel());
    const drift = warnings.filter(w => w.includes('arrow is stale'));
    expect(drift).toHaveLength(1);
    expect(drift[0]).toContain("'quality' → 'demand'");
    // Neutral phrasing: names both possible resolutions, presumes neither.
    expect(drift[0]).toContain('missing this dependency');
    expect(drift[0]).not.toContain("'price' → 'demand'");
  });

  test('deleting the link clears the warning; deleting the reference creates it', () => {
    const m = linkedModel();
    m.causalLinks = m.causalLinks.filter(l => l.id !== 'l2');
    expect(validateModel(m).warnings.some(w => w.includes('arrow is stale'))).toBe(false);

    const m2 = linkedModel();
    m2.auxiliaries[0].equation = '100'; // reference to price edited away, link l1 lingers
    expect(validateModel(m2).warnings.some(w => w.includes("'price' → 'demand'") && w.includes('arrow is stale'))).toBe(true);
  });

  test('links into stocks/constants and CLD-only (empty-equation) targets are never flagged', () => {
    const m = base({
      stocks: [{ id: 's1', name: 'S', units: '', initialEquation: '0', nonNegative: false }],
      flows: [{ id: 'f1', name: 'fill', units: '', equation: '1', sourceStockId: null, destStockId: 's1', biflow: false }],
      constants: [{ id: 'c1', name: 'k', units: '', value: 1 }],
      auxiliaries: [{ id: 'a1', name: 'sketch_only', units: '', equation: '' }],
      causalLinks: [
        { id: 'l1', fromId: 'c1', toId: 's1', polarity: '+' }, // into a stock — conceptual
        { id: 'l2', fromId: 'c1', toId: 'a1', polarity: '+' }, // target has no equation — CLD sketch
        { id: 'l3', fromId: 's1', toId: 'c1', polarity: '+' }, // into a constant — no equation to back it
      ],
    });
    expect(validateModel(m).warnings.some(w => w.includes('arrow is stale'))).toBe(false);
  });

  test('a per-element override reference backs the link even when the default equation does not', () => {
    const m = base({
      subscriptRanges: [{ id: 'region', name: 'Region', elements: ['North', 'South'] }],
      constants: [{ id: 'c1', name: 'boost', units: '', value: 2 }],
      auxiliaries: [{ id: 'a1', name: 'demand', units: '', subscripts: ['region'], equation: '5', exceptEquations: { North: 'boost' } }],
      causalLinks: [{ id: 'l1', fromId: 'c1', toId: 'a1', polarity: '+' }],
      experimentDefaults: { stopTime: 10, dt: 1, outputVariables: ['a1'] },
    });
    expect(validateModel(m).warnings.some(w => w.includes('arrow is stale'))).toBe(false);
  });

  test('a dangling link endpoint is skipped, not crashed on', () => {
    const m = base({
      auxiliaries: [{ id: 'a1', name: 'demand', units: '', equation: '5' }],
      causalLinks: [{ id: 'l1', fromId: 'ghost', toId: 'a1', polarity: '+' }],
      experimentDefaults: { stopTime: 10, dt: 1, outputVariables: ['a1'] },
    });
    expect(validateModel(m).warnings.some(w => w.includes('arrow is stale'))).toBe(false);
  });
});

// 4B (FN-16/ADR-034): W23 — stored polarity contradicts a determinate inference.
describe('W23 causal-link polarity contradicts a determinate inference', () => {
  test('a link stored as + on a subtracted (negative-sign) term warns', () => {
    const m = base({
      constants: [{ id: 'c1', name: 'losses', units: '', value: 5 }],
      auxiliaries: [{ id: 'a1', name: 'net', units: '', equation: '100 - losses' }],
      causalLinks: [{ id: 'l1', fromId: 'c1', toId: 'a1', polarity: '+' }],
      experimentDefaults: { stopTime: 10, dt: 1, outputVariables: ['a1'] },
    });
    const { warnings } = validateModel(m);
    expect(warnings.some(w => w.includes("'losses' → 'net' (+)") && w.includes("implies '-'"))).toBe(true);
  });

  test('a link whose stored polarity already matches the inference does not warn', () => {
    const m = base({
      constants: [{ id: 'c1', name: 'losses', units: '', value: 5 }],
      auxiliaries: [{ id: 'a1', name: 'net', units: '', equation: '100 - losses' }],
      causalLinks: [{ id: 'l1', fromId: 'c1', toId: 'a1', polarity: '-' }],
      experimentDefaults: { stopTime: 10, dt: 1, outputVariables: ['a1'] },
    });
    expect(validateModel(m).warnings.some(w => w.includes('may be out of date'))).toBe(false);
  });

  test('an indeterminate equation (multiplied by a non-constant of unknown sign) never warns — silence, not a false accusation', () => {
    const m = base({
      constants: [{ id: 'c1', name: 'price', units: '', value: 5 }],
      auxiliaries: [
        { id: 'a1', name: 'qty', units: '', equation: 'SIN(TIME)' }, // runtime sign changes; genuinely unresolved
        { id: 'a2', name: 'revenue', units: '', equation: 'price * qty' },
      ],
      causalLinks: [{ id: 'l1', fromId: 'c1', toId: 'a2', polarity: '-' }], // wrong if determinate, but qty's sign is unknown — must not warn
      experimentDefaults: { stopTime: 10, dt: 1, outputVariables: ['a2'] },
    });
    expect(validateModel(m).warnings.some(w => w.includes('may be out of date'))).toBe(false);
  });

  test('a link into a stock/constant/table target (no equation of its own) is never inference-checked', () => {
    const m = base({
      stocks: [{ id: 's1', name: 'S', units: '', initialEquation: '0', nonNegative: false }],
      flows: [{ id: 'f1', name: 'fill', units: '', equation: '1', sourceStockId: null, destStockId: 's1', biflow: false }],
      constants: [{ id: 'c1', name: 'k', units: '', value: -5 }],
      causalLinks: [{ id: 'l1', fromId: 'c1', toId: 's1', polarity: '+' }], // stock target, no equation to sign-check
    });
    expect(validateModel(m).warnings.some(w => w.includes('may be out of date'))).toBe(false);
  });
});
