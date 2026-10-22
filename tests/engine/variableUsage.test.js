import { describe, test, expect } from 'vitest';
import { findVariableReferences, classifyVariableReferences, cascadeSummary, planVariableDelete, renameVariableEverywhere, isNameTaken } from '../../src/engine/variableUsage.js';

function baseModel() {
  return {
    stocks: [{ id: 's1', name: 'deferred_backlog', initialEquation: '0' }],
    flows: [
      { id: 'f1', name: 'disposal', equation: 'disposal_rate * deferred_backlog', sourceStockId: 's1', destStockId: null },
      { id: 'f2', name: 'unrelated_flow', equation: '5', sourceStockId: null, destStockId: null },
    ],
    auxiliaries: [
      { id: 'a1', name: 'disposal_rate', equation: '0.1' },
      { id: 'a2', name: 'looked_up', equation: 'LOOKUP(price_curve, disposal_rate)' },
    ],
    constants: [{ id: 'c1', name: 'base_budget', value: 100 }],
    tableFunctions: [{ id: 'tf1', name: 'price_curve', inputVariableId: 'a1', xyData: [{ x: 0, y: 0 }] }],
    causalLinks: [{ id: 'cl1', fromId: 'a1', toId: 'f1', polarity: '+' }],
    referenceModes: [{ id: 'rm1', variableId: 's1', description: 'Target trajectory' }],
    goals: [{ id: 'g1', variableId: 's1', label: 'Backlog goal', metric: 'stock final value', operator: '<', target: 100 }],
  };
}

describe('findVariableReferences', () => {
  test('an unreferenced variable returns an empty list', () => {
    const model = baseModel();
    expect(findVariableReferences(model, 'f2')).toEqual([]);
  });

  test('a nonexistent id returns an empty list', () => {
    expect(findVariableReferences(baseModel(), 'nope')).toEqual([]);
  });

  test('finds an equation reference (auxiliary referenced by a flow equation)', () => {
    const refs = findVariableReferences(baseModel(), 'a1'); // disposal_rate
    const eqRefs = refs.filter(r => r.via === 'equation');
    expect(eqRefs.some(r => r.id === 'f1' && r.kind === 'flow')).toBe(true);
    // also referenced inside LOOKUP(price_curve, disposal_rate)
    expect(eqRefs.some(r => r.id === 'a2' && r.kind === 'auxiliary')).toBe(true);
  });

  test('finds a table-function input reference', () => {
    const refs = findVariableReferences(baseModel(), 'a1');
    expect(refs.some(r => r.via === 'tableFunctionInput' && r.id === 'tf1')).toBe(true);
  });

  test('finds a table function referenced by name inside LOOKUP(...)', () => {
    const refs = findVariableReferences(baseModel(), 'tf1'); // price_curve
    expect(refs.some(r => r.via === 'equation' && r.id === 'a2')).toBe(true);
  });

  test('finds a causal link reference, naming the other end', () => {
    const refs = findVariableReferences(baseModel(), 'a1');
    const clRef = refs.find(r => r.via === 'causalLink');
    expect(clRef).toBeTruthy();
    expect(clRef.name).toBe('disposal'); // f1's name — the other end of cl1
  });

  test('finds a reference-mode reference', () => {
    const refs = findVariableReferences(baseModel(), 's1');
    expect(refs.some(r => r.via === 'referenceMode' && r.id === 'rm1' && r.name === 'Target trajectory')).toBe(true);
  });

  test('finds a goal reference', () => {
    const refs = findVariableReferences(baseModel(), 's1');
    expect(refs.some(r => r.via === 'goal' && r.id === 'g1' && r.name === 'Backlog goal')).toBe(true);
  });

  test('a variable referencing itself in an equation is not counted (self-reference is excluded)', () => {
    const model = baseModel();
    model.auxiliaries[0].equation = 'disposal_rate + 1'; // self-referential, degenerate but shouldn't crash or self-count
    const refs = findVariableReferences(model, 'a1');
    expect(refs.some(r => r.id === 'a1')).toBe(false);
  });

  test('does not false-positive on a substring name match', () => {
    const model = baseModel();
    model.auxiliaries.push({ id: 'a3', name: 'other', equation: 'disposal_rateX' }); // not a real reference to disposal_rate
    const refs = findVariableReferences(model, 'a1');
    expect(refs.some(r => r.id === 'a3')).toBe(false);
  });
});

