import { describe, test, expect } from 'vitest';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promptExampleModel } from '../../src/data/promptExampleModel.js';
import { createModelExport } from '../../src/db/modelTransfer.js';
import { splitImportedScenarios } from '../../src/db/scenarioTransfer.js';
import { prepareNewModelJson } from '../../src/ui/shared/prepareNewModelJson.js';
import { resolveImportPolarities } from '../../src/ui/shared/importPolarities.js';
import { normaliseModelInput, save, safeFileName, formatGuide } from '../../mcp/src/tools.js';
import { MODEL_INTERCHANGE_GUIDE } from '../../src/engine/modelInterchange.js';
import { buildPromptPackText } from '../../src/llm/prompts.js';
import { validateModel } from '../../src/engine/validator.js';
import { buildImportLink, parseImportLink } from '../../src/shared/importLink.js';

function completeModel() {
  const model = structuredClone(promptExampleModel);
  const stockId = model.stocks[0].id;
  const constantId = model.constants[0].id;
  Object.assign(model, {
    notes: '# Why this matters\n\nContinuity of supply costs money.\n\n- Compare the options.\n- Check the assumptions.\n',
    tags: ['demonstrator', 'electricity'],
    loopNameChanges: [{ path: [stockId, model.flows[0].id], name: 'Customer acquisition' }],
    annotations: [{ id: 'note', text: 'Review the assumptions', color: '#3498DB' }],
    tests: [
      { id: 'recorded', label: 'Starting accounts', kind: 'recorded', variableId: stockId, metric: 'at', time: 0, expected: 1000, tolerance: 5, toleranceMode: 'percent' },
      { id: 'balance', label: 'Identity', kind: 'balance', left: { variableId: stockId }, right: { variableId: stockId }, at: 'every', tolerance: 0.01, toleranceMode: 'absolute' },
      { id: 'stock-balance', label: 'Flows balance', kind: 'stock_balance', variableId: stockId, at: 'end', tolerance: 0.01, toleranceMode: 'absolute' },
    ],
    goals: [{ id: 'goal', label: 'Keep accounts nonnegative', variableId: stockId, metric: 'always', operator: '>=', target: 0 }],
    referenceModes: [{ id: 'ref', variableId: stockId, description: 'Illustrative observation', trendSketch: 'rising', sketchData: [{ time: 0, value: 1000 }], evidenceId: 'ev' }],
    evidence: [{ id: 'ev', name: 'Supplied observation', type: 'data', source: 'Fixture observation, not a real-world source', description: 'Test-only observation', strength: 'moderate', dateCaptured: '2026-11-04', dataPoints: [{ time: 0, value: 1000 }], units: 'accounts', lastVerified: '2026-11-04' }],
    assumptions: [{ id: 'as', name: 'Provisional price input', text: 'Held fixed for this illustrative calculation; no market source has been supplied.', contested: true, confidence: 'low' }],
    backingLinks: [
      { id: 'be', recordType: 'evidence', recordId: 'ev', targetType: 'stock', targetId: stockId },
      { id: 'ba', recordType: 'assumption', recordId: 'as', targetType: 'variable', targetId: constantId },
    ],
    backingLinkSettings: { staleEvidenceMonths: 18 },
    openQuestions: [{ id: 'q', text: 'Which input matters most?' }],
    layoutHints: { subModelOrder: model.subModels.map(s => s.id) },
    extensionExample: { keep: ['unknown compatible JSON', 0, false] },
  });
  model.subscriptRanges = [
    { id: 'regions', name: 'Region', elements: ['East', 'West'], description: 'Test regions' },
    { id: 'products', name: 'Product', elements: ['Power'], description: 'Test products' },
  ];
  model.constants.push({ id: 'regional', name: 'regional_limit', value: { 'East|Power': 1, 'West|Power': 2 }, subscripts: ['regions', 'products'], units: 'unitless', description: 'Illustrative regional input', elementBounds: { 'East|Power': { min: 0, max: 5 } }, elementDescriptions: { 'East|Power': 'Illustrative eastern limit' } });
  model.tableFunctions.push({ id: 'curve', name: 'regional_curve', inputVariableId: null, outputUnits: 'unitless', description: 'Illustrative curve', interpolation: 'linear', extrapolation: 'clamp', xyData: [{ x: 0, y: 0 }, { x: 10, y: 1 }], subscripts: ['regions'], exceptTables: { East: [{ x: 0, y: 0 }, { x: 10, y: 2 }] } });
  model.stocks[0].port = 'out';
  model.subModels[0].interface = 'declared';
  model.subModels[0].testedHash = 'test-fixture-metadata';
  model.subModels[0].testedAt = '2026-11-04';
  model.scenarios = [
    { name: 'Higher input', description: 'Raise the input and compare the outcome.', overrides: { [constantId]: 2 } },
    { name: 'Regional change', description: 'Change only the eastern limit.', overrides: { 'regional::East|Power': 3, [stockId]: 500 } },
  ];
  return model;
}

