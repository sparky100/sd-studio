// get_admin_app_usage() rows → the Users/Usage tabs' shape
// (src/db/models.js mapAdminUsageRow). Migration:
// supabase/migrations/010_admin_app_usage.sql.
import { describe, test, expect } from 'vitest';
import { mapAdminUsageRow } from '../../src/db/models.js';

describe('mapAdminUsageRow', () => {
  test('maps every column, turning bigint strings into numbers', () => {
    const row = {
      id: 'u1', email: 'a@b.c', role: 'admin', plan: 'pro', suspended: false,
      signup_at: '2026-10-01T10:00:00Z', last_active_at: '2026-10-17T10:00:00Z',
      loop_models: '3', loop_runs: '12', loop_runs_30d: '4', loop_last_active: '2026-10-16T09:00:00Z',
      flow_models: '2', lens_projects: '1',
    };
    expect(mapAdminUsageRow(row)).toEqual({
      id: 'u1', email: 'a@b.c', role: 'admin', plan: 'pro', suspended: false,
      signupAt: '2026-10-01T10:00:00Z', lastActiveAt: '2026-10-17T10:00:00Z',
      loopModels: 3, loopRuns: 12, loopRuns30d: 4, loopLastActiveAt: '2026-10-16T09:00:00Z',
      flowModels: 2, lensProjects: 1,
    });
  });

  test('fills in defaults for missing values', () => {
    expect(mapAdminUsageRow({ id: 'u2' })).toMatchObject({
      email: '', role: 'user', plan: 'free', suspended: false, signupAt: null, lastActiveAt: null,
      loopModels: 0, loopRuns: 0, loopRuns30d: 0, loopLastActiveAt: null, flowModels: 0, lensProjects: 0,
    });
  });
});
