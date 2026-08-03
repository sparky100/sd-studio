import { describe, test, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import GuidedAddFlow from '../../src/ui/visual-designer/GuidedAddFlow.jsx';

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

  test('a build-up answer adds an Amount (stock)', () => {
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

  test('"changes with the model" asks a second question before choosing Flow vs Calculation', () => {
    const { onAdd, onClose } = setup();
    fireEvent.click(screen.getByText('It changes with the model'));
    expect(screen.getByText('What does it do?')).toBeTruthy();
    expect(onAdd).not.toHaveBeenCalled();

    fireEvent.click(screen.getByText('It moves an Amount up or down'));
    expect(onAdd).toHaveBeenCalledWith('flow');
    expect(onClose).toHaveBeenCalled();
  });

  test('the Calculation branch of the second question adds an auxiliary', () => {
    const { onAdd } = setup();
    fireEvent.click(screen.getByText('It changes with the model'));
    fireEvent.click(screen.getByText('It gets worked out from other variables'));
    expect(onAdd).toHaveBeenCalledWith('auxiliary');
  });

  test('"Show all four types" exposes the direct kind grid and each kind adds', () => {
    const { onAdd } = setup();
    fireEvent.click(screen.getByText('Show all four types'));
    expect(screen.getByText('All variable types')).toBeTruthy();
    for (const [label, kind] of [['Amount', 'stock'], ['Flow', 'flow'], ['Calculation', 'auxiliary'], ['Constant', 'constant']]) {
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
