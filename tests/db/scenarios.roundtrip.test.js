// Saved scenarios in Export JSON / Import JSON (src/db/scenarioTransfer.js):
// what export writes, import must turn back into the same scenarios, and
// none of it may reach model_json.
import { describe, test, expect } from 'vitest';
import { scenariosForExport, splitImportedScenarios } from '../../src/db/scenarioTransfer.js';

const rows = [
  { id: 'sc1', model_id: 'm1', user_id: 'u1', name: 'High growth', description: 'Optimistic', overrides: { c1: 0.3, 'c2::North': 5 }, created_at: '2026-10-01' },
  { id: 'sc2', model_id: 'm1', user_id: 'u1', name: 'Low', description: null, overrides: { s1: 10 }, created_at: '2026-10-02' },
];

describe('scenarios round-trip through an exported file', () => {
  test('export → JSON → import gives back the same scenarios, and model_json has none', () => {
    const file = JSON.parse(JSON.stringify({ name: 'M', stocks: [], scenarios: scenariosForExport(rows) }));
    const { modelJson, scenarios } = splitImportedScenarios(file);
    expect(modelJson).toEqual({ name: 'M', stocks: [] });
    expect(scenarios).toEqual([
      { name: 'High growth', description: 'Optimistic', overrides: { c1: 0.3, 'c2::North': 5 } },
      { name: 'Low', description: '', overrides: { s1: 10 } },
    ]);
  });

  test('database-only fields never reach the file', () => {
    for (const s of scenariosForExport(rows)) expect(Object.keys(s).sort()).toEqual(['description', 'name', 'overrides']);
  });

  test('a file without scenarios is passed through untouched', () => {
    const file = { name: 'M', stocks: [] };
    expect(splitImportedScenarios(file)).toEqual({ modelJson: file, scenarios: [] });
  });

  test('scenarios without a name or any numeric override are dropped, as in the Scenarios panel', () => {
    const { scenarios } = splitImportedScenarios({ scenarios: [
      { name: '', overrides: { c1: 1 } },
      { name: 'No overrides', overrides: {} },
      { name: 'Bad values', overrides: { c1: 'x', c2: null } },
      { name: 'Mixed', overrides: { c1: 'x', c2: 2 } },
    ] });
    expect(scenarios).toEqual([{ name: 'Mixed', description: '', overrides: { c2: 2 } }]);
    expect(splitImportedScenarios({ scenarios: 'nope' }).scenarios).toEqual([]);
  });
});

// Export JSON stamps the file's format version (modelFormat.js) so an older
// Loop MCP server can say "update me". It describes the file, not the
// model, so import must not store it in model_json.
describe('the file format stamp', () => {
  test('is stripped on import, with or without scenarios', () => {
    expect(splitImportedScenarios({ name: 'm', loopFormat: 1, stocks: [] }).modelJson).toEqual({ name: 'm', stocks: [] });
    const withScenarios = splitImportedScenarios({ name: 'm', loopFormat: 1, scenarios: [{ name: 'S', overrides: { a: 1 } }] });
    expect('loopFormat' in withScenarios.modelJson).toBe(false);
    expect(withScenarios.scenarios).toHaveLength(1);
  });
});
