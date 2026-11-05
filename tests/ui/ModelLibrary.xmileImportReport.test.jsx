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
  createScenario: vi.fn(() => Promise.resolve({ data: {} })),
}));

vi.mock('../../src/llm/prompts.js', () => ({
  buildPromptPackText: vi.fn(() => ''),
}));

import { createModel } from '../../src/db/models.js';

afterEach(() => { cleanup(); vi.clearAllMocks(); });

// A Stella-style file: names written differently in equations, SMTH1, and
// a reference to a variable that is not in the file.
const STELLA = `<?xml version="1.0"?><xmile version="1.0"><header><name>Pop</name><vendor>isee systems, inc.</vendor></header>
<sim_specs method="Euler"><start>0</start><stop>10</stop><dt>1</dt></sim_specs>
<model><variables>
<stock name="Population"><eqn>100</eqn><inflow>births</inflow></stock>
<flow name="Births"><eqn>SMTH1(population * birth_rate, 2) + ghost</eqn><non_negative/></flow>
<aux name="Birth Rate"><eqn>0.1</eqn></aux>
</variables></model></xmile>`;

async function importFile(text, name = 'pop.stmx') {
  const { container } = render(<ModelLibrary userId="u1" userEmail="a@b.c" isAdmin={false} onOpenModel={vi.fn()} onSignOut={vi.fn()} />);
  await screen.findByText('+ New Model');
  fireEvent.click(screen.getByText('+ New Model'));
  const nameInput = await screen.findByPlaceholderText('e.g. SIR Epidemic Model');
  fireEvent.change(nameInput, { target: { value: 'Pop' } });
  const input = container.querySelector('input[type="file"][accept*=".xmile"]');
  const file = new File([text], name, { type: 'text/xml' });
  Object.defineProperty(file, 'text', { value: () => Promise.resolve(text) });
  fireEvent.change(input, { target: { files: [file] } });
}

describe('XMILE import report', () => {
  test('is shown before the model is created, and Create model then creates it', async () => {
    await importFile(STELLA);
    const panel = await screen.findByTestId('interchange-import-report');
    expect(panel.textContent).toContain('Needs review');
    expect(panel.textContent).toContain('ghost');
    expect(panel.textContent).toContain('Changed to fit Loop');
    expect(panel.textContent).toContain('SMTH1 was imported as Loop\'s SMOOTH');
    expect(panel.textContent).toContain('AI Prompt Pack');
    expect(createModel).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId('interchange-import-create'));
    await waitFor(() => expect(createModel).toHaveBeenCalledTimes(1));
    const created = createModel.mock.calls[0][3];
    expect(created.flows[0].destStockId).toBe(created.stocks[0].id);
  });

  test('Cancel leaves the library without creating anything', async () => {
    await importFile(STELLA);
    await screen.findByTestId('interchange-import-report');
    fireEvent.click(screen.getAllByText('Cancel')[0]);
    await waitFor(() => expect(screen.queryByTestId('interchange-import-report')).toBeNull());
    expect(createModel).not.toHaveBeenCalled();
  });
});
