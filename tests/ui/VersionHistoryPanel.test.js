import { describe, test, expect, vi } from 'vitest';

// VersionHistoryPanel.jsx imports src/db/models.js, which imports the real
// Supabase singleton client — mock it the same way tests/ui/db.test.js does
// so this file can import the component's pure helper export without live
// env vars (see tests/ui/ScenarioPanel.test.js for the same pattern).
vi.mock('../../src/db/supabase.js', () => ({
  supabase: { from: vi.fn(() => ({ select: vi.fn().mockReturnThis(), insert: vi.fn().mockReturnThis(), update: vi.fn().mockReturnThis(), delete: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), order: vi.fn().mockReturnThis(), limit: vi.fn().mockReturnThis(), single: vi.fn().mockResolvedValue({ data: null, error: null }) })) },
}));

import { relativeTime, checkpointJson } from '../../src/ui/shared/VersionHistoryPanel.jsx';

describe('relativeTime', () => {
  test('just now for a timestamp less than an hour old', () => {
    expect(relativeTime(new Date(Date.now() - 5 * 60000).toISOString())).toBe('just now');
  });

  test('hours ago for a timestamp within the last day', () => {
    expect(relativeTime(new Date(Date.now() - 3 * 3600000).toISOString())).toBe('3h ago');
  });

  test('falls back to a locale date string beyond 24h', () => {
    const dateStr = new Date(Date.now() - 48 * 3600000).toISOString();
    expect(relativeTime(dateStr)).toBe(new Date(dateStr).toLocaleDateString());
  });
});

describe('checkpointJson', () => {
  test('drops the id and keeps name and description with the content', () => {
    const m = { id: 'x', name: 'N', description: 'D', stocks: [1] };
    expect(checkpointJson(m)).toEqual({ stocks: [1], name: 'N', description: 'D' });
  });
});
