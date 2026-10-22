// "Open in Loop": the link format, and saving what arrives as a new model or
// as an update to the model the file was exported from.
import { describe, test, expect, vi, beforeEach } from 'vitest';

vi.mock('../../src/db/models.js', () => ({
  getModel: vi.fn(),
  createModel: vi.fn(),
  updateModel: vi.fn(),
  getMyCollaboratorRole: vi.fn(),
  createModelVersion: vi.fn(),
  getScenarios: vi.fn(),
  createScenario: vi.fn(() => Promise.resolve({ data: {} })),
}));

import { getModel, createModel, updateModel, getMyCollaboratorRole, createModelVersion, getScenarios, createScenario } from '../../src/db/models.js';
import { buildImportLink, parseImportLink, isImportLink } from '../../src/shared/importLink.js';
import { findUpdatableTarget, saveImportAsNew, updateModelFromImport, UPDATE_VERSION_LABEL } from '../../src/db/importFromLink.js';
import { splitImportedScenarios } from '../../src/db/scenarioTransfer.js';
import { referenceModels } from '../../src/data/referenceModels.js';

const bass = referenceModels.find(m => m.id === 'ref-bass-diffusion');

beforeEach(() => vi.clearAllMocks());

describe('import links', () => {
  test('round-trip the model and its target, compressed', async () => {
    const model = { ...bass, name: 'Bass' };
    const link = await buildImportLink(model, { baseUrl: 'https://loop.test/', targetId: 'm-1' });
    expect(link).toMatch(/^https:\/\/loop\.test\/#import\?z=[\w-]+&target=m-1$/);
    expect(link.length).toBeLessThan(JSON.stringify(model).length);
    expect(isImportLink(new URL(link).hash)).toBe(true);
    expect(await parseImportLink(link)).toEqual({ model, targetId: 'm-1' });
    expect((await parseImportLink(await buildImportLink(model))).targetId).toBeNull();
  });

  test('reject links without a model', async () => {
    await expect(parseImportLink('https://loop.test/')).rejects.toThrow(/Not an import link/);
    await expect(parseImportLink('#import?target=x')).rejects.toThrow(/No model/);
    await expect(parseImportLink('#import?z=AAAA')).rejects.toThrow();
  });

  test('the source model id is file-level: it never reaches model_json', () => {
    const { modelJson } = splitImportedScenarios({ ...bass, sourceModelId: 'm-1', loopFormat: 1 });
    expect(modelJson).not.toHaveProperty('sourceModelId');
    expect(modelJson).not.toHaveProperty('loopFormat');
  });
});

describe('the target model', () => {
  test('the owner and editors may update it; viewers and strangers get a new model', async () => {
    getModel.mockResolvedValue({ data: { id: 'm-1', user_id: 'owner' }, error: null });
    expect(await findUpdatableTarget('m-1', 'owner')).toEqual({ model: { id: 'm-1', user_id: 'owner' }, reason: null });
    getMyCollaboratorRole.mockResolvedValueOnce('editor');
    expect((await findUpdatableTarget('m-1', 'ed')).model).toEqual({ id: 'm-1', user_id: 'owner' });
    getMyCollaboratorRole.mockResolvedValueOnce('viewer');
    expect(await findUpdatableTarget('m-1', 'v')).toEqual({ model: null, reason: 'readonly' });
    getModel.mockResolvedValueOnce({ data: null, error: { code: 'PGRST116' } });
    expect(await findUpdatableTarget('m-1', 'x')).toEqual({ model: null, reason: 'missing' });
    expect(await findUpdatableTarget(null, 'x')).toEqual({ model: null, reason: null });
  });
});

describe('saving', () => {
  const imported = { ...bass, name: 'Bass v2', description: 'edited', sourceModelId: 'm-1', loopFormat: 1, scenarios: [
    { name: 'Viral', overrides: { q: 0.6 } }, { name: 'New one', overrides: { p: 0.05 } },
  ] };

  test('as a new model, with its scenarios', async () => {
    createModel.mockResolvedValue({ data: { id: 'new' }, error: null });
    expect(await saveImportAsNew(imported, 'u')).toEqual({ id: 'new' });
    const [, name, description, modelJson] = createModel.mock.calls[0];
    expect([name, description]).toEqual(['Bass v2', 'edited']);
    expect(modelJson).not.toHaveProperty('sourceModelId');
    expect(modelJson).not.toHaveProperty('scenarios');
    expect(createScenario).toHaveBeenCalledTimes(2);
  });

  test('as an update: the current model is kept as a version first, the row is replaced at its row_version, and only new scenarios are added', async () => {
    const target = { id: 'm-1', name: 'Bass', description: 'old', model_json: { stocks: [] }, row_version: 7 };
    createModelVersion.mockResolvedValue({ data: {}, error: null });
    updateModel.mockResolvedValue({ data: { id: 'm-1', row_version: 8 }, error: null });
    getScenarios.mockResolvedValue({ data: [{ name: 'Viral' }] });
    expect(await updateModelFromImport(target, imported, 'u')).toEqual({ id: 'm-1', row_version: 8 });
    expect(createModelVersion).toHaveBeenCalledWith('m-1', 'u', UPDATE_VERSION_LABEL, { stocks: [] });
    expect(createModelVersion.mock.invocationCallOrder[0]).toBeLessThan(updateModel.mock.invocationCallOrder[0]);
    const [id, updates, expected] = updateModel.mock.calls[0];
    expect([id, expected, updates.name, updates.description]).toEqual(['m-1', 7, 'Bass v2', 'edited']);
    expect(updates.model_json.stocks.map(s => s.name)).toEqual(bass.stocks.map(s => s.name));
    expect(updates.model_json).not.toHaveProperty('sourceModelId');
    expect(createScenario).toHaveBeenCalledTimes(1);
    expect(createScenario.mock.calls[0][2]).toBe('New one');
  });

  test('nothing is replaced when the version cannot be saved, and a failed update says why', async () => {
    const target = { id: 'm-1', model_json: {}, row_version: 1 };
    createModelVersion.mockResolvedValueOnce({ data: null, error: { message: 'denied' } });
    await expect(updateModelFromImport(target, imported, 'u')).rejects.toThrow(/nothing was changed: denied/);
    expect(updateModel).not.toHaveBeenCalled();
    createModelVersion.mockResolvedValueOnce({ data: {}, error: null });
    updateModel.mockResolvedValueOnce({ data: null, error: { code: 'SD_VERSION_CONFLICT', message: 'This model was changed by someone else since you opened it.' } });
    await expect(updateModelFromImport(target, imported, 'u')).rejects.toThrow(/changed by someone else/);
  });
});
