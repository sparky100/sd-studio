import { describe, test, expect, vi, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';
import DataPointsEditor from '../../src/ui/shared/DataPointsEditor.jsx';
import { ThemeProvider } from '../../src/ui/shared/ThemeContext.jsx';

afterEach(cleanup);

const monthly = { startDate: '2024-01-01', timeUnit: 'months', stopTime: 23 };

function setup(experimentDefaults = monthly) {
  const onChange = vi.fn();
  const { container } = render(
    <ThemeProvider><DataPointsEditor points={[]} onChange={onChange} experimentDefaults={experimentDefaults} /></ThemeProvider>,
  );
  const input = container.querySelector('input[type="file"]');
  return { onChange, input };
}

function pick(input, file) {
  fireEvent.change(input, { target: { files: [file] } });
}

describe('DataPointsEditor import', () => {
  test('the file picker accepts CSV and Excel', () => {
    const { input } = setup();
    expect(input.getAttribute('accept')).toContain('.xlsx');
    expect(input.getAttribute('accept')).toContain('.csv');
    expect(screen.getByText('Import CSV / Excel')).toBeTruthy();
  });

  test('a plain two-column CSV still imports, after a confirm step', async () => {
    const { onChange, input } = setup({});
    pick(input, new File(['time,value\n0,1\n1,2\n2,5'], 'plain.csv', { type: 'text/csv' }));
    const btn = await screen.findByRole('button', { name: 'Import 3 points' });
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.click(btn);
    expect(onChange).toHaveBeenCalledWith(
      [{ time: 0, value: 1 }, { time: 1, value: 2 }, { time: 2, value: 5 }],
      expect.objectContaining({ import: expect.objectContaining({ from: 'csv', rows: 3, digest: expect.stringMatching(/^sha256:[0-9a-f]{64}$/) }) }),
    );
  });

  test('a dated CSV converts dates to model time', async () => {
    const { onChange, input } = setup();
    pick(input, new File(['Month,Subs\n2024-01-01,10\n2024-07-01,40'], 'd.csv'));
    fireEvent.click(await screen.findByRole('button', { name: 'Import 2 points' }));
    const pts = onChange.mock.calls[0][0];
    expect(pts[0]).toEqual({ time: 0, value: 10 });
    expect(pts[1].time).toBeCloseTo(182 / 30.4368, 3);
  });

  test('a dated CSV on a model with no start date explains what to set', async () => {
    const { onChange, input } = setup({});
    pick(input, new File(['Month,Subs\n2024-01-01,10\n2024-07-01,40'], 'd.csv'));
    expect(await screen.findByText(/Start date and a Time unit/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Import' }).disabled).toBe(true);
    expect(onChange).not.toHaveBeenCalled();
  });

  test('an .xlsx opens on the first sheet with data, lets you change the value column, and imports', async () => {
    const buf = readFileSync(resolve(process.cwd(), 'public/samples/streaming-subscribers.xlsx'));
    const file = new File([buf], 'streaming-subscribers.xlsx');
    const { onChange, input } = setup();
    pick(input, file);
    const sheet = await screen.findByLabelText('Sheet');
    expect(sheet.options[sheet.selectedIndex].text).toBe('Monthly data');
    expect(screen.getByLabelText('Time column').selectedOptions[0].text).toMatch(/Month/);
    expect(screen.getByLabelText('Value column').selectedOptions[0].text).toMatch(/Subscribers/);
    const valueSel = screen.getByLabelText('Value column');
    const canc = [...valueSel.options].find(o => /Cancellations/.test(o.text));
    fireEvent.change(valueSel, { target: { value: canc.value } });
    fireEvent.click(await screen.findByRole('button', { name: 'Import 24 points' }));
    const pts = onChange.mock.calls[0][0];
    expect(pts).toHaveLength(24);
    expect(pts[0]).toEqual({ time: 0, value: 25 });
    expect(await screen.findByText('Imported 24 points.')).toBeTruthy();
  });

  test('a file that is not a workbook says so', async () => {
    const { onChange, input } = setup();
    pick(input, new File(['not a zip'], 'broken.xlsx'));
    await waitFor(() => expect(screen.getByText(/Could not read this Excel file/)).toBeTruthy());
    expect(onChange).not.toHaveBeenCalled();
  });

  test('Cancel closes the step without importing', async () => {
    const { onChange, input } = setup({});
    pick(input, new File(['0,1\n1,2'], 'p.csv'));
    fireEvent.click(await screen.findByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('group', { name: 'Import data' })).toBeNull();
    expect(onChange).not.toHaveBeenCalled();
  });
});