describe('classifyVariableReferences', () => {
  test('splits equation references into breaking and everything else into cascade', () => {
    const { breaking, cascade } = classifyVariableReferences(baseModel(), 'a1'); // disposal_rate
    expect(breaking.map(r => r.id).sort()).toEqual(['a2', 'f1']);
    expect(cascade.map(r => r.via)).toEqual(['tableFunctionInput', 'causalLink']);
  });

  test('an unreferenced variable has empty breaking and cascade lists', () => {
    expect(classifyVariableReferences(baseModel(), 'f2')).toEqual({ breaking: [], cascade: [] });
  });
});

describe('cascadeSummary', () => {
  test('counts causal links, reference modes, goals, table functions, backing links, and ghosts', () => {
    const model = baseModel();
    model.backingLinks = [{ id: 'bl1', targetId: 'a1' }, { id: 'bl2', targetId: 'cl1' }];
    model.graph = { ghosts: [{ variableId: 's1' }, { variableId: 'a1' }] };
    const summary = cascadeSummary(model, ['a1']);
    // bl1 targets a1, bl2 targets cl1 (a causal link a1 participates in) — both go.
    // a1 is an auxiliary, never a flow endpoint, so flows stays 0.
    expect(summary).toEqual({
      causalLinks: 1, referenceModes: 0, goals: 0, tableFunctions: 1, flows: 0, backingLinks: 2, ghosts: 1, tests: 0,
    });
  });

  test('reference-mode deletion pulls its backing links along (doomed target)', () => {
    const model = baseModel();
    model.backingLinks = [{ id: 'bl1', targetId: 'rm1' }];
    model.graph = { ghosts: [{ variableId: 's1' }, { variableId: 'a1' }] };
    const summary = cascadeSummary(model, ['s1']);
    expect(summary.referenceModes).toBe(1);
    expect(summary.backingLinks).toBe(1);
    expect(summary.ghosts).toBe(1);
  });

  test('counts a flow piped to a deleted stock even with no textual equation reference to it', () => {
    // f1 is plumbed to s1 (sourceStockId) purely via the drag-and-drop pipe —
    // its own equation never mentions "deferred_backlog" by name, so this
    // connection is invisible to findVariableReferences (no equation,
    // causal link, reference mode, goal, or table-function-input entry).
    // Left uncounted here, planVariableDelete would report zero references
    // for a stock deletion that's about to silently disconnect a flow.
    const model = {
      stocks: [{ id: 's1', name: 'tank', initialEquation: '0' }],
      flows: [{ id: 'f1', name: 'inflow', equation: '5', sourceStockId: 's1', destStockId: null }],
      auxiliaries: [], constants: [], tableFunctions: [], causalLinks: [], referenceModes: [], goals: [],
    };
    expect(cascadeSummary(model, ['s1']).flows).toBe(1);
  });

  test('a flow being deleted itself does not count as a disconnection', () => {
    const model = {
      stocks: [{ id: 's1', name: 'tank', initialEquation: '0' }],
      flows: [{ id: 'f1', name: 'inflow', equation: '5', sourceStockId: 's1', destStockId: null }],
      auxiliaries: [], constants: [], tableFunctions: [], causalLinks: [], referenceModes: [], goals: [],
    };
    // Deleting both the stock and its own flow together: the flow is being
    // removed outright, not left dangling, so it shouldn't inflate the count.
    expect(cascadeSummary(model, ['s1', 'f1']).flows).toBe(0);
  });

  test('a flow plumbed at both ends to deleted stocks is counted once, not twice', () => {
    const model = {
      stocks: [{ id: 's1', name: 'a', initialEquation: '0' }, { id: 's2', name: 'b', initialEquation: '0' }],
      flows: [{ id: 'f1', name: 'transfer', equation: '1', sourceStockId: 's1', destStockId: 's2' }],
      auxiliaries: [], constants: [], tableFunctions: [], causalLinks: [], referenceModes: [], goals: [],
    };
    expect(cascadeSummary(model, ['s1', 's2']).flows).toBe(1);
  });
});

