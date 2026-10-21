import { describe, test, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import CollaboratorsPanel from '../../src/ui/shared/CollaboratorsPanel.jsx';

vi.mock('../../src/db/models.js', () => ({
  getCollaborators: vi.fn(() => Promise.resolve({ data: [] })),
  inviteCollaborator: vi.fn(() => Promise.resolve({})),
  updateCollaboratorRole: vi.fn(() => Promise.resolve({})),
  removeCollaborator: vi.fn(() => Promise.resolve({})),
  updateModel: vi.fn(() => Promise.resolve({})),
  updateModelField: vi.fn(() => Promise.resolve({ data: { row_version: 2 }, error: null })),
  // The published-simulator section reads the model's saved scenarios.
  getScenarios: vi.fn(() => Promise.resolve({ data: [], error: null })),
}));

import { updateModelField } from '../../src/db/models.js';

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const baseModel = {
  id: 'm1',
  name: 'Test Model',
  description: '',
  is_public: false,
  is_locked: false,
  stocks: [], flows: [], auxiliaries: [], constants: [], tableFunctions: [],
  causalLinks: [], backingLinks: [], referenceModes: [], evidence: [], assumptions: [],
  graph: { nodes: {}, edges: {} },
  experimentDefaults: {},
};

function setup(props = {}) {
  const onChange = vi.fn();
  const onExportXmile = vi.fn();
  const onExportJson = vi.fn();
  render(
    <CollaboratorsPanel
      modelId="m1"
      userId="u1"
      model={baseModel}
      onChange={onChange}
      onExportXmile={onExportXmile}
      onExportJson={onExportJson}
      inline={true}
      {...props}
    />,
  );
  return { onChange, onExportXmile, onExportJson };
}

describe('CollaboratorsPanel export', () => {
  test('renders JSON export button', async () => {
    setup();
    await waitFor(() => expect(screen.getByText('Export JSON')).toBeTruthy());
  });

  test('renders XMILE export button', async () => {
    setup();
    await waitFor(() => expect(screen.getByText('Export XMILE')).toBeTruthy());
  });

  test('clicking Export JSON calls onExportJson', async () => {
    const { onExportJson } = setup();
    await waitFor(() => expect(screen.getByText('Export JSON')).toBeTruthy());
    fireEvent.click(screen.getByText('Export JSON'));
    expect(onExportJson).toHaveBeenCalledTimes(1);
  });

  test('clicking Export XMILE calls onExportXmile', async () => {
    const { onExportXmile } = setup();
    await waitFor(() => expect(screen.getByText('Export XMILE')).toBeTruthy());
    fireEvent.click(screen.getByText('Export XMILE'));
    expect(onExportXmile).toHaveBeenCalledTimes(1);
  });
});

describe('CollaboratorsPanel visibility toggle (ADR-023 optimistic concurrency)', () => {
  test('toggling visibility routes through updateModelField with the current rowVersion, and threads the fresh version back via onVersionChange', async () => {
    const onVersionChange = vi.fn();
    setup({ rowVersion: 7, onVersionChange });
    await waitFor(() => expect(screen.getByText('Public')).toBeTruthy());
    fireEvent.click(screen.getByText('Public'));
    await waitFor(() => expect(updateModelField).toHaveBeenCalledWith('m1', { is_public: true }, 7));
    await waitFor(() => expect(onVersionChange).toHaveBeenCalledWith(2));
  });
});
