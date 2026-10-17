// The local Loop MCP server's tool logic (mcp/src/tools.js). The server
// itself is exercised end to end over MCP stdio by mcp/test/e2e.test.mjs.
import { describe, test, expect, beforeEach, afterEach } from 'vitest';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
  normaliseModelInput, resolveInFolder, safeFileName, nonFinitePaths, runConfig, formatGuide,
  validationReport, save, run, calibrate, ToolError, MAX_STEPS,
} from '../../mcp/src/tools.js';
import { referenceModels } from '../../src/data/referenceModels.js';
import { validateModel } from '../../src/engine/validator.js';
import { prepareNewModelJson } from '../../src/ui/shared/prepareNewModelJson.js';

const bass = referenceModels.find(m => m.id === 'ref-bass-diffusion');
const walkthrough = referenceModels.find(m => m.id === 'ref-fit-to-data-walkthrough');

describe('model input', () => {
  test('accepts a Loop export, a { model_json } envelope, or either as a JSON string', () => {
    const exported = { ...bass, is_public: false, is_locked: false };
    const m = normaliseModelInput(exported);
    expect(m.stocks).toHaveLength(bass.stocks.length);
    expect(m).not.toHaveProperty('id');
    expect(m).not.toHaveProperty('is_public');
    const { id: _id, name, description, ...modelJson } = bass;
    const fromEnvelope = normaliseModelInput(JSON.stringify({ name, description, model_json: modelJson }));
    expect(fromEnvelope.name).toBe(name);
    expect(fromEnvelope.flows).toHaveLength(bass.flows.length);
  });
  test('missing list fields become empty lists, so the validator never meets undefined', () => {
    const m = normaliseModelInput({ name: 'x' });
    for (const f of ['stocks', 'flows', 'auxiliaries', 'constants', 'tableFunctions', 'causalLinks', 'goals', 'evidence', 'backingLinks']) expect(m[f]).toEqual([]);
    expect(m.experimentDefaults).toEqual({});
    expect(() => validateModel(m)).not.toThrow();
  });
  test('bad input is a readable error', () => {
    expect(() => normaliseModelInput('{oops')).toThrow(ToolError);
    expect(() => normaliseModelInput([1])).toThrow(/Loop model JSON object/);
  });
});

describe('files', () => {
  test('only files inside the models folder', () => {
    expect(resolveInFolder('/m', 'A model')).toBe(path.resolve('/m/A model.json'));
    expect(() => resolveInFolder('/m', '../etc/passwd')).toThrow(/inside your Loop models folder/);
    expect(() => resolveInFolder('/m', '')).toThrow(ToolError);
  });
  test('file names drop characters no OS allows', () => {
    expect(safeFileName('Bass / v2: "final"')).toBe('Bass v2 final');
    expect(safeFileName('  ')).toBe('Untitled model');
  });
  test('non-finite numbers are found with their path', () => {
    expect(nonFinitePaths({ constants: [{ value: NaN }], x: 1 })).toEqual(['constants[0].value']);
  });
});

describe('format and runs', () => {
  test('the format guide is the prompt pack\'s rules without its chat response format', () => {
    const g = formatGuide('none');
    expect(g).toMatch(/Required schema:/);
    expect(g).not.toMatch(/RESPONSE FORMAT:/);
    expect(g).not.toMatch(/EXAMPLE/);
  });
  test('the example models in the guide are valid', () => {
    for (const ex of ['basic', 'with-data']) {
      const json = formatGuide(ex).split(/EXAMPLE — [^\n]*\n/)[1];
      expect(validateModel(normaliseModelInput(json)).errors).toEqual([]);
    }
  });
  test('run settings: overrides apply, and runs over the step limit are refused', () => {
    expect(runConfig(bass, { stopTime: 50 })).toEqual({ stopTime: 50 });
    expect(runConfig(bass)).toEqual({});
    expect(() => runConfig(bass, { stopTime: MAX_STEPS, dt: 0.5 })).toThrow(/step limit/);
    expect(() => runConfig(bass, { dt: 0 })).toThrow(ToolError);
  });
  test('validation report counts errors and keeps the warnings', () => {
    const r = validationReport(normaliseModelInput({ stocks: [{ id: 's', name: 'S', initialEquation: 'foo' }] }));
    expect(r.errors).toHaveLength(1);
    expect(r.text).toMatch(/^1 error — Loop won't run this model/);
  });
});

describe('saving and calibrating', () => {
  let folder;
  beforeEach(async () => { folder = await mkdtemp(path.join(os.tmpdir(), 'loop-mcp-unit-')); });
  afterEach(async () => { await rm(folder, { recursive: true, force: true }); });

  test('a saved model imports through Loop\'s own Import JSON path', async () => {
    const msg = await save({ name: 'Bass test', model: bass }, folder);
    expect(msg).toMatch(/Model Library → \+ New Model → Import JSON/);
    // What ModelLibrary's handleFileImport does with the file.
    const parsed = JSON.parse(await readFile(path.join(folder, 'Bass test.json'), 'utf8'));
    expect(validateModel(parsed).errors).toEqual([]);
    expect(parsed.name).toBe('Bass test');
    expect(parsed).not.toHaveProperty('id');
    const prepared = prepareNewModelJson(parsed);
    expect(prepared.stocks).toHaveLength(bass.stocks.length);
    expect(await run({ file: 'Bass test' }, folder)).toMatch(/Ran "Bass test"/);
  });

  test('saving refuses NaN rather than writing null', async () => {
    const broken = structuredClone(bass);
    broken.constants[0].value = NaN;
    expect(await save({ name: 'NaN', model: broken }, folder)).toMatch(/aren't real numbers.*constants\[0\]\.value/);
  });

  test('calibration reproduces the in-app Fit to data walkthrough without changing the model', async () => {
    const out = await calibrate({ model: walkthrough, constants: ['advertising_effect', 'word_of_mouth'] }, folder);
    expect(out).toMatch(/advertising_effect: 0\.015 → 0\.004/);
    expect(out).toMatch(/customers: 52% → 2%/);
    expect(out).toMatch(/has not been changed/);
    await expect(calibrate({ model: walkthrough, constants: [] }, folder)).rejects.toThrow(/Name the constants/);
    expect(await calibrate({ model: bass, constants: ['x'] }, folder)).toMatch(/No data is attached/);
  });
});
