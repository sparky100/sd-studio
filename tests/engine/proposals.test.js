import { describe, test, expect, vi } from 'vitest';
import {
  isProposal, proposalChanges, isStaleProposal, adoptProposal, proposalSummary,
} from '../../src/engine/proposals.js';

const model = () => ({
  stocks: [{ id: 's1', name: 'Cash', initialEquation: '100' }],
  flows: [], auxiliaries: [],
  constants: [
    { id: 'c1', name: 'Collateral', value: 0.15 },
    { id: 'c2', name: 'Rate', value: 2 },
  ],
});

describe('isProposal', () => {
  test('is true only for a scenario with a proposal status', () => {
    expect(isProposal({ proposal_status: 'open' })).toBe(true);
    expect(isProposal({ proposal_status: null })).toBe(false);
    expect(isProposal({})).toBe(false);
    expect(isProposal(null)).toBe(false);
  });
});

describe('proposalChanges', () => {
  test('pairs each override with the current value, in model order', () => {
    const rows = proposalChanges(model(), { s1: 150, c1: 0.2 });
    expect(rows.map(r => [r.name, r.from, r.to, r.changed])).toEqual([
      ['Collateral', 0.15, 0.2, true],
      ['Cash', 100, 150, true],
    ]);
  });

  test('an override equal to the current value is not a change', () => {
    expect(proposalChanges(model(), { c2: 2 })[0].changed).toBe(false);
  });

  test('an override for a deleted variable is kept and marked missing, last', () => {
    const rows = proposalChanges(model(), { gone: 5, c1: 0.2 });
    expect(rows.map(r => r.key)).toEqual(['c1', 'gone']);
    expect(rows[1]).toMatchObject({ missing: true, from: null, to: 5 });
  });

  test('reads values per element for a subscripted constant', () => {
    const m = {
      ...model(),
      subscriptRanges: [{ id: 'r', name: 'Region', elements: ['N', 'S'] }],
      constants: [{ id: 'k', name: 'Demand', subscripts: ['r'], value: { N: 10, S: 20 } }],
    };
    const rows = proposalChanges(m, { 'k::S': 25 });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ name: 'Demand[S]', from: 20, to: 25 });
  });

  test('copes with no overrides', () => {
    expect(proposalChanges(model(), null)).toEqual([]);
  });
});

describe('isStaleProposal', () => {
  test('is true when the model has been saved since', () => {
    expect(isStaleProposal({ base_row_version: 3 }, 5)).toBe(true);
    expect(isStaleProposal({ base_row_version: 5 }, 5)).toBe(false);
  });
  test('is false when either version is unknown', () => {
    expect(isStaleProposal({ base_row_version: null }, 5)).toBe(false);
    expect(isStaleProposal({ base_row_version: 3 }, null)).toBe(false);
  });
});

describe('adoptProposal', () => {
  test('writes the proposed values into the model and leaves the input alone', () => {
    const m = model();
    const { model: adopted, adoptable, skipped } = adoptProposal(m, { c1: 0.2, s1: 150 });
    expect(adopted.constants.find(c => c.id === 'c1').value).toBe(0.2);
    expect(adopted.stocks[0].initialEquation).toBe('150');
    expect(m.constants[0].value).toBe(0.15);
    expect(adoptable.map(c => c.name).sort()).toEqual(['Cash', 'Collateral']);
    expect(skipped).toEqual([]);
  });

  test('reports a value for a deleted variable as skipped rather than failing', () => {
    const { skipped, adoptable } = adoptProposal(model(), { gone: 1, c2: 3 });
    expect(skipped).toEqual(['gone']);
    expect(adoptable.map(c => c.name)).toEqual(['Rate']);
  });
});

describe('proposalSummary', () => {
  test('counts real changes only', () => {
    expect(proposalSummary(model(), { c1: 0.2, c2: 2, gone: 1 })).toBe('1 change');
    expect(proposalSummary(model(), { c1: 0.2, c2: 3 })).toBe('2 changes');
    expect(proposalSummary(model(), { c2: 2 })).toBe('no changes');
  });
});

describe('the database calls', () => {
  async function load(extra = {}) {
    vi.resetModules();
    const calls = { insert: vi.fn(), update: vi.fn(), rpc: vi.fn(async () => ({ data: { id: 'p' }, error: null })) };
    const chain = fn => (...a) => { fn(...a); return { select: () => ({ single: async () => ({ data: { id: 'p' }, error: null }) }), eq: () => ({ select: () => ({ single: async () => ({ data: { id: 'p' }, error: null }) }) }) }; };
    vi.doMock('../../src/db/supabase.js', () => ({
      supabase: { from: () => ({ insert: chain(calls.insert), update: chain(calls.update) }), rpc: calls.rpc, ...extra },
    }));
    return { calls, api: await import('../../src/db/proposals.js') };
  }

  test('opens a proposal as an open scenario with the reason as its description', async () => {
    const { calls, api } = await load();
    await api.createProposal('m1', 'u1', { name: ' Higher collateral ', overrides: { c1: 0.2 }, reason: ' ICE asks 20% ', baseRowVersion: 4 });
    expect(calls.insert.mock.calls[0][0]).toEqual({
      model_id: 'm1', user_id: 'u1', name: 'Higher collateral', overrides: { c1: 0.2 }, description: 'ICE asks 20%',
      proposed_by: 'u1', proposal_status: 'open', base_row_version: 4,
    });
  });

  test('refuses a proposal with no name, no reason or no values before calling the database', async () => {
    const { calls, api } = await load();
    expect((await api.createProposal('m1', 'u1', { name: '', overrides: { c1: 1 }, reason: 'x' })).error).toBeTruthy();
    expect((await api.createProposal('m1', 'u1', { name: 'n', overrides: { c1: 1 }, reason: '  ' })).error).toBeTruthy();
    expect((await api.createProposal('m1', 'u1', { name: 'n', overrides: {}, reason: 'x' })).error).toBeTruthy();
    expect(calls.insert).not.toHaveBeenCalled();
  });

  test('withdraws by setting the status', async () => {
    const { calls, api } = await load();
    await api.withdrawProposal('p1');
    expect(calls.update.mock.calls[0][0]).toEqual({ proposal_status: 'withdrawn' });
  });

  test('the owner decides through the database function, never by a plain update', async () => {
    const { calls, api } = await load();
    await api.decideProposal('p1', 'declined', ' not now ');
    expect(calls.rpc).toHaveBeenCalledWith('decide_proposal', { p_id: 'p1', p_status: 'declined', p_note: 'not now' });
    expect(calls.update).not.toHaveBeenCalled();
    await api.decideProposal('p1', 'adopted');
    expect(calls.rpc.mock.calls[1][1].p_note).toBeNull();
  });

  test('refuses any other decision', async () => {
    const { calls, api } = await load();
    expect((await api.decideProposal('p1', 'withdrawn')).error).toBeTruthy();
    expect(calls.rpc).not.toHaveBeenCalled();
  });
});
