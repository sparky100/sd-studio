import { describe, test, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import GuidedAddFlow from '../../src/ui/visual-designer/GuidedAddFlow.jsx';

const SHOW_ALL_KINDS_KEY = 'sd.pref.showAllKinds';

// "Show all four types" persists sd.pref.showAllKinds (UX-17) — clear it
// before every test so earlier tests writing it don't leak into later ones
// (real localStorage, not reset automatically between tests in one file).
beforeEach(() => localStorage.removeItem(SHOW_ALL_KINDS_KEY));
afterEach(cleanup);

function setup() {
  const onAdd = vi.fn();
  const onClose = vi.fn();
  render(<GuidedAddFlow onAdd={onAdd} onClose={onClose} />);
  return { onAdd, onClose };
}

describe('GuidedAddFlow', () => {
  test('opens on the first question', () => {
    setup();
    expect(screen.getByText('What kind of variable are you adding?')).toBeTruthy();
  });

  test('a build-up answer adds a Stock', () => {
    const { onAdd, onClose } = setup();
    fireEvent.click(screen.getByText('It builds up or drains over time'));
    expect(onAdd).toHaveBeenCalledWith('stock');
    expect(onClose).toHaveBeenCalled();
  });

  test('a fixed value adds a Constant', () => {
    const { onAdd } = setup();
    fireEvent.click(screen.getByText("It's a fixed value I set once"));
    expect(onAdd).toHaveBeenCalledWith('constant');
  });

  test('"changes with the model" asks a second question before choosing Flow vs Auxiliary', () => {
    const { onAdd, onClose } = setup();
    fireEvent.click(screen.getByText('It changes with the model'));
    expect(screen.getByText('What does it do?')).toBeTruthy();
    expect(onAdd).not.toHaveBeenCalled();

    fireEvent.click(screen.getByText('It moves a Stock up or down'));
    expect(onAdd).toHaveBeenCalledWith('flow');
    expect(onClose).toHaveBeenCalled();
  });

  test('the Auxiliary branch of the second question adds an auxiliary', () => {
    const { onAdd } = setup();
    fireEvent.click(screen.getByText('It changes with the model'));
    fireEvent.click(screen.getByText('It gets worked out from other variables'));
    expect(onAdd).toHaveBeenCalledWith('auxiliary');
  });

  test('"Show all four types" exposes the direct kind grid and each kind adds', () => {
    const { onAdd } = setup();
    fireEvent.click(screen.getByText('Show all four types'));
    expect(screen.getByText('All variable types')).toBeTruthy();
    for (const [label, kind] of [['Stock', 'stock'], ['Flow', 'flow'], ['Auxiliary', 'auxiliary'], ['Constant', 'constant']]) {
      onAdd.mockClear();
      fireEvent.click(screen.getByText(label));
      expect(onAdd).toHaveBeenCalledWith(kind);
    }
  });

  test('Back returns from the grid to the guided questions', () => {
    setup();
    fireEvent.click(screen.getByText('Show all four types'));
    fireEvent.click(screen.getByText('Back'));
    expect(screen.getByText('What kind of variable are you adding?')).toBeTruthy();
  });

  test('Escape cancels without adding', () => {
    const { onAdd, onClose } = setup();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalled();
    expect(onAdd).not.toHaveBeenCalled();
  });

  test('clicking the backdrop cancels without adding', () => {
    const { onAdd, onClose } = setup();
    fireEvent.click(document.querySelector('[role="presentation"]'));
    expect(onClose).toHaveBeenCalled();
    expect(onAdd).not.toHaveBeenCalled();
  });
});

// Regression (UX-17): the two-question quiz used to be mandatory on every
// single add, forever — nothing remembered "Show all four types" between
// opens, a real tax on anyone past their first model.
describe('GuidedAddFlow — "Show all four types" is remembered (UX-17)', () => {
  test('choosing it persists the preference to localStorage', () => {
    setup();
    fireEvent.click(screen.getByText('Show all four types'));
    expect(localStorage.getItem(SHOW_ALL_KINDS_KEY)).toBe('true');
  });

  test('a later open lands straight on the flat kind grid, skipping the quiz', () => {
    localStorage.setItem(SHOW_ALL_KINDS_KEY, 'true');
    setup();
    expect(screen.getByText('All variable types')).toBeTruthy();
    expect(screen.queryByText('What kind of variable are you adding?')).toBeNull();
  });

  test('with no stored preference, still opens on the guided quiz as before', () => {
    setup();
    expect(screen.getByText('What kind of variable are you adding?')).toBeTruthy();
  });
});