describe('planVariableDelete', () => {
  test('collects one item per variable with equation references, carrying its breaking list', () => {
    const { items, summary } = planVariableDelete(baseModel(), ['a1']);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ id: 'a1', kind: 'auxiliary', name: 'disposal_rate' });
    expect(items[0].breaking.map(r => r.id).sort()).toEqual(['a2', 'f1']);
    expect(summary.causalLinks).toBe(1);
    expect(summary.tableFunctions).toBe(1);
  });

  test('a stock plumbed only via drag-and-drop (no equation text) still yields a non-zero summary', () => {
    // Regression for the delete-cascade gap: before flows were counted in
    // cascadeSummary, this returned items:[] and an all-zero summary, so the
    // caller's `hasAnything` check was false and the delete fired with no
    // confirmation of any kind, silently disconnecting the flow.
    const model = {
      stocks: [{ id: 's1', name: 'tank', initialEquation: '0' }],
      flows: [{ id: 'f1', name: 'inflow', equation: '5', sourceStockId: 's1', destStockId: null }],
      auxiliaries: [], constants: [], tableFunctions: [], causalLinks: [], referenceModes: [], goals: [],
    };
    const { items, summary } = planVariableDelete(model, ['s1']);
    expect(items).toEqual([]); // not a breaking equation reference
    expect(Object.values(summary).some(n => n > 0)).toBe(true); // but hasAnything must still be true
    expect(summary.flows).toBe(1);
  });

  test('a variable with no references has an empty items list and zero summary', () => {
    const { items, summary } = planVariableDelete(baseModel(), ['f2']);
    expect(items).toEqual([]);
    expect(Object.values(summary).every(n => n === 0)).toBe(true);
  });

  test('unknown ids are skipped, never crash', () => {
    const { items, summary } = planVariableDelete(baseModel(), ['nope']);
    expect(items).toEqual([]);
    expect(Object.values(summary).every(n => n === 0)).toBe(true);
  });
});

