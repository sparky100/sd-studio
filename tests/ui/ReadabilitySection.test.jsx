import { describe, test, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';
import ReadabilitySection from '../../src/ui/visual-designer/panels/ReadabilitySection.jsx';
import { readabilityFindings } from '../../src/engine/formulaShape.js';

// The Design panel's half of the Readable dimension: the two lists with the
// affordances a warning needs (select it on the canvas, copy the block worth
// naming), the coverage count, and a clean state that is allowed to look clean.

afterEach(cleanup);

const constants = names => names.map(n => ({
  id: `co_${n}`, name: n, units: 'units', value: 1, description: 'A constant.',
}));

function modelWith(auxiliaries, constantNames = []) {
  return {
    stocks: [], flows: [], auxiliaries, constants: constants(constantNames),
    tableFunctions: [], causalLinks: [], goals: [],
  };
}

const DEEP = '(a + b) * (c + d * (e + f))';
const DEEP_NAMES = ['a', 'b', 'c', 'd', 'e', 'f'];

describe('ReadabilitySection — formulas that nest', () => {
  test('shows the depth, the block worth naming, and selects the variable on click', () => {
    const model = modelWith([
      { id: 'aux_y', name: 'y', units: 'units', equation: DEEP, description: 'A value.' },
    ], DEEP_NAMES);
    const onSelect = vi.fn();
    render(<ReadabilitySection report={readabilityFindings(model)} onSelect={onSelect} />);

    expect(screen.getByText('1 formula deep enough to be hard to follow')).toBeTruthy();
    expect(screen.getByText('nests 4 levels deep')).toBeTruthy();
    expect(screen.getByText(/c \+ d \* \(e \+ f\)/)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'y' }));
    expect(onSelect).toHaveBeenCalledWith('aux_y', 'auxiliary');
  });

  test('copy puts the block (not the whole formula) on the clipboard, and says so', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    const model = modelWith([
      { id: 'aux_y', name: 'y', units: 'units', equation: DEEP, description: 'A value.' },
    ], DEEP_NAMES);
    render(<ReadabilitySection report={readabilityFindings(model)} onSelect={vi.fn()} />);

    fireEvent.click(screen.getByRole('button', { name: 'Copy the block from y' }));
    expect(writeText).toHaveBeenCalledWith('c + d * (e + f)');
    await waitFor(() => expect(screen.getByText('Copied')).toBeTruthy());
  });

  test('caps the list and points at Health for the rest', () => {
    const auxiliaries = Array.from({ length: 7 }, (_, i) => ({
      id: `aux_y${i}`, name: `y${i}`, units: 'units', equation: DEEP, description: 'A value.',
    }));
    render(<ReadabilitySection report={readabilityFindings(modelWith(auxiliaries, DEEP_NAMES))} onSelect={vi.fn()} />);

    expect(screen.getByText('7 formulas deep enough to be hard to follow')).toBeTruthy();
    expect(screen.getByText('and 2 more — the full list is under Health.')).toBeTruthy();
    expect(screen.getAllByTestId('readability-shape-row')).toHaveLength(5);
  });
});

describe('ReadabilitySection — aliases and descriptions', () => {
  test('an alias row reads as a sentence and links to the variable', () => {
    const model = modelWith([{ id: 'aux_alias', name: 'alias', units: 'units', equation: 'a' }], ['a']);
    const onSelect = vi.fn();
    render(<ReadabilitySection report={readabilityFindings(model)} onSelect={onSelect} />);

    expect(screen.getByText('1 variable that only restates another expression')).toBeTruthy();
    expect(screen.getByText("only restates 'a' — it adds nothing of its own.")).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'alias' }));
    expect(onSelect).toHaveBeenCalledWith('aux_alias', 'auxiliary');
  });

  test('shows the description count when it is incomplete', () => {
    const model = {
      stocks: [], flows: [],
      auxiliaries: [{ id: 'aux_y', name: 'y', units: 'units', equation: 'a', description: 'A value.' }],
      constants: [{ id: 'co_a', name: 'a', units: 'units', value: 1 }],
    };
    render(<ReadabilitySection report={readabilityFindings(model)} onSelect={vi.fn()} />);
    expect(screen.getByText('1 of 2 variables have a description.')).toBeTruthy();
  });
});

describe('ReadabilitySection — states', () => {
  test('a clean model says so rather than listing nothing', () => {
    const model = {
      stocks: [{ id: 's1', name: 'stock', units: 'units', initialEquation: '1', description: 'A stock.' }],
      flows: [], auxiliaries: [], constants: [],
    };
    render(<ReadabilitySection report={readabilityFindings(model)} onSelect={vi.fn()} />);
    expect(screen.getByText(/No formula nests deeper than the budget, and every variable has a description/)).toBeTruthy();
  });

  test('an empty model says what to add first', () => {
    render(<ReadabilitySection report={readabilityFindings({})} onSelect={vi.fn()} />);
    expect(screen.getByText(/Nothing calculated yet/)).toBeTruthy();
  });

  test('without an onSelect the names are not links', () => {
    const model = modelWith([{ id: 'aux_y', name: 'y', units: 'units', equation: DEEP, description: 'A value.' }], DEEP_NAMES);
    render(<ReadabilitySection report={readabilityFindings(model)} />);
    expect(screen.getByRole('button', { name: 'y' }).style.cursor).toBe('default');
  });
});
