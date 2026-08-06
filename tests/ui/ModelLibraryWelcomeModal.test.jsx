import { describe, test, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, waitFor } from '@testing-library/react';

vi.mock('../../src/db/supabase.js', () => ({
  supabase: {
    from: vi.fn(() => ({
      select: vi.fn().mockReturnThis(), insert: vi.fn().mockReturnThis(), update: vi.fn().mockReturnThis(),
      delete: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), neq: vi.fn().mockReturnThis(),
      order: vi.fn().mockReturnThis(), limit: vi.fn().mockReturnThis(),
      single: vi.fn().mockResolvedValue({ data: null, error: null }),
    })),
  },
}));

afterEach(cleanup);

// ModelLibrary.jsx statically imports WelcomeModal.jsx, whose "seen" state
// is a module-level variable (not localStorage) that resets only on a real
// module re-evaluation — see WelcomeModal.jsx. vi.resetModules() + a fresh
// dynamic import of ModelLibrary itself gives each test its own "page load",
// same technique WelcomeModal.test.jsx uses directly.
let ModelLibrary;
beforeEach(async () => {
  vi.resetModules();
  ({ default: ModelLibrary } = await import('../../src/ui/library/ModelLibrary.jsx'));
});

function renderLibrary() {
  render(<ModelLibrary userId="u1" userEmail="a@b.c" isAdmin={false} onOpenModel={vi.fn()} onSignOut={vi.fn()} />);
}

// Regression: the WelcomeModal render call was accidentally nested INSIDE
// the showCreate ("+ New Model" dialog) block instead of being its own
// sibling, so it only ever appeared once showCreate was already true —
// i.e. only after clicking "+ New Model", stacked on top of that dialog —
// never on an ordinary page load/refresh, which is when it's actually
// supposed to show. Caught via a live user report, reproduced here.
describe('WelcomeModal appears on an ordinary ModelLibrary mount', () => {
  test('shows immediately on mount, with no interaction and the New Model dialog closed', async () => {
    renderLibrary();
    await waitFor(() => expect(screen.getByText('Model Library')).toBeTruthy()); // main content loaded
    expect(screen.getByText('Welcome to Loop')).toBeTruthy();
    // The New Model dialog must NOT also be open — confirms these two are
    // independent, not accidentally coupled the way the bug coupled them.
    expect(screen.queryByPlaceholderText('e.g. SIR Epidemic Model')).toBeNull();
  });

  test('does not gate on, or force open, the New Model dialog', async () => {
    renderLibrary();
    await waitFor(() => expect(screen.getByText('Welcome to Loop')).toBeTruthy());
    // "+ New Model" is still present and clickable independent of the welcome modal's presence.
    expect(screen.getByText('+ New Model')).toBeTruthy();
  });
});
