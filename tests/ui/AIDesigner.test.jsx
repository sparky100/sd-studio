import { describe, test, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';

vi.mock('../../src/llm/apiClient.js', () => ({ callLLM: vi.fn(), callModelBuilder: vi.fn() }));
vi.mock('../../src/ui/visual-designer/VisualDesigner.jsx', () => ({ default: () => <div>diagram</div> }));

import AIDesigner from '../../src/ui/ai-designer/AIDesigner.jsx';
import { callLLM, callModelBuilder } from '../../src/llm/apiClient.js';

const empty = { id: 'm1', name: 'Untitled', stocks: [], flows: [], auxiliaries: [], constants: [] };
const good = {
  name: 'Growth', stocks: [{ id: 's1', name: 'pop', units: 'people', initialEquation: '100' }],
  flows: [{ id: 'f1', name: 'births', units: 'people/year', equation: 'pop * rate', sourceStockId: null, destStockId: 's1' }],
  auxiliaries: [{ id: 'a1', name: 'density', equation: 'pop / 10' }],
  constants: [{ id: 'c1', name: 'rate', value: 0.1 }],
  experimentDefaults: { startTime: 0, stopTime: 5, dt: 1, outputVariables: ['s1'] },
  parameterGuesses: ['birth rate of 10% a year'],
};
const broken = { ...good, flows: [{ ...good.flows[0], equation: 'pop * missing_thing' }], parameterGuesses: [] };

function send(text) {
  fireEvent.change(screen.getByLabelText('Describe the system'), { target: { value: text } });
  fireEvent.keyDown(screen.getByLabelText('Describe the system'), { key: 'Enter' });
}

beforeEach(() => { localStorage.clear(); vi.clearAllMocks(); });
afterEach(cleanup);

describe('AIDesigner (Describe)', () => {
  test('shows every kind in the preview, the quick test run, and the guesses with a save option', async () => {
    callModelBuilder.mockResolvedValueOnce(JSON.stringify(good));
    const onChange = vi.fn();
    render(<AIDesigner model={empty} onChange={onChange} />);
    send('a growing population');
    // The comprehensive diff counts the four variables plus their generated causal links.
    expect((await screen.findByTestId('diff-summary')).textContent).toBe('New model: 7 elements');
    expect(screen.getByText('+ density')).toBeTruthy(); // auxiliaries were missing from the old preview
    expect(screen.getByTestId('test-run').textContent).toMatch(/no problems/);
    fireEvent.click(screen.getByRole('button', { name: /^Accept$/ }));
    const accepted = onChange.mock.calls[0][0];
    expect(accepted.assumptions.map(a => a.text)).toEqual(['birth rate of 10% a year']);
    expect(accepted).not.toHaveProperty('parameterGuesses');
  });

  test('self-correction edits the failed model, and a model that still fails is kept with its errors', async () => {
    callModelBuilder.mockResolvedValueOnce(JSON.stringify(broken)).mockResolvedValueOnce(JSON.stringify(broken));
    const onChange = vi.fn();
    render(<AIDesigner model={empty} onChange={onChange} />);
    send('a growing population');
    expect((await screen.findByTestId('candidate-errors')).textContent).toMatch(/missing_thing/);
    const correction = callModelBuilder.mock.calls[1][0];
    expect(correction).toContain('Current model (edit this)');
    expect(correction).toContain('pop * missing_thing'); // the AI sees what it wrote
    expect(screen.getByRole('button', { name: 'Copy errors' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Accept anyway/ }));
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  test('a short Interview handoff uses full formulation instead of the targeted-edit planner', async () => {
    const source = { ...good, id: 'interview', parameterGuesses: [] };
    callModelBuilder.mockResolvedValueOnce(JSON.stringify({ ...good, parameterGuesses: [] }));
    render(<AIDesigner
      model={source}
      onChange={() => {}}
      pendingPrompt={{ id: 14, display: 'Fill in equations', prompt: 'Fill in missing equations' }}
    />);
    await waitFor(() => expect(callModelBuilder).toHaveBeenCalledTimes(1));
    expect(callLLM).not.toHaveBeenCalled();
    expect(callModelBuilder.mock.calls[0][0]).toContain('Fill in missing equations');
    expect(await screen.findByTestId('diff-summary')).toBeTruthy();
  });

  test('a Shift+Enter keeps typing; the chat survives remounting', async () => {
    callModelBuilder.mockResolvedValueOnce(JSON.stringify({ clarifyingQuestion: 'What system?' }));
    const { unmount } = render(<AIDesigner model={empty} onChange={() => {}} />);
    const box = screen.getByLabelText('Describe the system');
    fireEvent.change(box, { target: { value: 'line one' } });
    fireEvent.keyDown(box, { key: 'Enter', shiftKey: true });
    expect(callModelBuilder).not.toHaveBeenCalled();
    send('hello');
    await screen.findByText('What system?');
    unmount();
    render(<AIDesigner model={empty} onChange={() => {}} />);
    expect(screen.getByText('What system?')).toBeTruthy();
  });

  test('offers the Interview to someone still exploring', () => {
    const onSwitchMode = vi.fn();
    render(<AIDesigner model={empty} onChange={() => {}} onSwitchMode={onSwitchMode} />);
    fireEvent.click(screen.getByRole('button', { name: 'Interview' }));
    expect(onSwitchMode).toHaveBeenCalledWith('interview');
  });

  test('sends a hand-off prompt once, showing the short version in the chat', async () => {
    callModelBuilder.mockResolvedValueOnce(JSON.stringify(good));
    render(<AIDesigner model={empty} onChange={() => {}} pendingPrompt={{ id: 1, display: 'Fill in the equations', prompt: 'LONG PROMPT' }} />);
    await waitFor(() => expect(callModelBuilder).toHaveBeenCalled());
    expect(callModelBuilder.mock.calls[0][0]).toContain('LONG PROMPT');
    expect(screen.getByText('Fill in the equations')).toBeTruthy();
  });
});

describe('AIDesigner — summary of an existing model', () => {
  const existing = {
    ...good, id: 'm2', name: 'UK Electricity System',
    description: `A switchable model of the UK electricity system. ${'It has a lot to say. '.repeat(20)}v2: fixed three issues. v3: added gas capex.`,
  };

  test('opens with a compact card, not a wall of text: name, short description, counts that expand', () => {
    render(<AIDesigner model={existing} onChange={() => {}} />);
    const card = screen.getByTestId('model-summary-card');
    expect(card.textContent).toMatch(/UK Electricity System/);
    expect(card.textContent).not.toMatch(/v3: added gas capex/); // clamped
    expect(card.textContent).not.toMatch(/This model currently has/);
    fireEvent.click(screen.getByRole('button', { name: 'Show full description' }));
    const paragraphs = [...card.querySelectorAll('p')].map(p => p.textContent);
    expect(paragraphs.at(-1)).toBe('v3: added gas capex.'); // version notes on their own lines
    fireEvent.click(screen.getByRole('button', { name: '1 stock' }));
    expect(screen.getByTestId('model-summary-list').textContent).toBe('pop (people)');
    fireEvent.click(screen.getByRole('button', { name: '1 constant' }));
    expect(screen.getByTestId('model-summary-list').textContent).toBe('rate = 0.1');
  });

  test('the card is not sent to the AI as chat history (the prompt already has the model)', async () => {
    callModelBuilder.mockResolvedValueOnce(JSON.stringify({ clarifyingQuestion: 'Which part?' }));
    render(<AIDesigner model={existing} onChange={() => {}} />);
    send('add storage');
    await screen.findByText('Which part?');
    const prompt = callModelBuilder.mock.calls[0][0];
    expect(prompt).not.toMatch(/This model currently has/);
    expect(prompt).not.toMatch(/^assistant: $/m);
  });

  test('a chat saved with the old text summary shows the card instead', () => {
    localStorage.setItem('sd.describeChat.m2', JSON.stringify([
      { role: 'assistant', content: 'This model currently has:\nModel: UK Electricity System\nStocks: pop (people)\n\nHow would you like to enhance it?' },
    ]));
    render(<AIDesigner model={existing} onChange={() => {}} />);
    expect(screen.getByTestId('model-summary-card')).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/This model currently has/);
  });
});


test('Describe previews the proposed loop name and saves it on acceptance',async()=>{
 callModelBuilder.mockResolvedValueOnce(JSON.stringify({...good,loopNameChanges:[{path:['pop','births'],name:'Population growth'}]}));
 const onChange=vi.fn();
 render(<AIDesigner model={empty} onChange={onChange}/>);
 send('a growing population with its key loop named');
 expect(await screen.findByText('Add: Population growth')).toBeTruthy();
 fireEvent.click(screen.getByRole('button',{name:/^Accept$/}));
 expect(Object.values(onChange.mock.calls[0][0].loopNames)).toContain('Population growth');
 expect(onChange.mock.calls[0][0]).not.toHaveProperty('loopNameChanges');
});
