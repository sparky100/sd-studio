import { describe, test, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import SubModelsDropdown from '../../src/ui/visual-designer/panels/SubModelsDropdown.jsx';

afterEach(cleanup);

const sectors = [
  { id: 'sm1', name: 'Production', color: '#3498DB' },
  { id: 'sm2', name: 'HR', color: '#E74C3C' },
];

function renderDropdown(overrides = {}) {
  const onToggleHidden = vi.fn();
  const onToggleFlattenSubModels = vi.fn();
  const onManageSubModels = vi.fn();
  const utils = render(
    <SubModelsDropdown
      sectors={sectors}
      hiddenSubModelIds={new Set()}
      onToggleHidden={onToggleHidden}
      flattenSubModels={false}
      onToggleFlattenSubModels={onToggleFlattenSubModels}
      onManageSubModels={onManageSubModels}
      {...overrides}
    />,
  );
  return { ...utils, onToggleHidden, onToggleFlattenSubModels, onManageSubModels };
}

describe('SubModelsDropdown', () => {
  test('renders nothing when there are no sub-models', () => {
    const { container } = render(
      <SubModelsDropdown sectors={[]} hiddenSubModelIds={new Set()} onToggleHidden={() => {}} flattenSubModels={false} onToggleFlattenSubModels={() => {}} />,
    );
    expect(container.firstChild).toBeNull();
  });

  test('the popover is closed by default, showing only the trigger', () => {
    renderDropdown();
    expect(screen.queryByRole('menu', { name: 'Sub-models' })).toBeNull();
  });

  test('clicking the trigger opens the menu with one checkbox row per sub-model', () => {
    renderDropdown();
    fireEvent.click(screen.getByRole('button', { name: 'Sub-models' }));
    expect(screen.getByText('Production')).toBeTruthy();
    expect(screen.getByText('HR')).toBeTruthy();
    expect(screen.getAllByRole('checkbox').length).toBeGreaterThanOrEqual(3); // 2 sub-models + Flatten
  });

  test('every sub-model checkbox is checked (shown) by default', () => {
    renderDropdown();
    fireEvent.click(screen.getByRole('button', { name: 'Sub-models' }));
    const checkboxes = screen.getAllByRole('checkbox');
    // First two rows are the sub-models (Flatten is last) — see component order.
    expect(checkboxes[0].checked).toBe(true);
    expect(checkboxes[1].checked).toBe(true);
  });

  test('a hidden sub-model shows its checkbox unchecked, and a "N hidden" badge on the trigger', () => {
    renderDropdown({ hiddenSubModelIds: new Set(['sm1']) });
    expect(screen.getByText('1 hidden')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Sub-models' }));
    const checkboxes = screen.getAllByRole('checkbox');
    expect(checkboxes[0].checked).toBe(false); // Production, hidden
    expect(checkboxes[1].checked).toBe(true);  // HR, still shown
  });

  test('unchecking a sub-model calls onToggleHidden with its id', () => {
    const { onToggleHidden } = renderDropdown();
    fireEvent.click(screen.getByRole('button', { name: 'Sub-models' }));
    fireEvent.click(screen.getAllByRole('checkbox')[0]);
    expect(onToggleHidden).toHaveBeenCalledWith('sm1');
  });

  test('the Flatten sub-models checkbox reflects the current value and calls back on change', () => {
    const { onToggleFlattenSubModels } = renderDropdown({ flattenSubModels: true });
    fireEvent.click(screen.getByRole('button', { name: 'Sub-models' }));
    const flattenCheckbox = screen.getByLabelText('Flatten sub-models');
    expect(flattenCheckbox.checked).toBe(true);
    fireEvent.click(flattenCheckbox);
    expect(onToggleFlattenSubModels).toHaveBeenCalledWith(false);
  });

  test('"Manage sub-models…" fires onManageSubModels and closes the menu', () => {
    const { onManageSubModels } = renderDropdown();
    fireEvent.click(screen.getByRole('button', { name: 'Sub-models' }));
    fireEvent.click(screen.getByText('Manage sub-models…'));
    expect(onManageSubModels).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('menu', { name: 'Sub-models' })).toBeNull();
  });

  test('"Manage sub-models…" is absent when onManageSubModels is not provided', () => {
    renderDropdown({ onManageSubModels: undefined });
    fireEvent.click(screen.getByRole('button', { name: 'Sub-models' }));
    expect(screen.queryByText('Manage sub-models…')).toBeNull();
  });

  test('closes on outside click', () => {
    renderDropdown();
    fireEvent.click(screen.getByRole('button', { name: 'Sub-models' }));
    expect(screen.getByText('Production')).toBeTruthy();
    fireEvent.mouseDown(document.body);
    expect(screen.queryByText('Production')).toBeNull();
  });

  test('closes on Escape', () => {
    renderDropdown();
    fireEvent.click(screen.getByRole('button', { name: 'Sub-models' }));
    expect(screen.getByText('Production')).toBeTruthy();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByText('Production')).toBeNull();
  });

  test('clicking inside the menu does not close it', () => {
    renderDropdown();
    fireEvent.click(screen.getByRole('button', { name: 'Sub-models' }));
    fireEvent.mouseDown(screen.getByRole('menu', { name: 'Sub-models' }));
    expect(screen.getByText('Production')).toBeTruthy();
  });
});
