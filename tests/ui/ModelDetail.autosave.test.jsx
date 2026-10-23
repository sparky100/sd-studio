import React from 'react';
import { describe, test, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, act } from '@testing-library/react';

// ModelDetail pulls in every authoring/execute surface — mock the heavy
// ones out, same set ModelDetail.export.test.jsx uses, plus TableTab
// (Detail's default landing sub-tab, itself labelled "Edit" on-screen) is
// replaced with a minimal stand-in that exposes a single "Dirty model"
// button wired straight to onChange, so tests can dirty the model
// deterministically without depending on any of TableTab's own UI. Named
// "Dirty model" rather than "Edit" specifically so it can't collide with
// the real Edit tab in ModelDetail's own tab bar, rendered alongside it.
vi.mock('../../src/ui/editors/FormsEditor.jsx', () => ({ default: () => null }));
vi.mock('../../src/ui/editors/TableTab.jsx', () => ({
  default: ({ model, onChange }) => (
    <button onClick={() => onChange({ ...model, description: `${model.description || ''}x` })}>Dirty model</button>
  ),
}));
vi.mock('../../src/ui/visual-designer/VisualDesigner.jsx', () => ({ default: () => null }));
vi.mock('../../src/ui/ai-designer/AIDesigner.jsx', () => ({ default: () => null }));
vi.mock('../../src/ui/interview-designer/InterviewDesigner.jsx', () => ({ default: () => null }));
vi.mock('../../src/ui/execute/ExecuteShell.jsx', () => ({ default: () => null }));
vi.mock('../../src/ui/execute/ResultsShell.jsx', () => ({ default: () => null }));
vi.mock('../../src/ui/shared/VersionHistoryPanel.jsx', () => ({ default: () => null }));
vi.mock('../../src/ui/overview/OverviewTab.jsx', () => ({ default: () => null }));
vi.mock('../../src/ui/shared/TopBarActions.jsx', () => ({ default: () => null }));
vi.mock('../../src/ui/shared/ModelHealthBanner.jsx', () => ({ default: () => null }));

let mockModelJson;
let mockIsLocked = false;
vi.mock('../../src/db/models.js', () => ({
  getModel: vi.fn(() => Promise.resolve({
    data: { id: 'm1', name: 'Test Model', description: 'desc', is_public: true, is_locked: mockIsLocked, model_json: mockModelJson, row_version: 1 },
  })),
  updateModel: vi.fn(),
  updateModelField: vi.fn(() => Promise.resolve({})),
  createModelVersion: vi.fn(() => Promise.resolve({})),
  getCollaborators: vi.fn(() => Promise.resolve({ data: [] })),
  inviteCollaborator: vi.fn(() => Promise.resolve({})),
  updateCollaboratorRole: vi.fn(() => Promise.resolve({})),
  removeCollaborator: vi.fn(() => Promise.resolve({})),
}));

const { default: ModelDetail, formatSavedAgo } = await import('../../src/ui/ModelDetail.jsx');
const { updateModel } = await import('../../src/db/models.js');

describe('formatSavedAgo', () => {
  const now = 1_700_000_000_000;
  test('reads as "Saved" with no timestamp, or under a minute old', () => {
    expect(formatSavedAgo(null, now)).toBe('Saved');
    expect(formatSavedAgo(now - 30_000, now)).toBe('Saved');
  });
  test('reads as "Saved · Nm ago" between 1 and 59 minutes', () => {
    expect(formatSavedAgo(now - 2 * 60_000, now)).toBe('Saved · 2m ago');
    expect(formatSavedAgo(now - 59 * 60_000, now)).toBe('Saved · 59m ago');
  });
  test('reads as "Saved · Nh ago" from an hour on', () => {
    expect(formatSavedAgo(now - 90 * 60_000, now)).toBe('Saved · 1h ago');
    expect(formatSavedAgo(now - 3 * 3600_000, now)).toBe('Saved · 3h ago');
  });
});

afterEach(() => { cleanup(); vi.clearAllMocks(); mockIsLocked = false; });

function baseModelJson() {
  return {
    stocks: [{ id: 's1', name: 'Population', initialEquation: '100' }],
    flows: [], auxiliaries: [], constants: [], tableFunctions: [],
    causalLinks: [], referenceModes: [], evidence: [], backingLinks: [], assumptions: [],
  };
}

// Models open on Overview (and Design on Draw) now; these tests drive the
// Edit table's editor.
async function renderAndLoad() {
  render(<ModelDetail modelId="m1" userId="u1" userEmail="a@b.c" isAdmin={false} initialModelView="model" initialAuthoringMode="table" onSignOut={() => {}} onBackToLibrary={() => {}} />);
  return screen.findByText('Dirty model');
}

