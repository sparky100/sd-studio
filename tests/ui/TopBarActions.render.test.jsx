import { describe, test, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';

vi.mock('../../src/ui/shared/FeedbackModal.jsx', () => ({ default: ({ isOpen }) => (isOpen ? <div>feedback-open</div> : null) }));
vi.mock('../../src/ui/shared/AboutModal.jsx', () => ({ default: ({ isOpen }) => (isOpen ? <div>about-open</div> : null) }));
vi.mock('../../src/ui/shared/AdminPanel.jsx', () => ({ default: () => <div>admin-open</div> }));
vi.mock('../../src/ui/shared/SettingsPanel.jsx', () => ({ default: ({ isOpen }) => (isOpen ? <div>settings-open</div> : null) }));
vi.mock('../../src/ui/shared/HelpAssistant.jsx', () => ({ HelpAssistant: ({ isOpen }) => (isOpen ? <div>help-open</div> : null) }));

import TopBarActions from '../../src/ui/shared/TopBarActions.jsx';

afterEach(cleanup);

function setMobile(isMobile) {
  window.matchMedia = query => ({
    matches: query.includes('max-width') ? isMobile : false,
    media: query, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {},
  });
}

const base = { userEmail: 'ada@example.com', userName: 'Ada Lovelace', userId: 'u1', onSignOut: vi.fn() };

describe('TopBarActions — shared header pattern', () => {
  test.each([[false, 'desktop'], [true, 'mobile']])('Help, Settings and More are visible buttons in that order (%s → %s)', (mobile) => {
    setMobile(mobile);
    render(<TopBarActions {...base} />);
    const labels = screen.getAllByRole('button').map(b => b.getAttribute('aria-label'));
    expect(labels).toEqual(['Help', 'Settings', 'More']);
  });

  test('the name shows on desktop and is dropped on mobile', () => {
    setMobile(false);
    render(<TopBarActions {...base} />);
    expect(screen.getByText('Ada Lovelace')).toBeTruthy();
    cleanup();
    setMobile(true);
    render(<TopBarActions {...base} />);
    expect(screen.queryByText('Ada Lovelace')).toBeNull();
  });

  test('Help opens straight from the header', () => {
    setMobile(true);
    render(<TopBarActions {...base} />);
    fireEvent.click(screen.getByRole('button', { name: 'Help' }));
    expect(screen.getByText('help-open')).toBeTruthy();
  });

  test('the avatar uses the shared profile colour and initials when set', () => {
    setMobile(false);
    render(<TopBarActions {...base} userAvatar={{ initials: 'AL', color: 'rgb(1, 2, 3)' }} />);
    const avatar = screen.getByTestId('header-avatar');
    expect(avatar.textContent).toBe('AL');
    expect(avatar.style.background).toBe('rgb(1, 2, 3)');
  });

  test('the More menu has Feedback, About and Sign Out, Admin panel only for admins, and no Help row', () => {
    setMobile(false);
    render(<TopBarActions {...base} />);
    fireEvent.click(screen.getByRole('button', { name: 'More' }));
    const items = screen.getAllByRole('menuitem').map(i => i.textContent);
    expect(items).toEqual(['Feedback', 'About Loop', 'Sign Out']);
    cleanup();
    render(<TopBarActions {...base} isAdmin />);
    fireEvent.click(screen.getByRole('button', { name: 'More' }));
    expect(screen.getAllByRole('menuitem').map(i => i.textContent)).toEqual(['Feedback', 'About Loop', 'Admin panel', 'Sign Out']);
  });
});
