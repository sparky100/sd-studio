import React from 'react';
import { describe, test, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';

// Option A (compare consolidation): the saved-run comparison selection is
// hoisted to ModelDetail (useRunComparison) and threaded into both
// ExecuteShell (Run tab) and ResultsShell (Run History) — the two used to
// keep independent copies, and since both shells are conditionally rendered
// (real unmount on top-level tab switch) the selection was also silently
// LOST on every switch. Both shells are stubbed to surface the threaded
// prop as text plus a toggle button, so this file tests exactly the
// ModelDetail-level wiring: one set, visible from both tabs, surviving the
// switch. Mocking set mirrors ModelDetail.autosave.test.jsx's.
vi.mock('../../src/ui/editors/FormsEditor.jsx', () => ({ default: () => null }));
vi.mock('../../src/ui/editors/TableTab.jsx', () => ({ default: () => null }));
vi.mock('../../src/ui/visual-designer/VisualDesigner.jsx', () => ({ default: () => null }));
vi.mock('../../src/ui/ai-designer/AIDesigner.jsx', () => ({ default: () => null }));
vi.mock('../../src/ui/interview-designer/InterviewDesigner.jsx', () => ({ default: () => null }));
vi.mock('../../src/ui/execute/ExecuteShell.jsx', () => ({
  default: ({ runComparison }) => (
    <div>
      <span>{`execute comparing:${runComparison.ids.size}`}</span>
      <button onClick={() => runComparison.toggle('r1')}>Toggle r1 from Run tab</button>
    </div>
  ),
}));
vi.mock('../../src/ui/execute/ResultsShell.jsx', () => ({
  default: ({ runComparison }) => <span>{`history comparing:${runComparison.ids.size}`}</span>,
}));
vi.mock('../../src/ui/shared/VersionHistoryPanel.jsx', () => ({ default: () => null }));
vi.mock('../../src/ui/overview/OverviewTab.jsx', () => ({ default: () => null }));
vi.mock('../../src/ui/shared/TopBarActions.jsx', () => ({ default: () => null }));
vi.mock('../../src/ui/shared/ValidationPanel.jsx', () => ({ default: () => null }));

vi.mock('../../src/db/models.js', () => ({
  getModel: vi.fn(() => Promise.resolve({
    data: { id: 'm1', name: 'Test Model', description: 'desc', is_public: true, is_locked: false, model_json: { stocks: [], flows: [], auxiliaries: [], constants: [], tableFunctions: [], causalLinks: [] }, row_version: 1 },
  })),
  getRun: vi.fn(() => Promise.resolve({ data: { id: 'r1', run_label: 'Run 1', results: null } })),
  updateModel: vi.fn(),
  updateModelField: vi.fn(() => Promise.resolve({})),
  createModelVersion: vi.fn(() => Promise.resolve({})),
  getCollaborators: vi.fn(() => Promise.resolve({ data: [] })),
  inviteCollaborator: vi.fn(() => Promise.resolve({})),
  updateCollaboratorRole: vi.fn(() => Promise.resolve({})),
  removeCollaborator: vi.fn(() => Promise.resolve({})),
}));

const { default: ModelDetail } = await import('../../src/ui/ModelDetail.jsx');

afterEach(() => { cleanup(); vi.clearAllMocks(); });

async function renderOnRunTab() {
  render(<ModelDetail modelId="m1" userId="u1" userEmail="a@b.c" isAdmin={false} onSignOut={() => {}} onBackToLibrary={() => {}} />);
  await screen.findByRole('tab', { name: 'Run' });
  fireEvent.click(screen.getByRole('tab', { name: 'Run' }));
  await screen.findByText('execute comparing:0');
}

describe('ModelDetail — shared run-comparison selection across Run and Run History', () => {
  test('a run toggled on the Run tab is in the same set Run History sees, and survives the tab switch', async () => {
    await renderOnRunTab();
    fireEvent.click(screen.getByText('Toggle r1 from Run tab'));
    expect(screen.getByText('execute comparing:1')).toBeTruthy();

    // Switch to Run History — ExecuteShell unmounts entirely (conditional
    // render in ModelDetail), which used to reset the selection.
    fireEvent.click(screen.getByRole('tab', { name: 'Run History' }));
    expect(await screen.findByText('history comparing:1')).toBeTruthy();

    // And back: still 1, not reset by the round trip.
    fireEvent.click(screen.getByRole('tab', { name: 'Run' }));
    expect(await screen.findByText('execute comparing:1')).toBeTruthy();
  });
});
