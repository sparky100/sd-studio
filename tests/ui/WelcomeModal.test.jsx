import { describe, test, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';

afterEach(cleanup);

// welcomeModalSeen/markWelcomeModalSeen are now backed by a plain
// module-level variable (not localStorage) so the modal reappears on every
// browser reload rather than being suppressed forever after the first time
// — see WelcomeModal.jsx's doc comment. That means the usual
// localStorage.clear()-per-test isolation no longer applies: a module-level
// variable persists across every test in this file unless the module itself
// is re-evaluated. vi.resetModules() + a fresh dynamic import in beforeEach
// gives each test its own "page load", mirroring what a real browser reload
// does to the flag.
let WelcomeModal, welcomeModalSeen, markWelcomeModalSeen;
beforeEach(async () => {
  vi.resetModules();
  ({ default: WelcomeModal, welcomeModalSeen, markWelcomeModalSeen } = await import('../../src/ui/library/WelcomeModal.jsx'));
});

function renderModal(overrides = {}) {
  const props = {
    onClose: vi.fn(),
    onCreateModel: vi.fn(),
    onBrowseTemplates: vi.fn(),
    onDownloadPromptPack: vi.fn(),
    onOpenHelp: vi.fn(),
    ...overrides,
  };
  render(<WelcomeModal {...props} />);
  return props;
}

describe('welcomeModalSeen / markWelcomeModalSeen', () => {
  test('unseen at the start of a fresh page load', () => {
    expect(welcomeModalSeen()).toBe(false);
  });

  test('marked seen within the same page load', () => {
    markWelcomeModalSeen();
    expect(welcomeModalSeen()).toBe(true);
  });

  test('a later "page load" (module re-evaluation) forgets it was seen — the whole point of the change', async () => {
    markWelcomeModalSeen();
    expect(welcomeModalSeen()).toBe(true);
    vi.resetModules();
    const fresh = await import('../../src/ui/library/WelcomeModal.jsx');
    expect(fresh.welcomeModalSeen()).toBe(false);
  });
});

describe('WelcomeModal', () => {
  test('renders all four cards plus the skip footer', () => {
    renderModal();
    expect(screen.getByText('Create a Model')).toBeTruthy();
    expect(screen.getByText('Browse Templates')).toBeTruthy();
    expect(screen.getByText('Build with AI Tools')).toBeTruthy();
    expect(screen.getByText('Get Help')).toBeTruthy();
    expect(screen.getByRole('button', { name: /Skip for now/ })).toBeTruthy();
  });

  test('clicking a card fires its callback, marks seen, and closes the modal (so the action\'s own UI — e.g. the New Model dialog — isn\'t stacked underneath this one)', () => {
    const props = renderModal();
    fireEvent.click(screen.getByText('Create a Model'));
    expect(props.onCreateModel).toHaveBeenCalledTimes(1);
    expect(props.onClose).toHaveBeenCalledTimes(1);
    expect(welcomeModalSeen()).toBe(true);
  });

  test('the "Get Help" card fires onOpenHelp, not onCreateModel', () => {
    const props = renderModal();
    fireEvent.click(screen.getByText('Get Help'));
    expect(props.onOpenHelp).toHaveBeenCalledTimes(1);
    expect(props.onCreateModel).not.toHaveBeenCalled();
  });

  test('the Skip footer button closes and marks seen without firing any card callback', () => {
    const props = renderModal();
    fireEvent.click(screen.getByRole('button', { name: /Skip for now/ }));
    expect(props.onClose).toHaveBeenCalledTimes(1);
    expect(welcomeModalSeen()).toBe(true);
    expect(props.onCreateModel).not.toHaveBeenCalled();
    expect(props.onBrowseTemplates).not.toHaveBeenCalled();
    expect(props.onDownloadPromptPack).not.toHaveBeenCalled();
    expect(props.onOpenHelp).not.toHaveBeenCalled();
  });

  test('the close (✕) button also closes and marks seen', () => {
    const props = renderModal();
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(props.onClose).toHaveBeenCalledTimes(1);
    expect(welcomeModalSeen()).toBe(true);
  });

  test('Escape key closes and marks seen', () => {
    const props = renderModal();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(props.onClose).toHaveBeenCalledTimes(1);
    expect(welcomeModalSeen()).toBe(true);
  });

  test('clicking the backdrop (not the dialog card) closes the modal', () => {
    const props = renderModal();
    fireEvent.click(screen.getByRole('presentation'));
    expect(props.onClose).toHaveBeenCalledTimes(1);
  });

  test('clicking inside the dialog card does not close the modal', () => {
    const props = renderModal();
    fireEvent.click(screen.getByRole('dialog'));
    expect(props.onClose).not.toHaveBeenCalled();
  });
});
