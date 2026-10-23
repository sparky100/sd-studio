import { describe, test, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, cleanup, waitFor } from '@testing-library/react';

// Opening the library must not wait on downloading and validating every
// model: the lists come without model_json, the cards draw at once, and each
// card's counts and health fill in from a background fetch (or from what this
// browser remembers for the same version of the model).

vi.mock('../../src/db/models.js', () => ({
  getModels: vi.fn(),
  getPublicModels: vi.fn(() => Promise.resolve({ data: [] })),
  getSharedModels: vi.fn(() => Promise.resolve({ data: [] })),
  getCollaboratedModelIds: vi.fn(() => Promise.resolve({ data: [] })),
  getModelJsons: vi.fn(),
  createModel: vi.fn(), deleteModel: vi.fn(), duplicateModel: vi.fn(), updateModel: vi.fn(),
  updateModelField: vi.fn(), createScenario: vi.fn(),
}));
vi.mock('../../src/llm/prompts.js', () => ({ buildPromptPackText: vi.fn(() => '') }));

import ModelLibrary from '../../src/ui/library/ModelLibrary.jsx';
import { getModels, getModelJsons } from '../../src/db/models.js';

const row = (id, name, updated_at = '2026-10-20T10:00:00Z') => ({
  id, name, description: '', tags: [], is_public: false, is_locked: false, updated_at, row_version: 1,
});
const json = n => ({
  stocks: Array.from({ length: n }, (_, i) => ({ id: `s${i}`, name: `S${i}`, initialEquation: '1', units: 'u' })),
  flows: [], auxiliaries: [], constants: [], tableFunctions: [], causalLinks: [], experimentDefaults: { stopTime: 10, dt: 1 },
});
const mount = () => render(<ModelLibrary userId="u1" userEmail="a@b.c" isAdmin={false} onOpenModel={vi.fn()} onSignOut={vi.fn()} />);

beforeEach(() => { localStorage.clear(); });
afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe('model library: cards first, counts and health in the background', () => {
  test('the cards draw before any model is downloaded, then fill in', async () => {
    getModels.mockResolvedValue({ data: [row('m1', 'Pathways')] });
    let release;
    getModelJsons.mockReturnValue(new Promise(r => { release = r; }));
    mount();
    await screen.findByText('Pathways');
    expect(screen.getByText('Checking…')).toBeTruthy();
    await waitFor(() => expect(getModelJsons).toHaveBeenCalledWith(['m1']));

    release({ data: [{ id: 'm1', model_json: json(3), updated_at: '2026-10-20T10:00:00Z' }] });
    await screen.findByText(/3 (stocks|amounts)/i);
    expect(screen.queryByText('Checking…')).toBeNull();
  });

  test('reopening the library downloads nothing for a model that has not changed; a changed one is fetched again', async () => {
    getModels.mockResolvedValue({ data: [row('m2', 'Inventory')] });
    getModelJsons.mockResolvedValue({ data: [{ id: 'm2', model_json: json(2) }] });
    const first = mount();
    await screen.findByText(/2 (stocks|amounts)/i);
    first.unmount();
    getModelJsons.mockClear();

    mount();
    await screen.findByText(/2 (stocks|amounts)/i);
    expect(getModelJsons).not.toHaveBeenCalled();
    cleanup();

    getModels.mockResolvedValue({ data: [row('m2', 'Inventory', '2026-10-21T09:00:00Z')] });
    getModelJsons.mockResolvedValue({ data: [{ id: 'm2', model_json: json(5) }] });
    mount();
    await screen.findByText(/5 (stocks|amounts)/i);
    expect(getModelJsons).toHaveBeenCalledWith(['m2']);
  });

  test('models are fetched a few at a time, not all in one response', async () => {
    const rows = Array.from({ length: 7 }, (_, i) => row(`b${i}`, `Model ${i}`));
    getModels.mockResolvedValue({ data: rows });
    getModelJsons.mockImplementation(async ids => ({ data: ids.map(id => ({ id, model_json: json(1) })) }));
    mount();
    await screen.findByText('Model 6');
    await waitFor(() => expect(screen.queryAllByText('Checking…')).toHaveLength(0));
    expect(getModelJsons.mock.calls.map(c => c[0].length)).toEqual([3, 3, 1]);
  });
});
