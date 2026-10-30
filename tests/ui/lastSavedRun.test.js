import { describe, test, expect, vi, beforeEach } from 'vitest';

const db = vi.hoisted(() => ({ rows: [], runs: {}, listError: null }));
vi.mock('../../src/db/models.js', () => ({
  getRuns: vi.fn(() => Promise.resolve({ data: db.rows, error: db.listError })),
  getRun: vi.fn(id => Promise.resolve(db.runs[id] ? { data: db.runs[id], error: null } : { data: null, error: { message: 'missing' } })),
}));
const { loadLastSavedRun, formatSavedRunTime } = await import('../../src/ui/execute/lastSavedRun.js');
const { getRun } = await import('../../src/db/models.js');
const { simulationSignature } = await import('../../src/engine/modelTests.js');

const snapshot = { stocks: [{ id: 's', name: 'S' }], flows: [], auxiliaries: [], constants: [], experimentDefaults: { stopTime: 1, dt: 1 } };
function savedRun(id, extra = {}) {
  return { id, run_label: `Run ${id}`, run_at: '2026-10-30T14:12:00Z', model_snapshot: snapshot, experiment_config: {}, results: { timeAxis: [0, 1], timeSeries: { s: [1, 2] } }, ...extra };
}

beforeEach(() => { db.rows = []; db.runs = {}; db.listError = null; getRun.mockClear(); });

describe('loadLastSavedRun', () => {
  test('returns the newest Run & Save run, skipping archived, slider and scenario runs', async () => {
    db.rows = [
      { id: 'a', archived: true, experiment_config: {} },
      { id: 'b', archived: false, experiment_config: { sourceType: 'slider' } },
      { id: 'c', archived: false, experiment_config: { sourceType: 'scenario' } },
      { id: 'd', archived: false, experiment_config: {} },
      { id: 'e', archived: false, experiment_config: {} },
    ];
    db.runs.d = savedRun('d');
    const saved = await loadLastSavedRun('m1');
    expect(getRun).toHaveBeenCalledWith('d');
    expect(saved.result.timeSeries.s).toEqual([1, 2]);
    expect(saved.context).toEqual({
      sliderRun: false, signature: simulationSignature(snapshot), model: snapshot,
      savedRun: { id: 'd', label: 'Run d', runAt: '2026-10-30T14:12:00Z' },
    });
  });

  test('returns null when there is no usable run', async () => {
    expect(await loadLastSavedRun('m1')).toBeNull();
    db.rows = [{ id: 'x', experiment_config: { sourceType: 'slider' } }];
    expect(await loadLastSavedRun('m1')).toBeNull();
    db.rows = [{ id: 'y', experiment_config: {} }];
    db.runs.y = savedRun('y', { results: null });
    expect(await loadLastSavedRun('m1')).toBeNull();
    expect(await loadLastSavedRun(null)).toBeNull();
  });

  test('returns null rather than throwing when the lookup fails', async () => {
    db.listError = { message: 'offline' };
    expect(await loadLastSavedRun('m1')).toBeNull();
    db.listError = null;
    db.rows = [{ id: 'z', experiment_config: {} }];
    expect(await loadLastSavedRun('m1')).toBeNull();
  });
});

test('formatSavedRunTime gives a short date and time, or nothing', () => {
  expect(formatSavedRunTime('2026-10-30T14:12:00Z')).toMatch(/30 Oct 2026/);
  expect(formatSavedRunTime(null)).toBe('');
  expect(formatSavedRunTime('nonsense')).toBe('');
});