describe('renameVariableEverywhere', () => {
  test('renames the variable\'s own record', () => {
    const updated = renameVariableEverywhere(baseModel(), 'a1', 'disposal_pct');
    expect(updated.auxiliaries.find(a => a.id === 'a1').name).toBe('disposal_pct');
  });

  test('propagates into every equation referencing the old name, including inside LOOKUP(...)', () => {
    const updated = renameVariableEverywhere(baseModel(), 'a1', 'disposal_pct');
    expect(updated.flows.find(f => f.id === 'f1').equation).toBe('disposal_pct * deferred_backlog');
    expect(updated.auxiliaries.find(a => a.id === 'a2').equation).toBe('LOOKUP(price_curve, disposal_pct)');
  });

  test('renaming a table function propagates into LOOKUP(...) references', () => {
    const updated = renameVariableEverywhere(baseModel(), 'tf1', 'pricing_curve');
    expect(updated.tableFunctions.find(tf => tf.id === 'tf1').name).toBe('pricing_curve');
    expect(updated.auxiliaries.find(a => a.id === 'a2').equation).toBe('LOOKUP(pricing_curve, disposal_rate)');
  });

  test('leaves unrelated equations untouched', () => {
    const updated = renameVariableEverywhere(baseModel(), 'a1', 'disposal_pct');
    expect(updated.flows.find(f => f.id === 'f2').equation).toBe('5');
  });

  test('id-based references (table function input, causal link, reference mode, goal) need no change', () => {
    const updated = renameVariableEverywhere(baseModel(), 'a1', 'disposal_pct');
    expect(updated.tableFunctions.find(tf => tf.id === 'tf1').inputVariableId).toBe('a1');
    expect(updated.causalLinks.find(l => l.id === 'cl1').fromId).toBe('a1');
  });

  test('renaming to a name needing quoting still parses correctly afterward', () => {
    const updated = renameVariableEverywhere(baseModel(), 'a1', 'Disposal Rate');
    expect(updated.flows.find(f => f.id === 'f1').equation).toBe('"Disposal Rate" * deferred_backlog');
  });

  test('an ambiguous old name (shared by another variable) skips propagation into other equations', () => {
    // Y ('a2', originally "looked_up") is manually renamed to collide with
    // a1's name ("disposal_rate"). Renaming a1 away must not blindly rewrite
    // every equation that says "disposal_rate" — some of those could have
    // meant Y, not X — so f1's equation (which really does reference a1)
    // is left untouched rather than risk redirecting a reference that was
    // actually aimed at Y.
    const model = baseModel();
    model.auxiliaries[1].name = 'disposal_rate'; // a2 now collides with a1
    const updated = renameVariableEverywhere(model, 'a1', 'disposal_pct');
    expect(updated.auxiliaries.find(a => a.id === 'a1').name).toBe('disposal_pct'); // a1's own record still renamed
    expect(updated.flows.find(f => f.id === 'f1').equation).toBe('disposal_rate * deferred_backlog'); // NOT rewritten
    expect(updated.auxiliaries.find(a => a.id === 'a2').name).toBe('disposal_rate'); // Y untouched
  });

  test('a nonexistent id is a no-op, returning the same model reference', () => {
    const model = baseModel();
    expect(renameVariableEverywhere(model, 'nope', 'x')).toBe(model);
  });

  test('renaming to the same name is a no-op', () => {
    const model = baseModel();
    expect(renameVariableEverywhere(model, 'a1', 'disposal_rate')).toBe(model);
  });

  test('an empty new name is a no-op', () => {
    const model = baseModel();
    expect(renameVariableEverywhere(model, 'a1', '')).toBe(model);
  });

  test('a rename that collides with a different existing variable is refused, not written', () => {
    // Before this guard existed: this silently wrote two variables both
    // named 'base_budget' (a1 and c1) with zero warning, then permanently
    // froze rename-propagation for whichever of the two got renamed again
    // next, because the "old name ambiguous" guard trips on that NEXT
    // rename. Refusing the collision up front is what actually closes that
    // hole — see the regression test below for the freeze this prevents.
    const model = baseModel();
    const updated = renameVariableEverywhere(model, 'a1', 'base_budget'); // c1 already has this name
    expect(updated).toBe(model); // refused — no-op, same convention as empty/identical name
    expect(model.auxiliaries.find(a => a.id === 'a1').name).toBe('disposal_rate'); // unchanged
    expect(model.constants.find(c => c.id === 'c1').name).toBe('base_budget'); // unchanged
  });

  test('the collision guard is case-sensitive, matching how equations resolve identifiers elsewhere', () => {
    const model = baseModel();
    const updated = renameVariableEverywhere(model, 'a1', 'Base_Budget'); // differs only in case from c1's 'base_budget'
    expect(updated).not.toBe(model); // NOT a collision — allowed through
    expect(updated.auxiliaries.find(a => a.id === 'a1').name).toBe('Base_Budget');
  });

  test('regression: once a name collision exists, propagation freezes for the colliding variable', () => {
    // Simulates the corruption a permitted collision would have caused
    // before the guard above existed, to document exactly why the guard
    // must PREVENT the collision rather than try to make the ambiguous-name
    // check any smarter: f1's equation genuinely references a1
    // ('disposal_rate'), but once c1 also carries that name, a1 is renamed
    // successfully (its own record updates) while propagation into f1's
    // equation is silently withheld — the equation is stuck on the stale
    // name until an unrelated later edit turns it into an error.
    const model = baseModel();
    const corrupted = { ...model, constants: model.constants.map(c => c.id === 'c1' ? { ...c, name: 'disposal_rate' } : c) };
    const updated = renameVariableEverywhere(corrupted, 'a1', 'disposal_pct');
    expect(updated.auxiliaries.find(a => a.id === 'a1').name).toBe('disposal_pct'); // a1's own record renamed
    expect(updated.flows.find(f => f.id === 'f1').equation).toBe('disposal_rate * deferred_backlog'); // NOT rewritten — frozen
  });
});

