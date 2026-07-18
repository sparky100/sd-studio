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

  test("skips a flow's own connected stock — the pipe already shows that dependency", () => {
    const model = {
      ...baseModel(),
      flows: [{ id: 'f1', name: 'predation', sourceStockId: 's1', destStockId: null }],
    };
    // References both its own source stock (prey) and an unrelated one (predator).
    const links = syncCausalLinksForEquation(model, 'f1', '0.01*prey*predator');
    expect(links).toHaveLength(1);
    expect(links[0]).toMatchObject({ fromId: 's2', toId: 'f1' }); // predator, not prey
  });

  test('empty/blank equation is a no-op', () => {
    const model = baseModel();
    expect(syncCausalLinksForEquation(model, 'f1', '')).toBe(model.causalLinks);
    expect(syncCausalLinksForEquation(model, 'f1', '   ')).toBe(model.causalLinks);
  });
});
