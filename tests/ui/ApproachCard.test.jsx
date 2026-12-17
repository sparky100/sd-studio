import React from 'react';
import { describe, test, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';
import { buildModel } from '../../src/engine/index.js';
import { referenceModels } from '../../src/data/referenceModels.js';

// useSimulation drives a Web Worker, unavailable in jsdom: run the real
// engine in a microtask instead, so status goes running → complete.
vi.mock('../../src/ui/execute/useSimulation.js', () => ({
  useSimulation: () => {
    const [status, setStatus] = React.useState('idle');
    const [result, setResult] = React.useState(null);
    return {
      status, result, error: null, cancel: () => {},
      run: (snapshot, config) => {
        setStatus('running');
        Promise.resolve().then(() => { setResult(buildModel(snapshot, config).run()); setStatus('complete'); });
      },
    };
  },
}));

import ApproachCard from '../../src/ui/overview/ApproachCard.jsx';
import OverviewTab from '../../src/ui/overview/OverviewTab.jsx';

afterEach(() => { cleanup(); });

const ref = name => { const r = referenceModels.find(m => m.name === name); return { id: 'm', name, ...(r.model_json || r) }; };

const runningTotal = {
  id: 'm', name: 'Savings',
  stocks: [{ id: 's', name: 'savings', initialEquation: '0' }],
  flows: [{ id: 'f', name: 'deposits', equation: 'deposit', destStockId: 's' }],
  auxiliaries: [], constants: [{ id: 'c', name: 'deposit', value: 10 }], causalLinks: [],
  experimentDefaults: { stopTime: 10, dt: 1 },
};

describe('ApproachCard', () => {
  test('shows the verdict from structure, with reasons behind "Why?"', () => {
    render(<ApproachCard model={runningTotal} />);
    expect(screen.getByTestId('approach-verdict').textContent).toBe('A spreadsheet would do');
    expect(screen.getByText('From the model’s structure.')).toBeTruthy();
    expect(screen.queryByTestId('approach-reasons')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Why?' }));
    expect(screen.getByTestId('approach-reasons').textContent).toMatch(/No variable feeds back/);
  });

  test('"Check a run too" adds the run’s behaviour', async () => {
    render(<ApproachCard model={ref('Predator-Prey (Lotka-Volterra)')} />);
    expect(screen.getByTestId('approach-verdict').textContent).toBe('Loop is the better fit');
    fireEvent.click(screen.getByRole('button', { name: 'Check a run too' }));
    await waitFor(() => expect(screen.getByText('From the model’s structure and a run.')).toBeTruthy());
    expect(screen.getByTestId('approach-reasons').textContent).toMatch(/change direction during the run/);
    expect(screen.queryByRole('button', { name: 'Check a run too' })).toBeNull();
  });

  test('an edit after the run goes back to the structural verdict', async () => {
    const m = ref('Predator-Prey (Lotka-Volterra)');
    const { rerender } = render(<ApproachCard model={m} />);
    fireEvent.click(screen.getByRole('button', { name: 'Check a run too' }));
    await waitFor(() => expect(screen.getByText('From the model’s structure and a run.')).toBeTruthy());
    rerender(<ApproachCard model={{ ...m, name: 'Edited' }} />);
    expect(screen.getByText('From the model’s structure.')).toBeTruthy();
  });

  test('Overview shows the card for a model with content, not for an empty one', () => {
    render(<OverviewTab model={runningTotal} onChange={vi.fn()} />);
    // The card sits in a fold at the bottom of the assessment, closed at first.
    expect(screen.queryByTestId('approach-card')).toBeNull();
    fireEvent.click(screen.getByTestId('approach-fold').querySelector('button'));
    expect(screen.getByTestId('assessment-card').contains(screen.getByTestId('approach-card'))).toBe(true);
    expect(screen.queryByText('Excel or Loop?')).toBeNull();
    expect(screen.queryByText('How this model holds up')).toBeNull();
    cleanup();
    render(<OverviewTab model={{ id: 'e', name: 'Empty' }} onChange={vi.fn()} />);
    expect(screen.queryByTestId('approach-card')).toBeNull();
  });
});
