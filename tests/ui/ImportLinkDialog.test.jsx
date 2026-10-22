import { describe, test, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import ImportLinkDialog from '../../src/ui/library/ImportLinkDialog.jsx';

afterEach(() => { cleanup(); vi.clearAllMocks(); });

const model = { name: 'Bass v2', stocks: [{ id: 's' }], flows: [], auxiliaries: [], constants: [{ id: 'c' }] };

describe('ImportLinkDialog', () => {
  test('offers to update the model it came from, or save a copy', async () => {
    const onUpdate = vi.fn(() => Promise.resolve());
    const onSaveNew = vi.fn(() => Promise.resolve());
    render(<ImportLinkDialog model={model} targetId="m1" target={{ id: 'm1', name: 'Bass' }} onUpdate={onUpdate} onSaveNew={onSaveNew} onClose={vi.fn()} />);
    expect(screen.getByText('Bass v2')).toBeTruthy();
    expect(screen.getByText(/2 variables/)).toBeTruthy();
    expect(screen.getByText(/saves the current model as a version first/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Update “Bass”' }));
    await waitFor(() => expect(onUpdate).toHaveBeenCalledTimes(1));
    expect(onSaveNew).not.toHaveBeenCalled();
  });

  test('a view-only source saves a new model, and a failure is shown', async () => {
    const onSaveNew = vi.fn(() => Promise.reject(new Error('No connection')));
    render(<ImportLinkDialog model={model} errors={['Stock s: no equation']} targetId="m1" targetReason="readonly" onUpdate={vi.fn()} onSaveNew={onSaveNew} onClose={vi.fn()} />);
    expect(screen.getByText(/you can only view/)).toBeTruthy();
    expect(screen.getByText(/1 validation error/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Update/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Save to my models' }));
    expect(await screen.findByText('No connection')).toBeTruthy();
  });

  test('saving waits while the source model is looked up', () => {
    render(<ImportLinkDialog model={model} targetId="m1" checkingTarget onUpdate={vi.fn()} onSaveNew={vi.fn()} onClose={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'Save to my models' }).disabled).toBe(true);
  });
});
