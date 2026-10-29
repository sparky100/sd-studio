import React from 'react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import DtAssessment from '../../src/ui/execute/DtAssessment.jsx';
import { downloadText } from '../../src/ui/shared/downloadText.js';

vi.mock('../../src/ui/shared/downloadText.js', () => ({ downloadText: vi.fn() }));
let worker;
beforeEach(() => {
  vi.stubGlobal('Worker', class {
    constructor() { worker = this; }
    postMessage = vi.fn();
    terminate = vi.fn();
  });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.clearAllMocks(); });
const model = { name: 'Supplier', stocks: [], flows: [{ id: 'f', name: 'final_defaults_in' }], auxiliaries: [], experimentDefaults: { dt: .02 } };
const comparison = { coarseDt: .02, fineDt: .01, compared: true, acceptable: false, worstRelative: { variable: 'f[Default]', maxAbsolute: 15, scale: 100, time: .5 } };
const emit = data => act(() => worker.onmessage({ data }));

test('shows the latest worst percentage and output while the next refinement runs', () => {
  render(<DtAssessment model={model} onApply={vi.fn()} />);
  fireEvent.click(screen.getByRole('button', { name: 'Assess DT' }));
  expect(screen.getByText('Waiting for two completed runs to compare.')).toBeTruthy();
  emit({ type: 'PROGRESS', progress: { completed: 2, maximum: 5, comparison } });
  emit({ type: 'START', progress: { current: 3, completed: 2, maximum: 5, dt: .005 } });
  expect(screen.getByText('15.0%')).toBeTruthy();
  expect(screen.getByText(/final_defaults_in\[Default\]/)).toBeTruthy();
});

test('reports every pair, makes skipped comparisons explicit, and downloads the same results', () => {
  render(<DtAssessment model={model} onApply={vi.fn()} />);
  fireEvent.click(screen.getByRole('button', { name: 'Assess DT' }));
  emit({ type: 'RESULT', report: { status: 'inconclusive', reason: 'axes-differ', testedDts: [.02, .01, .005], comparisons: [comparison, { coarseDt: .01, fineDt: .005, compared: false, reason: 'axes-differ' }] } });
  const table = screen.getByRole('table', { name: 'DT comparisons' });
  expect(within(table).getByText('15.0%')).toBeTruthy();
  expect(within(table).getByText('final_defaults_in[Default]')).toBeTruthy();
  expect(within(table).getByText('Not compared')).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Apply suggested DT' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Download DT report' }));
  expect(downloadText).toHaveBeenCalledWith(expect.stringContaining('15.0% | final_defaults_in[Default] | 0.5'), 'Supplier-dt-assessment.md', 'text/markdown');
  expect(downloadText.mock.calls[0][0]).toContain('Not compared: Output timestamps do not align');
});

test('zero differences are displayed as zero and cancelled results cannot appear later', () => {
  render(<DtAssessment model={model} onApply={vi.fn()} />);
  fireEvent.click(screen.getByRole('button', { name: 'Assess DT' }));
  emit({ type: 'PROGRESS', progress: { completed: 2, maximum: 5, comparison: { ...comparison, worstRelative: { variable: 'f', maxAbsolute: 0, scale: 0 } } } });
  expect(screen.getByText('0.0%')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Cancel assessment' }));
  emit({ type: 'RESULT', report: { comparisons: [comparison] } });
  expect(screen.getByText('Assessment cancelled.')).toBeTruthy();
  expect(screen.queryByRole('table')).toBeNull();
});

test('model edits invalidate the assessment and its download', () => {
  const { rerender } = render(<DtAssessment model={model} onApply={vi.fn()} />);
  fireEvent.click(screen.getByRole('button', { name: 'Assess DT' }));
  emit({ type: 'RESULT', report: { status: 'converged', recommendedDt: .01, testedDts: [.02, .01], comparisons: [comparison] } });
  expect(screen.getByRole('button', { name: 'Download DT report' })).toBeTruthy();
  rerender(<DtAssessment model={{ ...model, name: 'Changed model' }} onApply={vi.fn()} />);
  expect(screen.queryByRole('button', { name: 'Download DT report' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Apply suggested DT' })).toBeNull();
});
