import { describe, test, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import ConfirmDeleteDialog from '../../src/ui/shared/ConfirmDeleteDialog.jsx';

afterEach(cleanup);

const items = [{ id: 'a1', kind: 'auxiliary', name: 'rate', breaking: [{ kind: 'flow', id: 'f1', name: 'outflow' }] }];
const summary = { causalLinks: 0, referenceModes: 0, goals: 0, tableFunctions: 0, flows: 0, backingLinks: 0, ghosts: 0 };

describe('ConfirmDeleteDialog', () => {
  test('confirm button only calls onConfirm once even if clicked twice before the dialog unmounts', () => {
    // Regression: nothing disabled the confirm button after the first
    // click, so two fast clicks landing before the parent re-renders (and
    // this dialog unmounts) could fire onConfirm twice — e.g. pushing two
    // entries onto the undo stack for one accidental extra click. onClose
    // here deliberately does NOT unmount the dialog, to reproduce the
    // window where both clicks land on a still-live button.
    const onConfirm = vi.fn();
    const onClose = vi.fn();
    render(<ConfirmDeleteDialog items={items} summary={summary} onConfirm={onConfirm} onClose={onClose} />);
    const btn = screen.getByRole('button', { name: 'Delete anyway' });
    fireEvent.click(btn);
    fireEvent.click(btn);
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1); // the whole handler is guarded, not just onConfirm
  });

  test('lists a flow-connection cascade entry when the summary includes one', () => {
    render(<ConfirmDeleteDialog items={[]} summary={{ ...summary, flows: 2 }} onConfirm={() => {}} onClose={() => {}} />);
    expect(screen.getByText(/2 flow connections/)).toBeTruthy();
  });

  test('breaking-reference warning notes that downstream dependents are affected too, even though unlisted', () => {
    render(<ConfirmDeleteDialog items={items} summary={summary} onConfirm={() => {}} onClose={() => {}} />);
    expect(screen.getByText(/depends on those equations will compute wrong results/)).toBeTruthy();
  });
});
