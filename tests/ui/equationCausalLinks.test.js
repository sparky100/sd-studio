import { describe, test, expect } from 'vitest';
import { buildVariableIndex, syncCausalLinksForEquation } from '../../src/ui/shared/equationCausalLinks.js';

function baseModel() {
  return {
    stocks: [{ id: 's1', name: 'prey' }, { id: 's2', name: 'predator' }],
    flows: [{ id: 'f1', name: 'predation' }],
    auxiliaries: [{ id: 'a1', name: 'growthRate' }],
    constants: [{ id: 'c1', name: 'alpha' }],
    tableFunctions: [],
    causalLinks: [],
  };
}

describe('buildVariableIndex', () => {
  test('maps every variable name to its id and type', () => {
    const index = buildVariableIndex(baseModel());
    expect(index.get('prey')).toEqual({ id: 's1', type: 'stock' });
    expect(index.get('predation')).toEqual({ id: 'f1', type: 'flow' });
    expect(index.get('growthRate')).toEqual({ id: 'a1', type: 'auxiliary' });
    expect(index.get('alpha')).toEqual({ id: 'c1', type: 'constant' });
  });
});

describe('syncCausalLinksForEquation', () => {
  test('adds a link for each variable referenced in a valid equation', () => {
    const model = baseModel();
    const links = syncCausalLinksForEquation(model, 'f1', '0.01*prey*predator');
    expect(links).toHaveLength(2);
    expect(links).toEqual(expect.arrayContaining([
      expect.objectContaining({ fromId: 's1', toId: 'f1', polarity: '+' }),
      expect.objectContaining({ fromId: 's2', toId: 'f1', polarity: '+' }),
    ]));
  });

  test('does not duplicate a link that already exists', () => {
    const model = { ...baseModel(), causalLinks: [{ id: 'cl1', fromId: 's1', toId: 'f1', polarity: '-' }] };
    const links = syncCausalLinksForEquation(model, 'f1', 'prey * 2');
    expect(links).toHaveLength(1);
    expect(links[0]).toEqual({ id: 'cl1', fromId: 's1', toId: 'f1', polarity: '-' }); // untouched, not overwritten
  });

  test('never removes an existing link, even if the new equation stops referencing it', () => {
    const model = { ...baseModel(), causalLinks: [{ id: 'cl1', fromId: 's2', toId: 'f1', polarity: '+' }] };
    const links = syncCausalLinksForEquation(model, 'f1', 'prey * 2'); // no longer references predator
    expect(links).toContainEqual({ id: 'cl1', fromId: 's2', toId: 'f1', polarity: '+' });
  });

  test('ignores TIME and self-references', () => {
    const model = baseModel();
    const links = syncCausalLinksForEquation(model, 'a1', 'TIME + growthRate');
    expect(links).toHaveLength(0);
  });

  test('does not add links for an unparseable equation', () => {
    const model = baseModel();
    const links = syncCausalLinksForEquation(model, 'f1', 'prey * ');
    expect(links).toHaveLength(0);
  });

  test("skips a flow's own SOURCE stock — detectLoops already adds an equivalent sourceStock->flow edge", () => {
    const model = {
      ...baseModel(),
      flows: [{ id: 'f1', name: 'predation', sourceStockId: 's1', destStockId: null }],
    };
    // References both its own source stock (prey) and an unrelated one (predator).
    const links = syncCausalLinksForEquation(model, 'f1', '0.01*prey*predator');
    expect(links).toHaveLength(1);
    expect(links[0]).toMatchObject({ fromId: 's2', toId: 'f1' }); // predator, not prey
  });

  test("does NOT skip a flow's own DEST stock — the auto-pipe edge runs the opposite direction (SIR-style reinforcing loop)", () => {
    // Classic SIR: an "infection" flow moves people susceptible -> infected,
    // and its rate is beta*susceptible*infected -- infected is simultaneously
    // this flow's destination AND a rate-determinant. detectLoops only ever
    // auto-generates a flow->dest edge (mass accumulating), never dest->flow,
    // so without an explicit causal link the S-I reinforcing loop can't be
    // detected or shown on the canvas at all.
    const model = {
      stocks: [{ id: 's1', name: 'susceptible' }, { id: 's2', name: 'infected' }],
      flows: [{ id: 'f1', name: 'infection', sourceStockId: 's1', destStockId: 's2' }],
      auxiliaries: [], constants: [{ id: 'c1', name: 'beta' }], tableFunctions: [], causalLinks: [],
    };
    const links = syncCausalLinksForEquation(model, 'f1', 'beta*susceptible*infected');
    expect(links).toHaveLength(2);
    expect(links).toEqual(expect.arrayContaining([
      expect.objectContaining({ fromId: 'c1', toId: 'f1' }), // beta
      expect.objectContaining({ fromId: 's2', toId: 'f1' }), // infected (own dest stock, still linked)
    ]));
    // susceptible (own source stock) is still correctly skipped.
    expect(links.some(l => l.fromId === 's1')).toBe(false);
  });

  test('empty/blank equation is a no-op', () => {
    const model = baseModel();
    expect(syncCausalLinksForEquation(model, 'f1', '')).toBe(model.causalLinks);
    expect(syncCausalLinksForEquation(model, 'f1', '   ')).toBe(model.causalLinks);
  });
});
