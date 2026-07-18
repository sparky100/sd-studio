import { describe, test, expect, vi, beforeEach } from 'vitest';

// Mock the Supabase client
vi.mock('../../src/db/supabase.js', () => ({
  supabase: {
    from: vi.fn(() => ({
      select: vi.fn().mockReturnThis(),
      insert: vi.fn().mockReturnThis(),
      update: vi.fn().mockReturnThis(),
      delete: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      order: vi.fn().mockReturnThis(),
      limit: vi.fn().mockReturnThis(),
      single: vi.fn().mockResolvedValue({ data: null, error: null }),
    })),
  },
}));

import { getModels, createModel, getRuns, getModelVersions, createModelVersion, duplicateModel, getSharedModels, getCollaborators, inviteCollaborator } from '../../src/db/models.js';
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
