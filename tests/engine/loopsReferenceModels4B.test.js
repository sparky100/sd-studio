import { describe, test, expect } from 'vitest';
import { referenceModels } from '../../src/data/referenceModels.js';
import { backfillCausalLinks } from '../../src/ui/shared/equationCausalLinks.js';
import { detectLoops } from '../../src/engine/loops.js';

// 4B (FN-16+CR-12, ADR-034) acceptance criterion: detectLoops output for
// the reference models, reviewed by hand once and pinned as a regression
// fixture — computed AFTER backfillCausalLinks (4B's inferred-polarity
// sync), the same pipeline a real model built purely through equations
// goes through. These counts are a snapshot guard against an
// UNINTENTIONAL future change to loops.js/polarityInference.js, not a
// claim that every reported loop is the unique "ideal" decomposition of
// each model's feedback structure — a backfilled causal link that
// duplicates the direction an implicit pipe edge already carries (e.g.
// Susceptible -> infection_rate exists both as the pipe edge AND as an
// explicit sync-created link) now legitimately produces two distinct
// edge-set loops rather than one, per the CR-12 dedup fix; that's an
// accepted, understood corollary of edge-based dedup, not a bug.

function findModel(name) {
  const m = referenceModels.find(rm => rm.name === name);
  if (!m) throw new Error(`reference model '${name}' not found — has referenceModels.js changed?`);
  return m;
}

function loopsFor(name) {
  const m = findModel(name);
  const withLinks = { ...m, causalLinks: backfillCausalLinks(m) };
  return detectLoops(withLinks);
}

describe('detectLoops on reference models (pinned counts)', () => {
  // One test per model — a count changing is a real signal something in
  // loops.js, polarityInference.js, or equationCausalLinks.js moved;
  // update the pinned number deliberately (re-run and re-verify by hand),
  // never just to make a failing test pass.
  // Re-pinned when enumeration moved to Johnson's algorithm over the
  // equation-derived graph. Checked against the previous finder: on every
  // model the set of distinct node cycles is identical, except Population
  // Collapse, which gains one real loop the old DFS missed (via
  // resource_consumption). The lower counts elsewhere are NOT lost loops:
  // the old finder reported the same node cycle twice when a plumbing edge
  // and a synced causal link ran in parallel between the same pair
  // (Bass 3 -> 2 distinct cycles, etc.). Scoring that double-counts a loop.
  // Re-verified Nov 2026: MAX(goal-stock) gives balancing hiring/orders;
  // Beer Game's inventory-production-receipts and supply-line correction
  // balance, while inventory-production-shipment reinforces. SIR's positive
  // total-population denominator reverses its two denominator paths.
  const EXPECTED = {
    'SIR Epidemic': { reinforcing: 2, balancing: 4 },
    'Bass Diffusion': { reinforcing: 1, balancing: 1 },
    'Fit to Data Walkthrough: Meal-Kit Adoption': { reinforcing: 1, balancing: 1 }, // same structure as Bass
    'Predator-Prey (Lotka-Volterra)': { reinforcing: 2, balancing: 3 },
    'Inventory Oscillation (Stock Management)': { reinforcing: 0, balancing: 4 },
    'Workforce Pipeline': { reinforcing: 0, balancing: 3 },
    // Thermostat re-pinned 2026-10-31 when its on/off heater became a
    // proportional thermostat: the heater loop now infers as balancing (it
    // was a spurious reinforcing loop through IF_THEN_ELSE) beside heat loss.
    'Thermostat': { reinforcing: 0, balancing: 2 },
    'Order Fulfillment Delays': { reinforcing: 0, balancing: 1 },
    // Non-negative physical stocks and clamped lookup bounds establish the
    // resource-depletion path as balancing; direct net-growth feedback remains uncertain.
    // Re-pinned 2026-11-04: loops now read its two standalone table functions,
    // adding two real balancing loops (resources → Effect of Resources →
    // consumption, and resources → Effect of Depletion → carrying capacity).
    'Population Collapse': { reinforcing: 1, balancing: 4 },
    'Two-Segment Customers': { reinforcing: 1, balancing: 0 },
    'Bathtub (First Steps)': { reinforcing: 0, balancing: 1 },
    'Fishery (Tragedy of the Commons)': { reinforcing: 2, balancing: 4 },
    'Project Rework Cycle': { reinforcing: 1, balancing: 3 },
    'Growth and Underinvestment': { reinforcing: 2, balancing: 2 },
    'Fixes That Fail': { reinforcing: 1, balancing: 2 },
  };

  for (const [name, expected] of Object.entries(EXPECTED)) {
    test(`${name}: R=${expected.reinforcing}, B=${expected.balancing}`, () => {
      const { reinforcing, balancing } = loopsFor(name);
      expect({ reinforcing: reinforcing.length, balancing: balancing.length }).toEqual(expected);
    });
  }

  test('every reference model in referenceModels.js is covered by EXPECTED above (no silent gap if one is added)', () => {
    const names = referenceModels.map(m => m.name);
    expect(names.sort()).toEqual(Object.keys(EXPECTED).sort());
  });
});

// Hand-verified spot check: SIR is the most canonical, well-understood SD
// teaching model — its two textbook loops (reinforcing epidemic growth via
// S+I -> infection_rate -> I; balancing susceptible depletion via
// S -> infection_rate -> fewer S) must be present and correctly typed
// among whatever else the backfill/dedup surfaces.
describe('detectLoops on SIR — the two textbook loops are present and correctly typed', () => {
  test('a reinforcing loop through infection_rate and Infected exists', () => {
    const { reinforcing } = loopsFor('SIR Epidemic');
    const hasGrowthLoop = reinforcing.some(l => l.nodeIds.includes('infection_rate') && l.nodeIds.includes('infected'));
    expect(hasGrowthLoop).toBe(true);
  });

  test('a balancing loop through infection_rate and Susceptible exists', () => {
    const { balancing } = loopsFor('SIR Epidemic');
    const hasDepletionLoop = balancing.some(l => l.nodeIds.includes('infection_rate') && l.nodeIds.includes('susceptible'));
    expect(hasDepletionLoop).toBe(true);
  });

  test('no loop is reported through recovered alone without recovery_rate — recovered has no outgoing flow', () => {
    const { reinforcing, balancing } = loopsFor('SIR Epidemic');
    const bogus = [...reinforcing, ...balancing].some(l => l.nodeIds.includes('recovered') && !l.nodeIds.includes('recovery_rate'));
    expect(bogus).toBe(false);
  });
});
