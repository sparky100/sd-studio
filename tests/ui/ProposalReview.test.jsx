// The owner's review of a proposal (src/ui/execute/ProposalReview.jsx). The
// engine run and the database are mocked; row security and the decision
// function are checked in supabase/tests/model_comments_rls/run_proposals.py.
import { describe, test, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';

const sim = vi.hoisted(() => ({ results: null, status: 'complete', error: null }));
vi.mock('../../src/ui/execute/useBatchSimulation.js', () => ({
  useBatchSimulation: () => ({ run: vi.fn(), status: sim.status, results: sim.results, progress: 0, error: sim.error }),
}));
vi.mock('../../src/db/proposals.js', async () => {
  const actual = await vi.importActual('../../src/db/proposals.js');
  return { ...actual, decideProposal: vi.fn(async () => ({ data: {}, error: null })) };
});

import ProposalReview from '../../src/ui/execute/ProposalReview.jsx';
import { decideProposal } from '../../src/db/proposals.js';

const model = {
  stocks: [{ id: 's1', name: 'Cash', initialEquation: '100' }],
  flows: [], auxiliaries: [],
  constants: [{ id: 'c1', name: 'Collateral', value: 0.15 }],
  goals: [{ id: 'g1', label: 'Stay solvent', variableId: 's1', metric: 'stock final value', operator: '>', target: 50 }],
  experimentDefaults: { stopTime: 10, dt: 1, outputVariables: ['s1'] },
};
const series = v => ({ timeAxis: [0, 1], timeSeries: { s1: [100, v] } });
const proposal = o => ({
  id: 'p1', model_id: 'm1', name: 'Higher collateral', overrides: { c1: 0.2 }, description: 'ICE asks 20% in stress',
  proposed_by: 'other', proposed_by_email: 'dana@x.test', proposal_status: 'open', base_row_version: 4, decision_note: null, ...o,
});

function renderReview(over = {}) {
  const props = { model, proposal: proposal(), userId: 'me', rowVersion: 4, onAdopt: vi.fn(async () => ({ error: null })), onDecided: vi.fn(), onClose: vi.fn(), onCompare: vi.fn(), ...over };
  render(<ProposalReview {...props} />);
  return props;
}

beforeEach(() => {
  sim.status = 'complete'; sim.error = null;
  sim.results = [{ label: 'Current', result: series(80) }, { label: 'With proposal', result: series(30) }];
  vi.clearAllMocks();
});
afterEach(cleanup);

describe('ProposalReview', () => {
  test('shows the reason, the changed value, and the outputs before and after', () => {
    renderReview();
    expect(screen.getByText('ICE asks 20% in stress')).toBeTruthy();
    const changes = screen.getByTestId('proposal-changes').textContent;
    expect(changes).toContain('Collateral');
    expect(changes).toContain('0.15');
    expect(changes).toContain('0.2');
    const outputs = screen.getByTestId('proposal-outputs').textContent;
    expect(outputs).toContain('Cash');
    expect(outputs).toContain('80');
    expect(outputs).toContain('30');
  });

  test('says when a goal changes its answer, and when none does', () => {
    renderReview();
    expect(screen.getByTestId('proposal-goals').textContent).toContain('1 of 1 goal changes its answer.');
    expect(screen.getByTestId('proposal-goals').textContent).toContain('Stay solvent: met now, not met with the proposal');
    cleanup();
    sim.results = [{ label: 'Current', result: series(80) }, { label: 'With proposal', result: series(90) }];
    renderReview();
    expect(screen.getByTestId('proposal-goals').textContent).toContain('No goal changes its answer.');
  });

  test('flags a proposal written against an earlier version, and values that no longer exist', () => {
    renderReview({ rowVersion: 7, proposal: proposal({ overrides: { c1: 0.2, gone: 1 } }) });
    expect(screen.getByText(/saved since this was proposed/)).toBeTruthy();
    expect(screen.getByText(/refer to a variable that no longer exists/)).toBeTruthy();
  });

  test('adopting saves the model first, then records the decision with the note', async () => {
    const order = [];
    const props = renderReview({ onAdopt: vi.fn(async () => { order.push('save'); return { error: null }; }) });
    decideProposal.mockImplementationOnce(async () => { order.push('decide'); return { data: {}, error: null }; });
    fireEvent.change(screen.getByLabelText('Decision note'), { target: { value: 'Agreed, thanks' } });
    fireEvent.click(screen.getByRole('button', { name: 'Adopt 1 change' }));
    await waitFor(() => expect(props.onDecided).toHaveBeenCalled());
    expect(order).toEqual(['save', 'decide']);
    const [adoptedModel, label] = props.onAdopt.mock.calls[0];
    expect(adoptedModel.constants[0].value).toBe(0.2);
    expect(label).toContain('Higher collateral');
    expect(decideProposal).toHaveBeenCalledWith('p1', 'adopted', 'Agreed, thanks');
  });

  test('a failed save leaves the proposal open and does not record a decision', async () => {
    const props = renderReview({ onAdopt: vi.fn(async () => ({ error: 'The model was saved by someone else' })) });
    fireEvent.click(screen.getByRole('button', { name: 'Adopt 1 change' }));
    expect((await screen.findByRole('alert')).textContent).toContain('saved by someone else');
    expect(decideProposal).not.toHaveBeenCalled();
    expect(props.onDecided).not.toHaveBeenCalled();
  });

  test('if recording fails after the save, it says so and that adopting again is safe', async () => {
    decideProposal.mockResolvedValueOnce({ data: null, error: new Error('network') });
    const props = renderReview();
    fireEvent.click(screen.getByRole('button', { name: 'Adopt 1 change' }));
    expect((await screen.findByRole('alert')).textContent).toContain('saved in the model');
    expect(props.onDecided).not.toHaveBeenCalled();
  });

  test('declining records the decision without touching the model', async () => {
    const props = renderReview();
    fireEvent.change(screen.getByLabelText('Decision note'), { target: { value: 'Not for this cycle' } });
    fireEvent.click(screen.getByRole('button', { name: 'Decline' }));
    await waitFor(() => expect(props.onDecided).toHaveBeenCalled());
    expect(decideProposal).toHaveBeenCalledWith('p1', 'declined', 'Not for this cycle');
    expect(props.onAdopt).not.toHaveBeenCalled();
  });

  test('cannot adopt a proposal that changes nothing', () => {
    renderReview({ proposal: proposal({ overrides: { c1: 0.15 } }) });
    expect(screen.getByText(/every proposed value already matches/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Adopt 0 changes' }).disabled).toBe(true);
  });

  test('a decided proposal shows the outcome and offers no decision', () => {
    renderReview({ proposal: proposal({ proposal_status: 'declined', decision_note: 'not now' }) });
    expect(screen.getByText('Declined: not now')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Decline' })).toBeNull();
  });

  test('offers to show both runs side by side', () => {
    const props = renderReview();
    fireEvent.click(screen.getByRole('button', { name: 'Show both runs side by side' }));
    expect(props.onCompare).toHaveBeenCalled();
  });
});
