// The published simulator's public address and embed snippet
// (src/db/publishedSimulators.js).
import { describe, test, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { validateModel } from '../../src/engine/validator.js';
import { referenceModels } from '../../src/data/referenceModels.js';
import { simulatorUrl, simulatorEmbedSnippet } from '../../src/db/publishedSimulators.js';

describe('simulatorUrl', () => {
  test('is the /s/{id} path on the given origin', () => {
    expect(simulatorUrl('m1', 'https://loop.example.com')).toBe('https://loop.example.com/s/m1');
  });

  test('uses the current origin when none is given', () => {
    expect(simulatorUrl('m1')).toMatch(/\/s\/m1$/);
  });
});

describe('simulatorEmbedSnippet', () => {
  test('is an iframe pointing at the simulator', () => {
    const snippet = simulatorEmbedSnippet('m1', 'https://loop.example.com');
    expect(snippet).toContain('src="https://loop.example.com/s/m1"');
    expect(snippet.startsWith('<iframe')).toBe(true);
    expect(snippet.endsWith('</iframe>')).toBe(true);
  });

  // An iframe, not a script tag: the simulator is a full page with its
  // own styles, and a script embed would have to inject them into the
  // host's DOM — which is how a third-party widget ends up breaking the
  // site it is embedded in. The iframe also means the host page cannot
  // see anything inside it.
  test('is an iframe rather than a script embed', () => {
    expect(simulatorEmbedSnippet('m1', 'https://x.test')).not.toContain('<script');
  });

  test('takes a size, and lazy-loads', () => {
    const snippet = simulatorEmbedSnippet('m1', 'https://x.test', { width: '640px', height: 480 });
    expect(snippet).toContain('width="640px"');
    expect(snippet).toContain('height="480"');
    expect(snippet).toContain('loading="lazy"');
  });
});

// ── The owner's settings: read and write the same columns ────────────────
// The save used to read back every column BUT exposed_scenarios, so the
// panel rebuilt its draft after publishing with no cases, and the next
// Save wrote the empty list back — silently unpublishing every case.
describe('saveSimulatorSettings', () => {
  test('reads back the published cases with the rest of the settings', async () => {
    vi.resetModules();
    const select = vi.fn(() => ({ single: async () => ({ data: { model_id: 'm1', exposed_scenarios: ['sc1'] }, error: null }) }));
    const upsert = vi.fn(() => ({ select }));
    vi.doMock('../../src/db/supabase.js', () => ({ supabase: { from: () => ({ upsert }) } }));
    const { saveSimulatorSettings } = await import('../../src/db/publishedSimulators.js');

    const { data } = await saveSimulatorSettings('m1', { exposedScenarios: ['sc1'] });

    expect(upsert.mock.calls[0][0].exposed_scenarios).toEqual(['sc1']);
    expect(select.mock.calls[0][0]).toContain('exposed_scenarios');
    expect(data.exposed_scenarios).toEqual(['sc1']);
    vi.doUnmock('../../src/db/supabase.js');
  });
});

// ── The public payload (migration 013) ────────────────────────────────────
// The SQL cannot run here (the suite has no Postgres), so this pins the
// list of model_json keys the public function copies: everything the
// engine and the validator read is on it, and the owner's private working
// material is not.
describe('get_published_simulator payload (013)', () => {
  const sql = readFileSync(resolve(__dirname, '../../supabase/migrations/013_published_payload.sql'), 'utf8');
  const list = sql.match(/where kv\.key in \(([^)]*)\)/);
  const keys = new Set([...(list ? list[1] : '').matchAll(/'([^']+)'/g)].map(m => m[1]));

  test('copies what the simulator needs to run', () => {
    for (const k of ['stocks', 'flows', 'auxiliaries', 'constants', 'tableFunctions', 'subscriptRanges', 'experimentDefaults', 'goals', 'subModels']) {
      expect(keys.has(k), k).toBe(true);
    }
  });

  test('leaves the owner’s notes, evidence, tests and layout private', () => {
    for (const k of ['notes', 'evidence', 'assumptions', 'backingLinks', 'tests', 'loopNames', 'graph', 'annotations', 'referenceModes', 'causalLinks']) {
      expect(keys.has(k), k).toBe(false);
    }
  });

  test('a model stripped to those keys still validates and runs', () => {
    for (const full of referenceModels) {
      const stripped = Object.fromEntries(Object.entries(full).filter(([k]) => keys.has(k)));
      expect(validateModel(stripped).errors, full.name).toEqual([]);
    }
  });

  test('tells the page whether the model is public', () => {
    expect(sql).toMatch(/'is_public'/);
  });
});
