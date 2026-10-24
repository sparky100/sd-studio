import { describe, test, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';
import ModelLibrary from '../../src/ui/library/ModelLibrary.jsx';

vi.mock('../../src/db/models.js', () => ({
  getModels: vi.fn(),
  getPublicModels: vi.fn(),
  getSharedModels: vi.fn(),
  getCollaboratedModelIds: vi.fn(),
  createModel: vi.fn(() => Promise.resolve({ data: { id: 'new1' } })),
  deleteModel: vi.fn(() => Promise.resolve({})),
  duplicateModel: vi.fn(() => Promise.resolve({ data: {} })),
  updateModel: vi.fn(() => Promise.resolve({})),
  updateModelField: vi.fn(() => Promise.resolve({ data: { row_version: 2 }, error: null })),
}));

vi.mock('../../src/engine/validator.js', async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, validateModel: vi.fn(actual.validateModel) };
});

vi.mock('../../src/llm/prompts.js', () => ({
  buildPromptPackText: vi.fn(() => ''),
}));

import { validateModel } from '../../src/engine/validator.js';
import { getModels, getPublicModels, getSharedModels, getCollaboratedModelIds, deleteModel } from '../../src/db/models.js';

function model(overrides) {
  return {
    id: 'm1', name: 'My Model', description: '', model_json: {}, tags: [],
    is_public: false, is_locked: false, updated_at: new Date().toISOString(), ...overrides,
  };
}

afterEach(() => { cleanup(); vi.clearAllMocks(); });

const MY_MODEL_JSON = {};
function getModelJson() { return MY_MODEL_JSON; }

function setup() {
  getModels.mockResolvedValue({ data: [model({ id: 'm1', name: 'Inventory', model_json: MY_MODEL_JSON })] });
  getPublicModels.mockResolvedValue({ data: [model({ id: 'p1', name: 'SIR Public', is_public: true })] });
  getSharedModels.mockResolvedValue({ data: [model({ id: 's1', name: 'Shared With Me' })] });
  getCollaboratedModelIds.mockResolvedValue({ data: ['m1'] });
  render(<ModelLibrary userId="u1" userEmail="a@b.c" isAdmin={false} onOpenModel={vi.fn()} onSignOut={vi.fn()} />);
}

describe('ModelLibrary card validation', () => {
  // Validation runs the loop search; cards used to repeat it on every render
  // of the library (each keystroke in the search box).
  test('a model card is validated once, not again when the search box changes', async () => {
    setup();
    await screen.findByText('Inventory');
    // Counts and health now arrive from the card's summary, which is fetched
    // and validated in the background (d3d334c) — so the card can be on screen
    // before its one validation has happened. Wait for that first one rather
    // than racing it: the assertion below is about the SECOND validation, and
    // it still fails if filtering triggers one.
    const count = () => validateModel.mock.calls.filter(([mj]) => mj && mj === getModelJson()).length;
    await waitFor(() => expect(count()).toBeGreaterThan(0));
    const before = count();
    const search = screen.getByPlaceholderText(/search/i);
    fireEvent.change(search, { target: { value: 'inv' } });
    fireEvent.change(search, { target: { value: 'inven' } });
    await screen.findByText('Inventory');
    expect(count()).toBe(before);
  });
});

