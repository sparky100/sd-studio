// loop_open_in_app: a file exported from Loop keeps its model id through
// edits and overwrites, and opens as an update to that model.
import { describe, test, expect } from 'vitest';
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { save, editModel, readModel, openInApp, redirectPage } from '../../mcp/src/tools.js';
import { parseImportLink } from '../../src/shared/importLink.js';
import { referenceModels } from '../../src/data/referenceModels.js';

const bass = referenceModels.find(m => m.id === 'ref-bass-diffusion');

describe('loop_open_in_app', () => {
  test('keeps the source model id through edits and overwrites, and links to it', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'loop-open-'));
    try {
      const file = path.join(dir, 'Bass.json');
      await writeFile(file, JSON.stringify({ ...bass, name: 'Bass', sourceModelId: 'abc-123' }));
      expect(await readModel(dir, 'Bass.json')).toMatch(/Exported from a model in Loop/);
      const c = bass.constants[0];
      await editModel({ file: 'Bass.json', operations: [{ op: 'update', name: c.name, value: 0.5 }] }, dir);
      expect(JSON.parse(await readFile(file, 'utf8')).sourceModelId).toBe('abc-123');
      await save({ name: 'Bass', model: { ...bass, name: 'Bass' }, overwrite: true, allowLoss: true }, dir);
      expect(JSON.parse(await readFile(file, 'utf8')).sourceModelId).toBe('abc-123');

      const opened = [];
      const msg = await openInApp({ file: 'Bass.json' }, dir, { tempDir: dir, appUrl: 'https://loop.test/', openFile: p => { opened.push(p); } });
      expect(msg).toMatch(/^Opened "Bass" in Loop[\s\S]*"Update"/);
      expect(opened).toEqual([path.join(dir, 'open-in-loop.html')]);
      const link = JSON.parse((await readFile(opened[0], 'utf8')).match(/const u=(".*?");/)[1]);
      const { model, targetId } = await parseImportLink(link);
      expect(targetId).toBe('abc-123');
      expect(model.name).toBe('Bass');
      expect(model.stocks).toEqual(bass.stocks);

      expect(await openInApp({ file: 'Bass.json', asNew: true }, dir, { tempDir: dir, openFile: () => {} })).toMatch(/Save to my models/);
      expect(await openInApp({ file: 'Bass.json' }, dir, { tempDir: dir, openFile: () => { throw new Error('no browser'); } })).toMatch(/Couldn't open the browser/);
      await expect(openInApp({}, dir)).rejects.toThrow(/Give the `file`/);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  test('the redirect page escapes the model name and the link', () => {
    const page = redirectPage('https://x.test/#import?z=a</script>', '<b>&"');
    expect(page).not.toMatch(/<\/script>"/);
    expect(page).toMatch(/Opening b in Loop/);
  });
});
