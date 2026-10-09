import { describe, test, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import ModelLibrary from '../../src/ui/library/ModelLibrary.jsx';

vi.mock('../../src/db/models.js', () => ({
  getModels: vi.fn(() => Promise.resolve({ data: [] })),
  getPublicModels: vi.fn(() => Promise.resolve({ data: [] })),
  getSharedModels: vi.fn(() => Promise.resolve({ data: [] })),
  getCollaboratedModelIds: vi.fn(() => Promise.resolve({ data: [] })),
  createModel: vi.fn(() => Promise.resolve({ data: { id: 'new1' } })),
  deleteModel: vi.fn(() => Promise.resolve({})),
  duplicateModel: vi.fn(() => Promise.resolve({ data: {} })),
  updateModel: vi.fn(() => Promise.resolve({})),
  updateModelField: vi.fn(() => Promise.resolve({ data: { row_version: 2 }, error: null })),
}));

vi.mock('../../src/llm/prompts.js', () => ({
  buildPromptPackText: vi.fn(() => ''),
}));

import { createModel } from '../../src/db/models.js';

afterEach(() => { cleanup(); vi.clearAllMocks(); });

// Two auxiliaries that depend on each other → validator E4 (circular dependency).
const CYCLIC = {
  name: 'Cyclic',
  stocks: [{ id: 's1', name: 'S', units: 'u', initialEquation: '1', nonNegative: false }],
  flows: [], constants: [], tableFunctions: [], causalLinks: [],
  auxiliaries: [
    { id: 'a1', name: 'price', units: 'u', equation: 'demand * 2' },
    { id: 'a2', name: 'demand', units: 'u', equation: 'price + S' },
  ],
  experimentDefaults: { startTime: 0, stopTime: 10, dt: 0.25, integrationMethod: 'euler', outputVariables: ['s1'] },
};

async function openPasteView() {
  render(<ModelLibrary userId="u1" userEmail="a@b.c" isAdmin={false} onOpenModel={vi.fn()} onSignOut={vi.fn()} />);
  await screen.findByText('+ New Model');
  fireEvent.click(screen.getByText('+ New Model'));
  const name = await screen.findByPlaceholderText('e.g. SIR Epidemic Model');
  fireEvent.change(name, { target: { value: 'Cyclic' } });
  fireEvent.click(screen.getByText('Paste model'));
  const ta = await screen.findByPlaceholderText(/"stocks"/);
  fireEvent.change(ta, { target: { value: JSON.stringify(CYCLIC) } });
}

describe('Importing a model that fails validation', () => {
  test('shows the actual errors instead of a generic message and does not create the model', async () => {
    await openPasteView();
    fireEvent.click(screen.getByText('Create'));
    const panel = await screen.findByTestId('import-validation-report');
    expect(panel.textContent).toContain('validation error');
    expect(panel.textContent).toContain('Circular dependency among auxiliaries, flows, or table functions');
    expect(panel.textContent).toMatch(/price → demand → price|demand → price → demand/);
    expect(screen.queryByText('Validation errors — fix and try again.')).toBeNull();
    expect(createModel).not.toHaveBeenCalled();
  });

  test('Copy errors for AI puts the full report on the clipboard', async () => {
    const writeText = vi.fn(() => Promise.resolve());
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    await openPasteView();
    fireEvent.click(screen.getByText('Create'));
    await screen.findByTestId('import-validation-report');
    fireEvent.click(screen.getByText('Copy errors for AI'));
    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));
    const text = writeText.mock.calls[0][0];
    expect(text).toContain('ERRORS');
    expect(text).toContain('Circular dependency');
    expect(text).toContain('return the COMPLETE corrected model');
    await screen.findByText('Copied ✓');
  });

  test('Import anyway creates the model despite the errors', async () => {
    await openPasteView();
    fireEvent.click(screen.getByText('Create'));
    await screen.findByTestId('import-validation-report');
    fireEvent.click(screen.getByText('Import anyway'));
    await waitFor(() => expect(createModel).toHaveBeenCalledTimes(1));
    expect(createModel.mock.calls[0][1]).toBe('Cyclic');
    expect(createModel.mock.calls[0][3].auxiliaries).toHaveLength(2);
  });
});
