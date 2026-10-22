// Keeping users' copies of the Loop MCP server current (mcp/src/updates.js)
// and telling them when a model needs a newer server (modelFormat.js).
import { describe, test, expect, beforeEach, afterEach } from 'vitest';
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { isNewerVersion, updateCheckEnabled, checkForUpdate, updateNotice } from '../../mcp/src/updates.js';
import { run, save, editModel, readModel, takeNotices } from '../../mcp/src/tools.js';
import { MODEL_FORMAT_VERSION } from '../../src/engine/modelFormat.js';
import { referenceModels } from '../../src/data/referenceModels.js';

const bass = referenceModels.find(m => m.id === 'ref-bass-diffusion');
const json = body => async () => ({ ok: true, json: async () => body });

describe('the update check', () => {
  test('compares versions numerically', () => {
    expect(isNewerVersion('0.10.0', '0.9.9')).toBe(true);
    expect(isNewerVersion('0.4.0', '0.4.0')).toBe(false);
    expect(isNewerVersion('0.4', '0.4.1')).toBe(false);
    expect(isNewerVersion('1.0.0-beta', '0.9.0')).toBe(true);
  });

  test('can be switched off', () => {
    expect(updateCheckEnabled({}, [])).toBe(true);
    expect(updateCheckEnabled({ LOOP_UPDATE_CHECK: 'false' }, [])).toBe(false);
    expect(updateCheckEnabled({}, ['--no-update-check'])).toBe(false);
    // The desktop extension passes its setting through; unset, it is the literal placeholder.
    expect(updateCheckEnabled({ LOOP_UPDATE_CHECK: '${user_config.check_updates}' }, [])).toBe(true);
  });

  test('reports a newer version with its notes', async () => {
    const u = await checkForUpdate({ current: '0.4.0', fetchImpl: json({ version: '0.5.0', notes: 'Faster.' }) });
    expect(u).toEqual({ latest: '0.5.0', notes: 'Faster.' });
    expect(updateNotice(u, '0.4.0')).toMatch(/0\.5\.0 \(this one is 0\.4\.0\).*Faster\..*Connect AI app/);
  });

  test('says nothing when current, offline, or given nonsense — and never throws', async () => {
    expect(await checkForUpdate({ current: '0.5.0', fetchImpl: json({ version: '0.5.0' }) })).toBeNull();
    expect(await checkForUpdate({ current: '0.4.0', fetchImpl: async () => { throw new Error('offline'); } })).toBeNull();
    expect(await checkForUpdate({ current: '0.4.0', fetchImpl: async () => ({ ok: false }) })).toBeNull();
    expect(await checkForUpdate({ current: '0.4.0', fetchImpl: json({ nope: 1 }) })).toBeNull();
    const hangs = (_url, { signal }) => new Promise((_, reject) => signal.addEventListener('abort', () => reject(new Error('aborted'))));
    expect(await checkForUpdate({ current: '0.4.0', fetchImpl: hangs, timeoutMs: 20 })).toBeNull();
  });

  test('sends nothing but a plain GET of the public file', async () => {
    let seen;
    await checkForUpdate({ current: '0.4.0', url: 'https://example.test/v.json', fetchImpl: async (url, opts) => { seen = { url, opts }; return { ok: true, json: async () => ({ version: '0.4.0' }) }; } });
    expect(seen.url).toBe('https://example.test/v.json');
    expect(seen.opts.method).toBeUndefined();
    expect(seen.opts.body).toBeUndefined();
  });
});

describe('a model from a newer Loop', () => {
  let folder;
  beforeEach(async () => { folder = await mkdtemp(path.join(os.tmpdir(), 'loop-mcp-format-')); takeNotices(); });
  afterEach(async () => { await rm(folder, { recursive: true, force: true }); });
  const newer = () => ({ ...bass, loopFormat: MODEL_FORMAT_VERSION + 1 });

  test('is still run, with a note that the server may be out of date', async () => {
    await run({ model: newer() }, folder);
    const notes = takeNotices();
    expect(notes).toHaveLength(1);
    expect(notes[0]).toMatch(/saved by a newer version of Loop.*Connect AI app/);
  });

  test('a current model gets no note', async () => {
    await run({ model: { ...bass, loopFormat: MODEL_FORMAT_VERSION } }, folder);
    await readModel(folder, (await save({ name: 'Plain', model: bass }, folder)).match(/"(Plain[^"]*\.json)"/)[1]);
    expect(takeNotices()).toEqual([]);
  });

  test('is not edited or re-saved by an older server', async () => {
    await writeFile(path.join(folder, 'new.json'), JSON.stringify(newer()));
    await expect(editModel({ file: 'new', operations: [{ op: 'update', name: 'p', value: 0.02 }] }, folder)).rejects.toThrow(/newer version of Loop/);
    expect(await save({ name: 'Copy', model: newer() }, folder)).toMatch(/^Not saved — this model comes from a newer version/);
  });

  test('files this server writes say which format they need', async () => {
    await save({ name: 'Stamped', model: bass }, folder);
    expect(JSON.parse(await readFile(path.join(folder, 'Stamped.json'), 'utf8')).loopFormat).toBe(MODEL_FORMAT_VERSION);
    await editModel({ file: 'Stamped', operations: [{ op: 'update', name: 'p', value: 0.02 }] }, folder);
    expect(JSON.parse(await readFile(path.join(folder, 'Stamped.json'), 'utf8')).loopFormat).toBe(MODEL_FORMAT_VERSION);
  });
});

// The server reports VERSION, the update check compares it, and pack.mjs
// publishes package.json's version — they must agree.
describe('one version', () => {
  test('VERSION, package.json and the extension manifest agree', async () => {
    const { VERSION } = await import('../../mcp/src/tools.js');
    const pkg = JSON.parse(await readFile(path.join(__dirname, '../../mcp/package.json'), 'utf8'));
    const manifest = JSON.parse(await readFile(path.join(__dirname, '../../mcp/bundle/manifest.json'), 'utf8'));
    expect(VERSION).toBe(pkg.version);
    expect(manifest.version).toBe(pkg.version);
  });
});
