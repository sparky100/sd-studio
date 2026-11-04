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


test('visible height controls stretch the panel, persist its height and reset it', () => {
  const { unmount } = mount();
  expect(screen.getByText('Drag to resize diagram')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Reset diagram height' }).disabled).toBe(true);
  fireEvent.click(screen.getByRole('button', { name: 'Make diagram taller' }));
  expect(screen.getByTestId('dominance-diagram').style.height).toBe('560px');
  unmount(); mount();
  expect(screen.getByTestId('dominance-diagram').style.height).toBe('560px');
  fireEvent.click(screen.getByRole('button', { name: 'Make diagram shorter' }));
  expect(screen.getByTestId('dominance-diagram').style.height).toBe('440px');
  fireEvent.click(screen.getByRole('button', { name: 'Make diagram taller' }));
  fireEvent.click(screen.getByRole('button', { name: 'Reset diagram height' }));
  expect(screen.getByTestId('dominance-diagram').style.height).toBe('440px');
});

test('height controls respect the same bounds as dragging and keyboard resizing', () => {
  mount();
  const taller = screen.getByRole('button', { name: 'Make diagram taller' });
  const shorter = screen.getByRole('button', { name: 'Make diagram shorter' });
  for (let i = 0; i < 20; i++) fireEvent.click(taller);
  expect(taller.disabled).toBe(true);
  expect(screen.getByRole('separator').getAttribute('aria-valuenow')).toBe('1200');
  for (let i = 0; i < 20; i++) fireEvent.click(shorter);
  expect(shorter.disabled).toBe(true);
  expect(screen.getByRole('separator').getAttribute('aria-valuenow')).toBe('240');
});

test('the diagram is clipped to its slot so it cannot cover the drag handle', () => {
  mount();
  const slot = screen.getByText('Diagram').parentElement;
  expect(slot.style.overflow).toBe('hidden');
  expect(['0', '0px']).toContain(slot.style.minHeight);
});