describe('complete native JSON exchange', () => {
  test('app export → MCP save → app import → app export preserves every supplied model field', async () => {
    const initial = completeModel();
    const { scenarios, modelJson } = splitImportedScenarios(initial);
    const prepared = prepareNewModelJson(resolveImportPolarities(modelJson).model);
    prepared.graph.ghosts = [{ id: 'ghost-input', variableId: prepared.constants[0].id, x: 32, y: 64 }];
    prepared.graph.pinnedIds = [prepared.stocks[0].id];
    prepared.graph.structurePinnedIds = [prepared.stocks[0].id];
    prepared.graph.structureNodes = { [prepared.stocks[0].id]: { x: 300, y: 400 } };
    prepared.graph.extensionSetting = { visible: false };
    expect(validateModel(prepared).errors).toEqual([]);
    const exported = await createModelExport({ ...prepared, id: 'original', user_id: 'owner', is_public: false, row_version: 7 }, async () => ({ data: scenarios }));
    const folder = await mkdtemp(join(tmpdir(), 'loop-format-'));
    try {
      const saved = await save({ model: JSON.parse(JSON.stringify(exported)) }, folder);
      expect(saved).not.toMatch(/Not saved/);
      const file = JSON.parse(await readFile(join(folder, safeFileName(initial.name) + '.json'), 'utf8'));
      const imported = splitImportedScenarios(file);
      const reimported = prepareNewModelJson(resolveImportPolarities(imported.modelJson).model);
      const again = await createModelExport({ ...reimported, id: 'new-identity' }, async () => ({ data: imported.scenarios }));
      const { sourceModelId: _old, ...portableBefore } = exported;
      const { sourceModelId: _new, ...portableAfter } = again;
      expect(portableAfter).toEqual(portableBefore);
      expect(again.notes).toBe(initial.notes);
      expect(again.scenarios).toEqual(initial.scenarios);
      expect(Object.values(again.loopNames)).toContain('Customer acquisition');
      expect(again).not.toHaveProperty('user_id');
      expect(reimported).not.toHaveProperty('scenarios');
      expect(reimported).not.toHaveProperty('loopFormat');
      expect(normaliseModelInput({ name: initial.name, model_json: reimported }).extensionExample).toEqual(initial.extensionExample);
    } finally { await rm(folder, { recursive: true, force: true }); }
  });

  test('optional notes and scenarios are not required or synthesized', async () => {
    const minimal = { name: 'Small', stocks: [], flows: [], auxiliaries: [], constants: [] };
    const exported = await createModelExport({ ...minimal, id: 'new' }, async () => ({ data: [] }));
    expect(exported).not.toHaveProperty('notes');
    expect(exported).not.toHaveProperty('scenarios');
    const imported = splitImportedScenarios(exported);
    expect(imported.modelJson).toEqual(minimal);
    expect(normaliseModelInput(minimal)).not.toHaveProperty('notes');
  });

  test('the compressed Open in Loop transport preserves the complete native content', async () => {
    const model = completeModel();
    const link = await buildImportLink(model, { baseUrl: 'https://loop.test/', targetId: 'original' });
    expect(await parseImportLink(link)).toEqual({ model, targetId: 'original' });
  });

  test('MCP and prompt pack include the identical optional-content and provenance contract', () => {
    expect(buildPromptPackText()).toContain(MODEL_INTERCHANGE_GUIDE);
    expect(formatGuide('none')).toContain(MODEL_INTERCHANGE_GUIDE);
    expect(formatGuide('none')).toContain('resolves them to IDs');
  });

  test('the MCP example demonstrates optional notes/scenarios and records its unsourced inputs as assumptions', () => {
    const example = JSON.parse(formatGuide('basic').split(/EXAMPLE — [^\n]*\n/)[1]);
    expect(example.notes).toContain('No market data has been supplied');
    expect(example.scenarios[0].overrides).toEqual({ co_churn_rate: 0.02 });
    expect(example.evidence).toEqual([]);
    for (const c of example.constants) {
      const link = example.backingLinks.find(b => b.targetId === c.id && b.recordType === 'assumption');
      expect(link).toBeDefined();
      expect(example.assumptions.some(a => a.id === link.recordId)).toBe(true);
    }
  });
});

describe('complete export or an explicit failure', () => {
  test.each([
    async () => { throw new Error('offline'); },
    async () => ({ data: null, error: { message: 'denied' } }),
    async () => ({ data: null, error: null }),
    async () => ({ data: [], error: { message: 'query failed' } }),
  ])('a failed scenario query cannot produce a file missing scenarios', async fetchScenarios => {
    await expect(createModelExport({ id: 'm', notes: 'Keep me' }, fetchScenarios)).rejects.toThrow();
  });
});