// Lets pending promises (updateModel's mocked resolution and handleSave's
// own await-chain) settle before the next assertion, without depending on
// waitFor's real-timer polling — this file runs almost entirely under fake
// timers (see individual tests), where waitFor's own internal setTimeout
// would never fire.
async function flushMicrotasks() {
  await act(async () => { await Promise.resolve(); await Promise.resolve(); });
}

describe('ModelDetail — autosave (PR 2E2 / D4)', () => {
  test('debounce collapses several rapid edits into a single autosave', async () => {
    mockModelJson = baseModelJson();
    updateModel.mockResolvedValue({ data: { row_version: 2 }, error: null });
    await renderAndLoad();

    vi.useFakeTimers();
    try {
      fireEvent.click(screen.getByText('Dirty model'));
      fireEvent.click(screen.getByText('Dirty model'));
      fireEvent.click(screen.getByText('Dirty model'));

      // Still short of the 2.5s debounce window since the LAST edit.
      await act(async () => { vi.advanceTimersByTime(2499); });
      expect(updateModel).not.toHaveBeenCalled();

      await act(async () => { vi.advanceTimersByTime(50); });
      await flushMicrotasks();
      expect(updateModel).toHaveBeenCalledTimes(1);
      expect(screen.getByText(/^Saved/)).toBeTruthy();
    } finally {
      vi.useRealTimers();
    }
  });

  test('a failing autosave shows the retry chip, never "Saved", and retries with backoff', async () => {
    mockModelJson = baseModelJson();
    updateModel.mockResolvedValue({ data: null, error: { message: 'network down' } });
    await renderAndLoad();

    vi.useFakeTimers();
    try {
      fireEvent.click(screen.getByText('Dirty model'));
      await act(async () => { vi.advanceTimersByTime(2500); });
      await flushMicrotasks();
      expect(updateModel).toHaveBeenCalledTimes(1);
      expect(screen.getByText('Not saved — retrying')).toBeTruthy();
      expect(screen.queryByText(/^Saved/)).toBeNull();

      // First backoff step is 5s.
      await act(async () => { vi.advanceTimersByTime(5000); });
      await flushMicrotasks();
      expect(updateModel).toHaveBeenCalledTimes(2);
      expect(screen.getByText('Not saved — retrying')).toBeTruthy();
    } finally {
      vi.useRealTimers();
    }
  });

  test('a version conflict opens the dialog once and does not keep retrying underneath it', async () => {
    mockModelJson = baseModelJson();
    updateModel.mockResolvedValue({
      data: null,
      error: { code: 'SD_VERSION_CONFLICT', latest: { name: 'Test Model', updated_at: new Date().toISOString(), row_version: 5, model_json: baseModelJson() } },
    });
    await renderAndLoad();

    vi.useFakeTimers();
    try {
      fireEvent.click(screen.getByText('Dirty model'));
      await act(async () => { vi.advanceTimersByTime(2500); });
      await flushMicrotasks();
      expect(updateModel).toHaveBeenCalledTimes(1);
      expect(screen.getByText('This model changed since you opened it')).toBeTruthy();

      // Long enough to cover every backoff step if autosave were (wrongly)
      // still retrying underneath the open dialog.
      await act(async () => { vi.advanceTimersByTime(60000); });
      await flushMicrotasks();
      expect(updateModel).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  test('a locked model never autosaves', async () => {
    mockIsLocked = true;
    mockModelJson = baseModelJson();
    updateModel.mockResolvedValue({ data: { row_version: 2 }, error: null });
    await renderAndLoad();

    vi.useFakeTimers();
    try {
      fireEvent.click(screen.getByText('Dirty model'));
      fireEvent.click(screen.getByText('Dirty model'));
      await act(async () => { vi.advanceTimersByTime(70000); });
      await flushMicrotasks();
      expect(updateModel).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  test('switching away from Design flushes a pending autosave immediately', async () => {
    mockModelJson = baseModelJson();
    updateModel.mockResolvedValue({ data: { row_version: 2 }, error: null });
    await renderAndLoad();

    fireEvent.click(screen.getByText('Dirty model'));
    // Well short of the 2.5s debounce — only the tab switch should trigger
    // this save.
    fireEvent.click(screen.getByRole('tab', { name: 'Overview' }));
    await flushMicrotasks();
    expect(updateModel).toHaveBeenCalledTimes(1);
  });

  test('the manual "Save now" button still works and updates the chip on success', async () => {
    mockModelJson = baseModelJson();
    updateModel.mockResolvedValue({ data: { row_version: 2 }, error: null });
    await renderAndLoad();

    fireEvent.click(screen.getByText('Dirty model'));
    fireEvent.click(screen.getByText('Save now'));
    expect(screen.getByText('Saving…')).toBeTruthy();
    await flushMicrotasks();
    expect(updateModel).toHaveBeenCalledTimes(1);
    expect(screen.getByText(/^Saved/)).toBeTruthy();
  });
});
