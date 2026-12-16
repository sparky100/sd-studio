import { describe, test, expect } from 'vitest';
import { runnableScenarios, scenarioModel, combinedOverrides, scenarioRunName } from '../../src/ui/execute/runScenario.js';

const model = { id: 'm', name: 'M', stocks: [], flows: [], auxiliaries: [], constants: [{ id: 'c1', name: 'a', value: 1 }, { id: 'c2', name: 'b', value: 2 }] };

describe('runScenario', () => {
  test('proposals are not offered as runnable scenarios', () => {
    const rows = [{ id: 1, name: 'A', overrides: {} }, { id: 2, name: 'P', overrides: {}, proposal_status: 'open' }, null];
    expect(runnableScenarios(rows).map(s => s.name)).toEqual(['A']);
    expect(runnableScenarios(undefined)).toEqual([]);
  });

  test('the scenario model applies its overrides; no scenario is the base model', () => {
    expect(scenarioModel(model, null)).toBe(model);
    expect(scenarioModel(model, { overrides: {} })).toBe(model);
    const m = scenarioModel(model, { overrides: { c1: 9 } });
    expect(m.constants.map(c => c.value)).toEqual([9, 2]);
    expect(model.constants[0].value).toBe(1);
  });

  test('a saved preview of a scenario keeps the scenario values under the sliders', () => {
    expect(combinedOverrides({ overrides: { c1: 9, c2: 3 } }, { c1: 4 })).toEqual({ c1: 4, c2: 3 });
    expect(combinedOverrides(null, { c1: 4 })).toEqual({ c1: 4 });
  });

  test('run names', () => {
    expect(scenarioRunName('M', null)).toBe('M');
    expect(scenarioRunName('M', { name: 'High' })).toBe('M · High');
    expect(scenarioRunName('', null)).toBe('Model');
  });
});
