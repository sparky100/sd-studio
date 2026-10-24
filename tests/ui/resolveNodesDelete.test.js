import { describe, test, expect } from 'vitest';
import { resolveNodesDelete } from '../../src/ui/visual-designer/resolveNodesDelete.js';

// Deleting a variable used to leave its id behind in the Run settings'
// lists, a sub-model's headline and the model's tests — none of them break
// a run, but a test of a deleted variable checks nothing forever.
describe('resolveNodesDelete — what else goes with a variable', () => {
  const model = () => ({
    stocks: [{ id: 's', name: 'S', initialEquation: '1' }],
    flows: [], auxiliaries: [{ id: 'a', name: 'A', equation: 'S' }], constants: [], tableFunctions: [],
    tests: [{ id: 't1', variableId: 'a' }, { id: 't2', variableId: 's' }],
    experimentDefaults: { stopTime: 5, outputVariables: ['a', 's'], hiddenSliderParams: ['a'] },
    subModels: [{ id: 'sm', name: 'G', headlineVariableId: 'a' }, { id: 'sm2', name: 'H', headlineVariableId: 's' }],
  });

  test('its tests, its run-settings entries and a headline that pointed at it', () => {
    const m = resolveNodesDelete(model(), ['a']);
    expect(m.tests.map(t => t.id)).toEqual(['t2']);
    expect(m.experimentDefaults.outputVariables).toEqual(['s']);
    expect(m.experimentDefaults.hiddenSliderParams).toEqual([]);
    expect(m.experimentDefaults.stopTime).toBe(5);
    expect(m.subModels).toEqual([{ id: 'sm', name: 'G', headlineVariableId: null }, { id: 'sm2', name: 'H', headlineVariableId: 's' }]);
  });

  test('a model without those fields does not gain them', () => {
    const { tests: _t, subModels: _s, experimentDefaults: _e, ...bare } = model();
    const m = resolveNodesDelete(bare, ['a']);
    expect('tests' in m).toBe(false);
    expect('subModels' in m).toBe(false);
    expect('experimentDefaults' in m).toBe(false);
    expect('outputGroups' in m).toBe(false);
  });

  test("its membership of an output group, but not the group itself", () => {
    // A named section is the modeller's, not the variable's: emptying one is
    // not a request to delete it, and it can be filled again.
    const withGroups = {
      ...model(),
      outputGroups: [
        { id: 'g1', name: 'Cash', variableIds: ['a', 's'] },
        { id: 'g2', name: 'Empty', variableIds: ['a'] },
      ],
    };
    const m = resolveNodesDelete(withGroups, ['a']);
    expect(m.outputGroups).toEqual([
      { id: 'g1', name: 'Cash', variableIds: ['s'] },
      { id: 'g2', name: 'Empty', variableIds: [] },
    ]);
    // ...and the flat list is cleaned at the same time, as before.
    expect(m.experimentDefaults.outputVariables).toEqual(['s']);
  });
});
