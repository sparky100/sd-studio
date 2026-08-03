import { describe, test, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import NodePalette from '../../src/ui/visual-designer/panels/NodePalette.jsx';

afterEach(cleanup);

const items = [
  { kind: 'stock', label: 'Amount', icon: '▭', color: '#111', hint: 'a' },
  { kind: 'flow', label: 'Flow', icon: '▶', color: '#222', hint: 'b' },
  { kind: 'auxiliary', label: 'Calculation', icon: '◯', color: '#333', hint: 'c' },
  { kind: 'constant', label: 'Constant', icon: '⊙', color: '#444', hint: 'd' },
  { kind: 'tableFunction', label: 'Table Function', icon: '📈', color: '#555', hint: 'e' },
  { kind: 'annotation', label: 'Annotation', icon: '📝', color: '#666', hint: 'f' },
];
const patterns = [{ kind: 'reinforcing', label: 'Reinforcing Loop', icon: '∞', color: '#777', hint: 'g' }];

function setup(overrides = {}) {
  const onAdd = vi.fn();
  const onAddPattern = vi.fn();
  const onOpenGuided = vi.fn();
  const onCloseGuided = vi.fn();
  render(
    <NodePalette
      items={items} patterns={patterns} left={0}
      onAdd={onAdd} onAddPattern={onAddPattern}
      guidedOpen={false} onOpenGuided={onOpenGuided} onCloseGuided={onCloseGuided}
      {...overrides}
    />,
  );
  return { onAdd, onAddPattern, onOpenGuided, onCloseGuided };
}

describe('NodePalette', () => {
  test('the four variable kinds are hidden behind a single "+ Add" button', () => {
    setup();
    expect(screen.getByTitle(/Add a variable \(guided\)/)).toBeTruthy();
    // None of the four individual variable-kind buttons remain.
    expect(screen.queryByTitle(/^Add Amount/)).toBeNull();
    expect(screen.queryByTitle(/^Add Flow/)).toBeNull();
    expect(screen.queryByTitle(/^Add Calculation/)).toBeNull();
    expect(screen.queryByTitle(/^Add Constant/)).toBeNull();
  });

  test('Table Function and Annotation stay as direct buttons', () => {
    const { onAdd } = setup();
    fireEvent.click(screen.getByTitle(/^Add Table Function/));
    fireEvent.click(screen.getByTitle(/^Add Annotation/));
    expect(onAdd.mock.calls.flat()).toEqual(['tableFunction', 'annotation']);
  });

  test('patterns still render as direct buttons', () => {
    const { onAddPattern } = setup();
    fireEvent.click(screen.getByTitle(/Add Reinforcing Loop/));
    expect(onAddPattern).toHaveBeenCalledWith('reinforcing');
  });

  test('clicking "+ Add" opens the guided flow', () => {
    const { onOpenGuided } = setup();
    fireEvent.click(screen.getByTitle(/Add a variable \(guided\)/));
    expect(onOpenGuided).toHaveBeenCalled();
  });

  test('the button becomes ✕ while open, and clicking it closes', () => {
    const { onCloseGuided } = setup({ guidedOpen: true });
    fireEvent.click(screen.getByTitle(/Close add-variable menu/));
    expect(onCloseGuided).toHaveBeenCalled();
  });
});
