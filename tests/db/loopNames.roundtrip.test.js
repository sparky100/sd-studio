import { describe, test, expect, vi, beforeEach } from 'vitest';

// In-memory stand-in for the sd_models table: enough of the postgrest
// chain (insert/update/select/eq/single) for a save → reload round trip,
// cloning through JSON the way the real jsonb column does.
const rows = new Map();
let nextId = 1;
function chain(table) {
  let op = 'select', payload = null; const filters = [];
  const q = {
    insert(obj) { op = 'insert'; payload = obj; return q; },
    update(obj) { op = 'update'; payload = obj; return q; },
    select() { return q; },
    eq(col, val) { filters.push([col, val]); return q; },
    async single() {
      expect(table).toBe('sd_models');
      if (op === 'insert') {
        const row = JSON.parse(JSON.stringify({ id: `m${nextId++}`, row_version: 1, ...payload }));
        rows.set(row.id, row);
        return { data: JSON.parse(JSON.stringify(row)), error: null };
      }
      const row = [...rows.values()].find(r => filters.every(([c, v]) => r[c] === v));
      if (!row) return { data: null, error: { code: 'PGRST116' } };
      if (op === 'update') Object.assign(row, JSON.parse(JSON.stringify(payload)), { row_version: row.row_version + 1 });
      return { data: JSON.parse(JSON.stringify(row)), error: null };
    },
  };
  return q;
}
vi.mock('../../src/db/supabase.js', () => ({ supabase: { from: table => chain(table) } }));

import { createModelFromJson, updateModel, getModel } from '../../src/db/models.js';
import { restorePreservedFields } from '../../src/ui/ai-designer/preservedFields.js';

describe('model_json.loopNames round trip', () => {
  beforeEach(() => { rows.clear(); });

  test('loop names saved on a model come back unchanged on reload', async () => {
    const model = { stocks: [], flows: [], auxiliaries: [], constants: [], loopNames: { 'cl1|cl2': 'Word of mouth' } };
    const { data: created } = await createModelFromJson('u1', 'M', '', model);
    const { data: reloaded } = await getModel(created.id);
    expect(reloaded.model_json.loopNames).toEqual({ 'cl1|cl2': 'Word of mouth' });

    const renamed = { ...reloaded.model_json, loopNames: { 'cl1|cl2': 'Referrals', 'cl3': 'Saturation' } };
    await updateModel(created.id, { model_json: renamed }, reloaded.row_version);
    const { data: again } = await getModel(created.id);
    expect(again.model_json.loopNames).toEqual({ 'cl1|cl2': 'Referrals', 'cl3': 'Saturation' });
  });

  test('a Describe edit keeps the existing loop names', () => {
    const source = { stocks: [], loopNames: { 'a|b': 'Hiring' } };
    const candidate = { stocks: [{ id: 's1' }], loopNames: {} };
    expect(restorePreservedFields(candidate, source).loopNames).toEqual({ 'a|b': 'Hiring' });
  });
});
