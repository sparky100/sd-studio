import { describe, test, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { PatternSlotForm } from '../../src/ui/shared/EquationPatternPicker.jsx';
import { EQUATION_PATTERNS } from '../../src/engine/equationPatterns.js';

afterEach(cleanup);

function model() {
  return {
    stocks: [{ id: 's1', name: 'Population' }],
    flows: [], auxiliaries: [], constants: [{ id: 'c1', name: 'birth_rate' }],
    tableFunctions: [], subscriptRanges: [],
  };
}

const pattern = EQUATION_PATTERNS.find(p => p.id === 'proportional-growth'); // {rate} * {quantity}

describe('PatternSlotForm — Insert button gating', () => {
  // Regression: Insert had no disabled state at all, so clicking it while a
  // slot dropdown was still on "Select…" wrote the literal `{slotKey}`
  // placeholder text straight into the model's equation field before any
  // validation gate — the user only found out from a later parse-error
  // banner, by which point the malformed text was already committed.
  test('Insert is disabled when a slot has no eligible candidate at all, and clicking it does nothing', () => {
    const onConfirm = vi.fn();
    // No constants/auxiliaries/flows in the model, so 'rate' (kinds:
    // constant/auxiliary/flow) has zero candidates and stays unfilled —
    // 'quantity' auto-fills fine from the one stock.
    const m = { ...model(), constants: [] };
    render(<PatternSlotForm pattern={pattern} model={m} ownerId="f1" ownerKind="flow" onConfirm={onConfirm} onCancel={() => {}} />);
    const insertBtn = screen.getByRole('button', { name: 'Insert' });
    expect(insertBtn.disabled).toBe(true);
    fireEvent.click(insertBtn);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  test('Insert is enabled and fires onConfirm with the instantiated equation when every slot is auto-filled', () => {
    const onConfirm = vi.fn();
    const m = model(); // has both a stock (quantity) and a constant (rate)
    render(<PatternSlotForm pattern={pattern} model={m} ownerId="f1" ownerKind="flow" onConfirm={onConfirm} onCancel={() => {}} />);
    const insertBtn = screen.getByRole('button', { name: 'Insert' });
    expect(insertBtn.disabled).toBe(false);
    fireEvent.click(insertBtn);
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onConfirm.mock.calls[0][0]).toBe('birth_rate * Population');
  });

  test('clearing a previously-filled slot back to "Select…" disables Insert again', () => {
    const onConfirm = vi.fn();
    const m = model();
    render(<PatternSlotForm pattern={pattern} model={m} ownerId="f1" ownerKind="flow" onConfirm={onConfirm} onCancel={() => {}} />);
    expect(screen.getByRole('button', { name: 'Insert' }).disabled).toBe(false);
    const [rateSelect] = screen.getAllByRole('combobox'); // slots are [rate, quantity]
    fireEvent.change(rateSelect, { target: { value: '' } }); // reset to "Select…"
    const insertBtn = screen.getByRole('button', { name: 'Insert' });
    expect(insertBtn.disabled).toBe(true);
    fireEvent.click(insertBtn);
    expect(onConfirm).not.toHaveBeenCalled();
  });
});
