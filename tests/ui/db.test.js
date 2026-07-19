import { describe, test, expect, vi, beforeEach } from 'vitest';

// Mock the Supabase client
vi.mock('../../src/db/supabase.js', () => ({
  supabase: {
    from: vi.fn(() => ({
      select: vi.fn().mockReturnThis(),
      insert: vi.fn().mockReturnThis(),
      update: vi.fn().mockReturnThis(),
      delete: vi.fn().mockReturnThis(),
      upsert: vi.fn().mockResolvedValue({ error: null }),
      eq: vi.fn().mockReturnThis(),
      order: vi.fn().mockReturnThis(),
      limit: vi.fn().mockReturnThis(),
      single: vi.fn().mockResolvedValue({ data: null, error: null }),
    })),
    rpc: vi.fn().mockResolvedValue({ error: null }),
  },
}));

import { getModels, createModel, getRuns, getModelVersions, createModelVersion, duplicateModel, getSharedModels, getCollaborators, inviteCollaborator, getPlatformConfig, setPlatformConfig, logAdminAction } from '../../src/db/models.js';
import { supabase } from '../../src/db/supabase.js';

describe('DB layer', () => {
  beforeEach(() => vi.clearAllMocks());

  test('getModels calls from sd_models with correct filter and order', async () => {
    const mockChain = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      order: vi.fn().mockResolvedValue({ data: [], error: null }),
    };
    supabase.from.mockReturnValue(mockChain);
    await getModels('user-123');
    expect(supabase.from).toHaveBeenCalledWith('sd_models');
    expect(mockChain.eq).toHaveBeenCalledWith('user_id', 'user-123');
    expect(mockChain.order).toHaveBeenCalledWith('updated_at', { ascending: false });
  });

  test('createModel inserts with correct empty model_json structure', async () => {
    const mockChain = {
      insert: vi.fn().mockReturnThis(),
      select: vi.fn().mockReturnThis(),
      single: vi.fn().mockResolvedValue({ data: { id: 'new-id' }, error: null }),
    };
    supabase.from.mockReturnValue(mockChain);
    await createModel('u1', 'Test', '');
    expect(supabase.from).toHaveBeenCalledWith('sd_models');
    const insertArg = mockChain.insert.mock.calls[0][0];
    expect(insertArg.model_json).toHaveProperty('stocks');
    expect(insertArg.model_json).toHaveProperty('flows');
    expect(insertArg.model_json).toHaveProperty('experimentDefaults');
    expect(insertArg.model_json.experimentDefaults).toHaveProperty('stopTime');
    expect(insertArg.model_json.experimentDefaults).toHaveProperty('integrationMethod');
  });

  test('getRuns does NOT select results or model_snapshot', async () => {
    const mockChain = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      order: vi.fn().mockReturnThis(),
      limit: vi.fn().mockResolvedValue({ data: [], error: null }),
    };
    supabase.from.mockReturnValue(mockChain);
    await getRuns('model-id');
    const selectArg = mockChain.select.mock.calls[0][0];
    expect(selectArg).not.toMatch(/\bresults\b/);
    expect(selectArg).not.toMatch(/model_snapshot/);
  });

  test('getModelVersions queries sd_model_versions filtered by model_id, newest first', async () => {
    const mockChain = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      order: vi.fn().mockResolvedValue({ data: [], error: null }),
    };
    supabase.from.mockReturnValue(mockChain);
    await getModelVersions('model-id');
    expect(supabase.from).toHaveBeenCalledWith('sd_model_versions');
    expect(mockChain.eq).toHaveBeenCalledWith('model_id', 'model-id');
    expect(mockChain.order).toHaveBeenCalledWith('created_at', { ascending: false });
  });

  test('duplicateModel reads the source model then inserts a copy named "X (copy)"', async () => {
    const mockChain = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      insert: vi.fn().mockReturnThis(),
      single: vi.fn()
        .mockResolvedValueOnce({ data: { id: 'orig', name: 'Original', description: 'desc', model_json: { stocks: [] }, tags: ['a'] }, error: null })
        .mockResolvedValueOnce({ data: { id: 'new-id' }, error: null }),
    };
    supabase.from.mockReturnValue(mockChain);
    const { data } = await duplicateModel('orig', 'user-1');
    expect(data).toEqual({ id: 'new-id' });
    const insertArg = mockChain.insert.mock.calls[0][0];
    expect(insertArg).toEqual({ user_id: 'user-1', name: 'Original (copy)', description: 'desc', model_json: { stocks: [] }, tags: ['a'] });
  });

  test('getSharedModels excludes models owned by the requesting user (relies on RLS for the rest)', async () => {
    const mockChain = {
      select: vi.fn().mockReturnThis(),
      neq: vi.fn().mockReturnThis(),
      order: vi.fn().mockResolvedValue({ data: [], error: null }),
    };
    supabase.from.mockReturnValue(mockChain);
    await getSharedModels('user-123');
    expect(supabase.from).toHaveBeenCalledWith('sd_models');
    expect(mockChain.neq).toHaveBeenCalledWith('user_id', 'user-123');
  });

  test('getCollaborators queries sd_model_collaborators filtered by model_id', async () => {
    const mockChain = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      order: vi.fn().mockResolvedValue({ data: [], error: null }),
    };
    supabase.from.mockReturnValue(mockChain);
    await getCollaborators('model-id');
    expect(supabase.from).toHaveBeenCalledWith('sd_model_collaborators');
    expect(mockChain.eq).toHaveBeenCalledWith('model_id', 'model-id');
  });

  test('inviteCollaborator defaults role to viewer', async () => {
    const mockChain = {
      insert: vi.fn().mockReturnThis(),
      select: vi.fn().mockReturnThis(),
      single: vi.fn().mockResolvedValue({ data: { id: 'c1' }, error: null }),
    };
    supabase.from.mockReturnValue(mockChain);
    await inviteCollaborator('model-id', 'owner-id', 'colleague@example.com');
    const insertArg = mockChain.insert.mock.calls[0][0];
    expect(insertArg).toEqual({ model_id: 'model-id', invited_by: 'owner-id', invited_email: 'colleague@example.com', role: 'viewer' });
  });

  test('createModelVersion inserts model_json verbatim with the given label', async () => {
    const mockChain = {
      insert: vi.fn().mockReturnThis(),
      select: vi.fn().mockReturnThis(),
      single: vi.fn().mockResolvedValue({ data: { id: 'v1' }, error: null }),
    };
    supabase.from.mockReturnValue(mockChain);
    const snapshot = { stocks: [{ id: 's1' }] };
    await createModelVersion('model-id', 'user-id', 'Before restructure', snapshot);
    expect(supabase.from).toHaveBeenCalledWith('sd_model_versions');
    const insertArg = mockChain.insert.mock.calls[0][0];
    expect(insertArg).toEqual({ model_id: 'model-id', user_id: 'user-id', label: 'Before restructure', model_json: snapshot });
  });
});

