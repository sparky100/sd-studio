import { afterEach, expect, test } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import ResizableDominanceCanvas from '../../src/ui/execute/ResizableDominanceCanvas.jsx';

afterEach(() => { cleanup(); localStorage.removeItem('sd.dominanceCanvasHeight'); });
const mount = () => render(<ResizableDominanceCanvas palette={{}}><span>Diagram</span></ResizableDominanceCanvas>);

test('keyboard resize is bounded and survives reopening the canvas', () => {
  const { unmount } = mount();
  const handle = screen.getByRole('separator', { name: 'Resize dominance canvas' });
  fireEvent.keyDown(handle, { key: 'ArrowDown' });
  expect(screen.getByTestId('dominance-diagram').style.height).toBe('480px');
  unmount(); mount();
  expect(screen.getByRole('separator').getAttribute('aria-valuenow')).toBe('480');
  fireEvent.keyDown(screen.getByRole('separator'), { key: 'End' });
  fireEvent.keyDown(screen.getByRole('separator'), { key: 'ArrowDown' });
  expect(screen.getByRole('separator').getAttribute('aria-valuenow')).toBe('1200');
  fireEvent.keyDown(screen.getByRole('separator'), { key: 'Home' });
  fireEvent.keyDown(screen.getByRole('separator'), { key: 'ArrowUp' });
  expect(screen.getByRole('separator').getAttribute('aria-valuenow')).toBe('240');
});

test('drag resize stops on cancellation', () => {
  mount();
  const handle = screen.getByRole('separator');
  const pointer = (type, y) => fireEvent(handle, new MouseEvent(type, { bubbles: true, clientY: y, button: 0 }));
  pointer('pointerdown', 400);
  pointer('pointermove', 560);
  expect(handle.getAttribute('aria-valuenow')).toBe('600');
  pointer('pointercancel', 560);
  pointer('pointermove', 700);
  expect(handle.getAttribute('aria-valuenow')).toBe('600');
});
