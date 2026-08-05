import { describe, test, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import ModelLibrary from '../../src/ui/library/ModelLibrary.jsx';

vi.mock('../../src/db/models.js', () => ({
  getModels: vi.fn(() => Promise.resolve({ data: [] })),
  getSharedModels: vi.fn(() => Promise.resolve({ data: [] })),
  createModel: vi.fn(() => Promise.resolve({ data: { id: 'new1' } })),
  deleteModel: vi.fn(() => Promise.resolve({})),
  duplicateModel: vi.fn(() => Promise.resolve({ data: {} })),
  updateModel: vi.fn(() => Promise.resolve({})),
}));

vi.mock('../../src/llm/prompts.js', () => ({
  buildPromptPackText: vi.fn(() => ''),
}));

import { createModel } from '../../src/db/models.js';

afterEach(() => { cleanup(); vi.clearAllMocks(); });

function setup() {
  const onOpenModel = vi.fn();
  render(
    <ModelLibrary
      userId="u1"
      userEmail="a@b.c"
      isAdmin={false}
      onOpenModel={onOpenModel}
      onSignOut={vi.fn()}
    />,
  );
  return { onOpenModel };
}

async function openCreateModal() {
  await screen.findByText('+ New Model');
  fireEvent.click(screen.getByText('+ New Model'));
  await screen.findByPlaceholderText('e.g. SIR Epidemic Model');
}

describe('New Model dialog options auto-create', () => {
  test('selecting Draw creates the model immediately and opens in visual mode', async () => {
    const { onOpenModel } = setup();
    await openCreateModal();
    fireEvent.change(screen.getByPlaceholderText('e.g. SIR Epidemic Model'), { target: { value: 'My Model' } });
    fireEvent.click(screen.getByText('Draw'));
    await waitFor(() => expect(createModel).toHaveBeenCalledTimes(1));
    expect(createModel).toHaveBeenCalledWith('u1', 'My Model', '', undefined);
    expect(onOpenModel).toHaveBeenCalledWith('new1', 'visual');
  });

  test('selecting Model assistant creates the model immediately and opens in ai mode', async () => {
    const { onOpenModel } = setup();
    await openCreateModal();
    fireEvent.change(screen.getByPlaceholderText('e.g. SIR Epidemic Model'), { target: { value: 'My Model' } });
    fireEvent.click(screen.getByText('Model assistant'));
    await waitFor(() => expect(createModel).toHaveBeenCalledTimes(1));
    expect(onOpenModel).toHaveBeenCalledWith('new1', 'ai');
  });

  test('option without a name shows an error and does not create', async () => {
    const { onOpenModel } = setup();
    await openCreateModal();
    fireEvent.click(screen.getByText('Draw'));
    await waitFor(() => expect(screen.getByText('Model name is required.')).toBeTruthy());
    expect(createModel).not.toHaveBeenCalled();
    expect(onOpenModel).not.toHaveBeenCalled();
  });

  test('Use a template option closes the modal and switches to the templates tab', async () => {
    setup();
    await openCreateModal();
    fireEvent.click(screen.getByText('Use a template'));
    await screen.findAllByText('Use this template');
    expect(screen.queryByPlaceholderText('e.g. SIR Epidemic Model')).toBeNull();
  });

  test('selecting a template creates the model from the template', async () => {
    const { onOpenModel } = setup();
    await screen.findByText(/Templates/);
    fireEvent.click(screen.getByText(/Templates/));
    await screen.findAllByText('Use this template');
    fireEvent.click(screen.getAllByText('Use this template')[0]);
    await waitFor(() => expect(createModel).toHaveBeenCalledTimes(1));
    expect(onOpenModel).toHaveBeenCalledWith('new1', 'visual');
  });
});
