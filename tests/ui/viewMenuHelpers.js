// Shared helpers for driving the canvas View menu (ViewMenu.jsx) from
// VisualDesigner integration tests. The menu is a popover: these open it on
// demand (it stays open across clicks inside it) so tests can read like
// "switch to Stocks & flows", "tick Auxiliaries".
import { screen, fireEvent, within } from '@testing-library/react';

export function viewTrigger(scope = screen) {
  return scope.getByRole('button', { name: /^View:/ });
}

export function openViewMenu(scope = screen) {
  const existing = screen.queryByRole('dialog', { name: 'View options' });
  if (existing) return within(existing);
  fireEvent.click(viewTrigger(scope));
  return within(screen.getByRole('dialog', { name: 'View options' }));
}

export function closeViewMenu() {
  if (screen.queryByRole('dialog', { name: 'View options' })) fireEvent.keyDown(document, { key: 'Escape' });
}

// 'Full' | 'Stocks & flows'
export function selectDiagram(name, scope = screen) {
  fireEvent.click(openViewMenu(scope).getByRole('button', { name }));
}

export function currentDiagram(scope = screen) {
  return viewTrigger(scope).getAttribute('aria-label').replace(/^View: /, '');
}

export function viewCheckbox(label, scope = screen) {
  return openViewMenu(scope).getByLabelText(label);
}

// Tick/untick one View-menu checkbox and close the menu again, for tests that
// just need the setting flipped before inspecting the canvas or side panel.
export function toggleViewOption(label, scope = screen) {
  fireEvent.click(viewCheckbox(label, scope));
  closeViewMenu();
}
