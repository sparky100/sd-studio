import { describe, test, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, within } from '@testing-library/react';

vi.mock('../../src/db/models.js', () => ({
  getAdminAppUsage: vi.fn(),
  getSignupCounts: vi.fn(),
  sendTestSignupEmail: vi.fn(),
}));

import { UsersTab, UsageTab, usageSummary, signupSeries, timeAgo } from '../../src/ui/shared/AdminUsageTabs.jsx';
import { getAdminAppUsage, getSignupCounts, sendTestSignupEmail } from '../../src/db/models.js';

afterEach(() => { cleanup(); vi.clearAllMocks(); });

const NOW = Date.parse('2026-10-18T12:00:00Z');
const daysAgo = n => new Date(NOW - n * 86_400_000).toISOString();
const user = (over) => ({
  id: over.email, email: over.email, role: 'user', plan: 'free', suspended: false,
  signupAt: daysAgo(40), lastActiveAt: daysAgo(40), loopModels: 0, loopRuns: 0, loopRuns30d: 0,
  loopLastActiveAt: null, flowModels: 0, lensProjects: 0, ...over,
});
const USERS = [
  user({ email: 'new@x.com', signupAt: daysAgo(1), lastActiveAt: daysAgo(1), loopModels: 2, loopRuns: 5, loopRuns30d: 5, loopLastActiveAt: daysAgo(1) }),
  user({ email: 'flow@x.com', signupAt: daysAgo(10), lastActiveAt: daysAgo(20), flowModels: 3, lensProjects: 1 }),
  user({ email: 'admin@x.com', role: 'admin', lastActiveAt: daysAgo(3), loopModels: 1, loopRuns: 20, loopRuns30d: 2, loopLastActiveAt: daysAgo(3) }),
];

function mockData(users = USERS, error = null) {
  getAdminAppUsage.mockResolvedValue({ data: users, error });
  getSignupCounts.mockResolvedValue({ data: [{ day: daysAgo(1).slice(0, 10), count: 1 }, { day: daysAgo(10).slice(0, 10), count: 1 }], error: null });
}

describe('summaries', () => {
  test('counts users, recent sign-ups, activity and Loop use', () => {
    expect(usageSummary(USERS, NOW)).toEqual({
      total: 3, new30: 2, active7: 2, active30: 3, loopUsers: 2, loopModels: 3, loopRuns30d: 7, flowModels: 3, lensProjects: 1,
    });
  });

  test('the sign-up series has one entry per day, zero-filled', () => {
    const s = signupSeries([{ day: '2026-10-17', count: 2 }], 30, NOW);
    expect(s).toHaveLength(30);
    expect(s.at(-1)).toEqual({ day: '2026-10-18', count: 0 });
    expect(s.at(-2)).toEqual({ day: '2026-10-17', count: 2 });
  });

  test('times read naturally', () => {
    expect(timeAgo(null)).toBe('—');
    expect(timeAgo(daysAgo(0.01), NOW)).toBe('just now');
    expect(timeAgo(daysAgo(1), NOW)).toBe('1 day ago');
    expect(timeAgo(daysAgo(5), NOW)).toBe('5 days ago');
  });
});

describe('Users tab', () => {
  test('lists users newest first, with Loop use and other apps, and filters by email', async () => {
    mockData();
    render(<UsersTab />);
    await screen.findByText('new@x.com');
    const rows = screen.getAllByRole('row').slice(1);
    expect(rows.map(r => within(r).getAllByRole('cell')[0].textContent)).toEqual(['new@x.com', 'flow@x.com', 'admin@x.comadmin']);
    expect(within(rows[1]).getByText('Flow 3')).toBeTruthy();
    expect(within(rows[1]).getByText('Lens 1')).toBeTruthy();
    expect(screen.getByText('3 users')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Filter users by email'), { target: { value: 'flow' } });
    expect(screen.getAllByRole('row')).toHaveLength(2);
    expect(screen.getByText('1 of 3 users')).toBeTruthy();
  });

  test('sorts by a column', async () => {
    mockData();
    render(<UsersTab />);
    await screen.findByText('new@x.com');
    fireEvent.click(screen.getByRole('button', { name: /Loop models/ }));
    const first = screen.getAllByRole('row')[1];
    expect(within(first).getAllByRole('cell')[0].textContent).toBe('new@x.com');
  });

  test('says where sign-ups are emailed, and sends a test', async () => {
    mockData();
    sendTestSignupEmail.mockResolvedValue({ ok: true, to: 'support@simmodlr.app' });
    render(<UsersTab />);
    expect(screen.getByText('support@simmodlr.app')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Send test email' }));
    expect(await screen.findByText(/Test email sent to support@simmodlr.app/)).toBeTruthy();
  });

  test('shows why a test failed', async () => {
    mockData();
    sendTestSignupEmail.mockResolvedValue({ ok: false, error: 'RESEND_API_KEY is not set' });
    render(<UsersTab />);
    fireEvent.click(screen.getByRole('button', { name: 'Send test email' }));
    expect(await screen.findByText(/Couldn’t send the test email: RESEND_API_KEY is not set/)).toBeTruthy();
  });

  test('shows a load error instead of an empty table', async () => {
    mockData([], { message: 'permission denied: admin only' });
    render(<UsersTab />);
    expect(await screen.findByRole('alert')).toHaveProperty('textContent', 'Couldn’t load users: permission denied: admin only');
  });
});

describe('Usage tab', () => {
  test('shows the totals, the sign-ups chart and Loop activity by user', async () => {
    // The chart counts back from today; pin today so the test doesn't age.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
    mockData();
    render(<UsageTab />);
    await screen.findByText('Loop users');
    expect(screen.getByText(/Sign-ups — last 30 days \(2\)/)).toBeTruthy();
    const table = screen.getByRole('table');
    const rows = within(table).getAllByRole('row').slice(1);
    expect(rows.map(r => within(r).getAllByRole('cell')[0].textContent)).toEqual(['new@x.com', 'admin@x.com']);
    vi.useRealTimers();
  });
});
