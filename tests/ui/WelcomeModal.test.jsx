import { describe, test, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import WelcomeModal, { welcomeModalSeen, markWelcomeModalSeen } from '../../src/ui/library/WelcomeModal.jsx';

afterEach(cleanup);
beforeEach(() => localStorage.clear());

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
  test('unseen until explicitly marked', () => {
    expect(welcomeModalSeen()).toBe(false);
    markWelcomeModalSeen();
    expect(welcomeModalSeen()).toBe(true);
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