describe('ModelLibrary tab structure', () => {
  test('tab bar shows My Models, Public Models, Shared with me, and Templates with counts', async () => {
    setup();
    await screen.findByText('My Models (1)');
    expect(screen.getByText('Public Models (1)')).toBeTruthy();
    expect(screen.getByText('Shared with me (1)')).toBeTruthy();
    expect(screen.getByText(/Templates \(\d+\)/)).toBeTruthy();
  });

  test('My Models renders own cards with owner actions and a Shared badge when collaborated', async () => {
    setup();
    await screen.findByText('Inventory');
    expect(screen.getByText('Shared')).toBeTruthy();
    expect(screen.getByLabelText('Delete model')).toBeTruthy();
    expect(screen.getByLabelText('Duplicate model')).toBeTruthy();
  });

  // Regression (UX-26): deleting a model used to go through a native
  // window.confirm — this now routes through the same styled ConfirmDialog
  // shell as variable deletes.
  test('deleting a model shows a styled confirm dialog, not a native confirm, and only deletes once confirmed', async () => {
    setup();
    await screen.findByText('Inventory');
    fireEvent.click(screen.getByLabelText('Delete model'));
    expect(deleteModel).not.toHaveBeenCalled();
    expect(screen.getByText('Delete model?')).toBeTruthy();
    expect(screen.getByText('Delete "Inventory"? This cannot be undone.')).toBeTruthy();

    fireEvent.click(screen.getByText('Cancel'));
    expect(deleteModel).not.toHaveBeenCalled();
    expect(screen.queryByText('Delete model?')).toBeNull();

    fireEvent.click(screen.getByLabelText('Delete model'));
    fireEvent.click(screen.getByText('Delete'));
    expect(deleteModel).toHaveBeenCalledWith('m1');
  });

  test('My Models card with no collaborator invite has no Shared badge', async () => {
    getModels.mockResolvedValue({ data: [model({ id: 'm1', name: 'Inventory' })] });
    getPublicModels.mockResolvedValue({ data: [] });
    getSharedModels.mockResolvedValue({ data: [] });
    getCollaboratedModelIds.mockResolvedValue({ data: [] });
    render(<ModelLibrary userId="u1" userEmail="a@b.c" isAdmin={false} onOpenModel={vi.fn()} onSignOut={vi.fn()} />);
    await screen.findByText('Inventory');
    expect(screen.queryByText('Shared')).toBeNull();
  });

  test('Public Models tab shows other users public models read-only', async () => {
    setup();
    await screen.findByText('My Models (1)');
    fireEvent.click(screen.getByText('Public Models (1)'));
    await screen.findByText('SIR Public');
    expect(screen.getByText('Public')).toBeTruthy();
    expect(screen.queryByLabelText('Delete model')).toBeNull();
    expect(screen.queryByLabelText('Duplicate model')).toBeNull();
  });

  test('Shared with me tab shows shared models read-only with no Shared badge', async () => {
    setup();
    await screen.findByText('My Models (1)');
    fireEvent.click(screen.getByText('Shared with me (1)'));
    await screen.findByText('Shared With Me');
    expect(screen.queryByLabelText('Delete model')).toBeNull();
    expect(screen.queryByText('Shared')).toBeNull();
  });

  test('empty states are per-tab', async () => {
    getModels.mockResolvedValue({ data: [] });
    getPublicModels.mockResolvedValue({ data: [] });
    getSharedModels.mockResolvedValue({ data: [] });
    getCollaboratedModelIds.mockResolvedValue({ data: [] });
    render(<ModelLibrary userId="u1" userEmail="a@b.c" isAdmin={false} onOpenModel={vi.fn()} onSignOut={vi.fn()} />);

    await screen.findByText('Start your first model');
    expect(screen.getByText('Use a Template')).toBeTruthy();
    // "Create a Model" also appears as the WelcomeModal quick-start card, so
    // assert the empty-state CTA is present somewhere rather than uniquely.
    expect(screen.getAllByText('Create a Model').length).toBeGreaterThan(0);

    fireEvent.click(screen.getByText('Public Models (0)'));
    await screen.findByText('No public models yet');
    expect(screen.queryByText('Start your first model')).toBeNull();

    fireEvent.click(screen.getByText('Shared with me (0)'));
    await screen.findByText('Nothing shared with you yet');
  });

  test('a single failing query degrades to an empty tab instead of blanking the library', async () => {
    getModels.mockResolvedValue({ data: [model({ id: 'm1', name: 'Inventory' })] });
    getPublicModels.mockRejectedValue(new Error('network'));
    getSharedModels.mockRejectedValue(new Error('network'));
    getCollaboratedModelIds.mockRejectedValue(new Error('network'));
    render(<ModelLibrary userId="u1" userEmail="a@b.c" isAdmin={false} onOpenModel={vi.fn()} onSignOut={vi.fn()} />);

    await screen.findByText('Inventory');
    expect(screen.getByText('Public Models (0)')).toBeTruthy();
    fireEvent.click(screen.getByText('Public Models (0)'));
    await screen.findByText('No public models yet');
  });
});

describe('Copying someone else’s model', () => {
  test('a Public model card offers Make a copy, which copies it and opens the copy', async () => {
    const { duplicateModel } = await import('../../src/db/models.js');
    duplicateModel.mockResolvedValueOnce({ data: { id: 'copy1', name: 'SIR Public (copy)', model_json: { causalLinks: [] }, row_version: 1 } });
    getModels.mockResolvedValue({ data: [] });
    getPublicModels.mockResolvedValue({ data: [model({ id: 'p1', name: 'SIR Public', is_public: true })] });
    getSharedModels.mockResolvedValue({ data: [] });
    getCollaboratedModelIds.mockResolvedValue({ data: [] });
    const onOpenModel = vi.fn();
    render(<ModelLibrary userId="u1" userEmail="a@b.c" isAdmin={false} onOpenModel={onOpenModel} onSignOut={vi.fn()} />);
    fireEvent.click(await screen.findByText('Public Models (1)'));
    fireEvent.click(await screen.findByRole('button', { name: 'Make a copy' }));
    await vi.waitFor(() => expect(onOpenModel).toHaveBeenCalledWith('copy1'));
    expect(duplicateModel).toHaveBeenCalledWith('p1', 'u1');
    // Owner-only actions stay hidden on someone else's model.
    expect(screen.queryByRole('button', { name: 'Delete model' })).toBeNull();
  });
});