describe('platform_config (admin AI settings)', () => {
  beforeEach(() => vi.clearAllMocks());

  test('getPlatformConfig reads the value column for the given key', async () => {
    const mockChain = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      single: vi.fn().mockResolvedValue({ data: { value: { provider: 'anthropic', model: 'claude-sonnet-4-6' } }, error: null }),
    };
    supabase.from.mockReturnValue(mockChain);
    const cfg = await getPlatformConfig('llm');
    expect(supabase.from).toHaveBeenCalledWith('platform_config');
    expect(mockChain.eq).toHaveBeenCalledWith('key', 'llm');
    expect(cfg).toEqual({ provider: 'anthropic', model: 'claude-sonnet-4-6' });
  });

  test('getPlatformConfig returns null (not an error) when the key does not exist', async () => {
    const mockChain = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      single: vi.fn().mockResolvedValue({ data: null, error: { code: 'PGRST116', message: 'not found' } }),
    };
    supabase.from.mockReturnValue(mockChain);
    expect(await getPlatformConfig('missing_key')).toBeNull();
  });

  test('getPlatformConfig rethrows a real error', async () => {
    const mockChain = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      single: vi.fn().mockResolvedValue({ data: null, error: { code: '42501', message: 'permission denied' } }),
    };
    supabase.from.mockReturnValue(mockChain);
    await expect(getPlatformConfig('llm')).rejects.toEqual({ code: '42501', message: 'permission denied' });
  });

  test('setPlatformConfig upserts by key with updated_by/updated_at stamped', async () => {
    const mockChain = { upsert: vi.fn().mockResolvedValue({ error: null }) };
    supabase.from.mockReturnValue(mockChain);
    const value = { provider: 'anthropic', model: 'claude-sonnet-4-6', temperature: 0.3 };
    await setPlatformConfig('llm', value, 'admin-user-id');
    expect(supabase.from).toHaveBeenCalledWith('platform_config');
    const [upsertArg, opts] = mockChain.upsert.mock.calls[0];
    expect(upsertArg.key).toBe('llm');
    expect(upsertArg.value).toEqual(value);
    expect(upsertArg.updated_by).toBe('admin-user-id');
    expect(opts).toEqual({ onConflict: 'key' });
  });

  test('logAdminAction calls the log_admin_action RPC with the given fields', async () => {
    await logAdminAction('update_config', null, 'llm');
    expect(supabase.rpc).toHaveBeenCalledWith('log_admin_action', {
      p_action: 'update_config', p_target_id: null, p_target_key: 'llm', p_old_value: null, p_new_value: null,
    });
  });
});