describe('isNameTaken', () => {
  test('true when another variable already has this name', () => {
    expect(isNameTaken(baseModel(), 'base_budget', 'a1')).toBe(true); // c1 has this name
  });

  test('false when checking a variable against its own current name (excluded)', () => {
    expect(isNameTaken(baseModel(), 'disposal_rate', 'a1')).toBe(false); // a1 IS 'disposal_rate'
  });

  test('false for a genuinely free name', () => {
    expect(isNameTaken(baseModel(), 'totally_unused_name', 'a1')).toBe(false);
  });

  test('is case-sensitive', () => {
    expect(isNameTaken(baseModel(), 'Base_Budget', 'a1')).toBe(false); // c1 is 'base_budget', different case
  });

  test('checks across every variable kind, not just one', () => {
    const model = baseModel();
    expect(isNameTaken(model, 'deferred_backlog', 'a1')).toBe(true); // s1, a stock
    expect(isNameTaken(model, 'disposal', 'a1')).toBe(true); // f1, a flow
    expect(isNameTaken(model, 'price_curve', 'a1')).toBe(true); // tf1, a table function
  });
});

// A subscripted variable can give one element its own equation
// (exceptEquations). Renames and the delete check read only the main
// equation, so an override that named the variable kept the old name —
// the model stopped running — and a delete gave no warning at all.
describe('per-element overrides (exceptEquations)', () => {
  const model = () => ({
    stocks: [{ id: 'pop', name: 'Population', initialEquation: 'start_pop', exceptEquations: { West: 'start_pop * west_share' } }],
    flows: [{ id: 'b', name: 'Births', equation: 'Population * rate', exceptEquations: { East: 'Population * rate * east_boost' } }],
    auxiliaries: [{ id: 'a', name: 'Adjusted', equation: '1', exceptEquations: { East: 'east_boost * 2' } }],
    constants: [{ id: 'sp', name: 'start_pop', value: 1 }, { id: 'ws', name: 'west_share', value: 1 }, { id: 'eb', name: 'east_boost', value: 1 }, { id: 'rate', name: 'rate', value: 1 }],
    tableFunctions: [], causalLinks: [], referenceModes: [], goals: [],
  });

  test('a rename rewrites the overrides of flows, auxiliaries and stocks', () => {
    const m = renameVariableEverywhere(model(), 'eb', 'East boost');
    expect(m.flows[0].exceptEquations.East).toBe('Population * rate * "East boost"');
    expect(m.auxiliaries[0].exceptEquations.East).toBe('"East boost" * 2');
    const s = renameVariableEverywhere(model(), 'ws', 'west_fraction');
    expect(s.stocks[0].exceptEquations.West).toBe('start_pop * west_fraction');
  });

  test('a variable without overrides gets no exceptEquations key', () => {
    const m = renameVariableEverywhere(model(), 'rate', 'growth');
    expect(m.constants.find(c => c.id === 'rate').name).toBe('growth');
    expect('exceptEquations' in m.constants[0]).toBe(false);
  });

  test('a variable used only in an override is found, so deleting it warns', () => {
    expect(findVariableReferences(model(), 'eb').map(r => r.name).sort()).toEqual(['Adjusted', 'Births']);
    expect(findVariableReferences(model(), 'ws').map(r => r.name)).toEqual(['Population']);
    expect(planVariableDelete(model(), ['eb']).items).toHaveLength(1);
  });
});
