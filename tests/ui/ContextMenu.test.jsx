import { describe, test, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import ContextMenu from '../../src/ui/visual-designer/ContextMenu.jsx';

// jsdom has no real layout engine, so ContextMenu's viewport-clamp effect
// (getBoundingClientRect) always sees a 0x0 rect — harmless here, it just
// clamps position to (x, y) unchanged; jsdom stubs getBoundingClientRect
// itself, so nothing further needs mocking for that.

afterEach(cleanup);

function items() {
  return [
    { label: 'Add ghost', onClick: vi.fn() },
    'divider',
    { label: 'Pin', onClick: vi.fn() },
    { label: 'Delete', onClick: vi.fn(), danger: true },
  ];
}

// Regression (UX-29): ContextMenu used to be a plain div of buttons — no
// role="menu"/"menuitem", no focus management, no arrow-key navigation,
// Escape-only. It's the only path to Add ghost / Pin-Unpin / per-sub-model
// re-layout (VisualDesigner.jsx), so a screen-reader or keyboard-only user
// had no way to discover or drive it.
describe('ContextMenu — ARIA menu semantics and keyboard navigation (UX-29)', () => {
  test('exposes role="menu" with role="menuitem" entries (dividers excluded)', () => {
    render(<ContextMenu x={10} y={10} items={items()} onClose={() => {}} />);
    expect(screen.getByRole('menu')).toBeTruthy();
    expect(screen.getAllByRole('menuitem').map(el => el.textContent)).toEqual(['Add ghost', 'Pin', 'Delete']);
  });

  test('focuses the first item automatically on open', () => {
    render(<ContextMenu x={10} y={10} items={items()} onClose={() => {}} />);
    expect(document.activeElement).toBe(screen.getByRole('menuitem', { name: 'Add ghost' }));
  });

  test('ArrowDown/ArrowUp move focus between items, wrapping at both ends', () => {
    render(<ContextMenu x={10} y={10} items={items()} onClose={() => {}} />);
    const menu = screen.getByRole('menu');
    const [ghost, pin, del] = screen.getAllByRole('menuitem');

    fireEvent.keyDown(menu, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(pin);
    fireEvent.keyDown(menu, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(del);
    fireEvent.keyDown(menu, { key: 'ArrowDown' }); // wraps past the last item
    expect(document.activeElement).toBe(ghost);
    fireEvent.keyDown(menu, { key: 'ArrowUp' }); // wraps back past the first
    expect(document.activeElement).toBe(del);
  });

  test('Home/End jump to the first/last item', () => {
    render(<ContextMenu x={10} y={10} items={items()} onClose={() => {}} />);
    const menu = screen.getByRole('menu');
    const [ghost, , del] = screen.getAllByRole('menuitem');

    fireEvent.keyDown(menu, { key: 'End' });
    expect(document.activeElement).toBe(del);
    fireEvent.keyDown(menu, { key: 'Home' });
    expect(document.activeElement).toBe(ghost);
  });

  test('Escape closes the menu via onClose', () => {
    const onClose = vi.fn();
    render(<ContextMenu x={10} y={10} items={items()} onClose={onClose} />);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  test('picking an item fires its onClick and then onClose', () => {
    const onClose = vi.fn();
    const menuItems = items();
    render(<ContextMenu x={10} y={10} items={menuItems} onClose={onClose} />);
    fireEvent.click(screen.getByRole('menuitem', { name: 'Delete' }));
    expect(menuItems[3].onClick).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  test('focus returns to whatever triggered the menu once it unmounts', () => {
    const trigger = document.createElement('button');
    trigger.textContent = 'trigger';
    document.body.appendChild(trigger);
    trigger.focus();
    expect(document.activeElement).toBe(trigger);

    const { unmount } = render(<ContextMenu x={10} y={10} items={items()} onClose={() => {}} />);
    expect(document.activeElement).not.toBe(trigger); // first menu item took focus
    unmount();
    expect(document.activeElement).toBe(trigger);

    trigger.remove();
  });
});
