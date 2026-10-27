// Phase 6 Batch 4: exercise Describe's actual targeted-edit planner,
// safe full-model fallback, and single-use Interview handoff.
import { describe, test, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';

vi.mock('../../src/llm/apiClient.js', () => ({ callLLM: vi.fn(), callModelBuilder: vi.fn() }));
vi.mock('../../src/ui/visual-designer/VisualDesigner.jsx', () => ({ default: () => <div>diagram</div> }));

import AIDesigner from '../../src/ui/ai-designer/AIDesigner.jsx';
import { callLLM, callModelBuilder } from '../../src/llm/apiClient.js';

const source = () => ({
  id: 'batch4', name: 'Customer growth',
  stocks: [{ id: 's1', name: 'customers', initialEquation: '100', units: 'people' }],
  flows: [{ id: 'f1', name: 'arrivals', equation: 'customers * rate', units: 'people/year', sourceStockId: null, destStockId: 's1' }],
  auxiliaries: [],
  constants: [{ id: 'c1', name: 'rate', value: 0.1, units: '1/year' }],
  causalLinks: [], subscriptRanges: [], tableFunctions: [], subModels: [],
  assumptions: [{ id: 'as1', text: 'Provisional demand forecast' }],
  evidence: [{ id: 'ev1', description: 'Customer figures' }],
  referenceModes: [], backingLinks: [], openQuestions: [], outputGroups: [], tests: [],
  experimentDefaults: { startTime: 0, stopTime: 5, dt: 0.25, timeUnit: 'year', integrationMethod: 'euler', outputVariables: ['s1'] },
});
const plan = operations => JSON.stringify({ mode: 'operations', operations });
const submit = text => {
  fireEvent.change(screen.getByLabelText('Describe the system'), { target: { value: text } });
  fireEvent.click(screen.getByRole('button', { name: 'Send' }));
};
beforeEach(() => { localStorage.clear(); vi.clearAllMocks(); });
afterEach(cleanup);

describe('Phase 6 Batch 4: targeted edits and handoff workflow', () => {
  test('targeted update remains a preview until Accept, and retains original evidence', async () => {
    const model = source(), snapshot = structuredClone(model);
    callLLM.mockResolvedValueOnce(plan([{ op: 'update', name: 'rate', value: 0.2 }]));
    const onChange = vi.fn();
    render(<AIDesigner model={model} onChange={onChange} />);
    submit('Change rate to 0.2');
    expect((await screen.findByTestId('diff-summary')).textContent).toMatch(/changed/);
    expect(screen.getByText('~ rate')).toBeTruthy();
    expect(onChange).not.toHaveBeenCalled();
    expect(callModelBuilder).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Accept' }));
    expect(onChange).toHaveBeenCalledTimes(1);
    const accepted = onChange.mock.calls[0][0];
    expect(accepted.constants.find(c => c.id === 'c1').value).toBe(0.2);
    expect(accepted.evidence).toEqual(model.evidence);
    expect(accepted.assumptions).toEqual(model.assumptions);
    expect(model).toEqual(snapshot);
  });

  test('rejecting a targeted edit does not alter the source model', async () => {
    const model = source(), snapshot = structuredClone(model);
    callLLM.mockResolvedValueOnce(plan([{ op: 'update', name: 'rate', value: 0.2 }]));
    const onChange = vi.fn();
    render(<AIDesigner model={model} onChange={onChange} />);
    submit('Change rate to 0.2');
    await screen.findByTestId('diff-summary');
    fireEvent.click(screen.getByRole('button', { name: 'Reject' }));
    expect(onChange).not.toHaveBeenCalled();
    expect(model).toEqual(snapshot);
    expect(screen.queryByTestId('diff-summary')).toBeNull();
  });

  test('unsupported edit plan triggers full-model fallback, with an explicit preview', async () => {
    const model = source();
    callLLM.mockResolvedValueOnce(plan([{ op: 'update', name: 'rate', value: 0.2, subModel: 'Other' }]));
    callModelBuilder.mockResolvedValueOnce(JSON.stringify({ ...model, constants: [{ ...model.constants[0], value: 0.3 }] }));
    const onChange = vi.fn();
    render(<AIDesigner model={model} onChange={onChange} />);
    submit('Reorganise model grouping');
    await screen.findByTestId('diff-summary');
    expect(callLLM).toHaveBeenCalledTimes(1);
    expect(callModelBuilder).toHaveBeenCalledTimes(1);
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Accept' }));
    expect(onChange.mock.calls[0][0].constants[0].value).toBe(0.3);
  });

  test('operation that introduces a validation error falls back to the full model builder', async () => {
    const model = source();
    callLLM.mockResolvedValueOnce(plan([{ op: 'update', name: 'arrivals', equation: 'customers * unknown_rate' }]));
    callModelBuilder.mockResolvedValueOnce(JSON.stringify({ ...model, constants: [{ ...model.constants[0], value: 0.25 }] }));
    render(<AIDesigner model={model} onChange={vi.fn()} />);
    submit('Change arrivals calculation');
    await screen.findByTestId('diff-summary');
    expect(callLLM).toHaveBeenCalledTimes(1);
    expect(callModelBuilder).toHaveBeenCalledTimes(1);
    expect(screen.getByText('~ rate')).toBeTruthy();
  });

  test('a second submission cannot launch while a model request is pending', async () => {
    const model = source();
    let finish;
    callLLM.mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
    const onChange = vi.fn();
    render(<AIDesigner model={model} onChange={onChange} />);
    submit('Change rate to 0.2');
    expect(callLLM).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: 'Send' }).disabled).toBe(true);
    fireEvent.submit(screen.getByRole('button', { name: 'Send' }).closest('form'));
    expect(callLLM).toHaveBeenCalledTimes(1);
    finish(plan([{ op: 'update', name: 'rate', value: 0.2 }]));
    await screen.findByTestId('diff-summary');
    expect(callLLM).toHaveBeenCalledTimes(1);
    expect(onChange).not.toHaveBeenCalled();
  });

  test('a single Interview handoff id runs exactly once across rerenders', async () => {
    const model = source();
    const handoff = { id: 42, display: 'Fill in equations', prompt: 'Interview transcript: build a complete model' };
    callModelBuilder.mockResolvedValueOnce(JSON.stringify(model));
    const onChange = vi.fn();
    const ui = render(<AIDesigner model={model} onChange={onChange} pendingPrompt={handoff} />);
    await screen.findByTestId('diff-summary');
    ui.rerender(<AIDesigner model={model} onChange={onChange} pendingPrompt={{ ...handoff }} />);
    await waitFor(() => expect(callModelBuilder).toHaveBeenCalledTimes(1));
    expect(callLLM).not.toHaveBeenCalled();
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByText('Fill in equations')).toBeTruthy();
  });
});
