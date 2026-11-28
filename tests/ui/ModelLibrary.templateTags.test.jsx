import { describe, test, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import ModelLibrary from '../../src/ui/library/ModelLibrary.jsx';
import { referenceModels } from '../../src/data/referenceModels.js';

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
vi.mock('../../src/llm/prompts.js', () => ({ buildPromptPackText: vi.fn(() => '') }));

import { createModel } from '../../src/db/models.js';

afterEach(() => { cleanup(); vi.clearAllMocks(); });

async function openTemplates() {
  render(<ModelLibrary userId="u1" userEmail="a@b.c" isAdmin={false} onOpenModel={vi.fn()} onSignOut={vi.fn()} />);
  await screen.findByText(/^Templates/);
  fireEvent.click(screen.getByText(/^Templates/));
  await screen.findAllByText('Use this template');
}

describe('every template is tagged', () => {
  test('each template has at least two tags, all lowercase', () => {
    for (const t of referenceModels) {
      expect(Array.isArray(t.tags), `${t.name} has no tags`).toBe(true);
      expect(t.tags.length, `${t.name} needs at least two tags`).toBeGreaterThanOrEqual(2);
      for (const tag of t.tags) expect(tag).toBe(tag.toLowerCase());
    }
  });
});

describe('Templates tab search and tag filter', () => {
  test('shows a search box and a chip for each tag in use', async () => {
    await openTemplates();
    expect(screen.getByPlaceholderText('Search templates…')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'oscillation' })).toBeTruthy();
  });

  test('clicking a tag chip keeps only templates with that tag', async () => {
    await openTemplates();
    const expected = referenceModels.filter(t => t.tags.includes('oscillation'));
    expect(expected.length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('button', { name: 'oscillation' }));
    expect(screen.getAllByText('Use this template')).toHaveLength(expected.length);
  });

  test('searching filters templates by name', async () => {
    await openTemplates();
    fireEvent.change(screen.getByPlaceholderText('Search templates…'), { target: { value: 'thermostat' } });
    expect(screen.getAllByText('Use this template')).toHaveLength(1);
  });

  test('no match shows a message and Clear filters restores the list', async () => {
    await openTemplates();
    fireEvent.change(screen.getByPlaceholderText('Search templates…'), { target: { value: 'zzzz-nothing' } });
    expect(screen.getByText('No templates match.')).toBeTruthy();
    fireEvent.click(screen.getByText('Clear filters'));
    expect(screen.getAllByText('Use this template')).toHaveLength(referenceModels.length);
  });

  test('using a template files the new model under the template tags', async () => {
    await openTemplates();
    fireEvent.change(screen.getByPlaceholderText('Search templates…'), { target: { value: 'sir epidemic' } });
    fireEvent.click(screen.getAllByText('Use this template')[0]);
    await waitFor(() => expect(createModel).toHaveBeenCalledTimes(1));
    const [, , , modelJson, tags] = createModel.mock.calls[0];
    expect(tags).toEqual(referenceModels.find(t => t.id === 'ref-sir-epidemic').tags);
    expect(modelJson.tags).toBeUndefined();
  });
});
