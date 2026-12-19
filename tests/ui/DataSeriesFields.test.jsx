import { describe, test, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';
import { useState } from 'react';
import DataSeriesFields from '../../src/ui/shared/DataSeriesFields.jsx';
import DataPointsEditor from '../../src/ui/shared/DataPointsEditor.jsx';
import { ThemeProvider } from '../../src/ui/shared/ThemeContext.jsx';
import { digestPoints } from '../../src/engine/dataSeries.js';

afterEach(cleanup);

function Harness({ initial, onPatch }) {
  const [record, setRecord] = useState(initial);
  return <ThemeProvider><DataSeriesFields record={record} onChange={p => { onPatch(p); setRecord(r => ({ ...r, ...p })); }} /></ThemeProvider>;
}

describe('DataSeriesFields', () => {
  test('naming a series shows how to read it in an equation', () => {
    const patches = [];
    render(<Harness initial={{ id: 'e' }} onPatch={p => patches.push(p)} />);
    fireEvent.change(screen.getByLabelText('Series name'), { target: { value: 'cap_unit_rate' } });
    expect(patches).toEqual([{ seriesName: 'cap_unit_rate' }]);
    expect(screen.getByText('DATA(cap_unit_rate)')).toBeTruthy();
  });

  test('a name a formula cannot write is called out', () => {
    render(<Harness initial={{ id: 'e', seriesName: 'unit rate' }} onPatch={() => {}} />);
    expect(screen.getByText(/Use letters, digits and underscores/)).toBeTruthy();
  });

  test('between, schedule and unit patch the record, and the default removes the field', () => {
    const patches = [];
    render(<Harness initial={{ id: 'e', seriesName: 's', between: 'step' }} onPatch={p => patches.push(p)} />);
    fireEvent.change(screen.getByLabelText('Between points'), { target: { value: 'linear' } });
    fireEvent.change(screen.getByLabelText('Expected update'), { target: { value: 'quarterly' } });
    fireEvent.change(screen.getByLabelText('Series unit'), { target: { value: 'p/kWh' } });
    fireEvent.change(screen.getByLabelText('Data as of'), { target: { value: '2026-10-01' } });
    expect(patches).toEqual([{ between: undefined }, { expectedUpdate: 'quarterly' }, { unit: 'p/kWh' }, { asOf: '2026-10-01' }]);
    expect(screen.getByText(/Next update due 2027-01-01/)).toBeTruthy();
  });
});

describe('DataPointsEditor provenance', () => {
  const pts = [{ time: 0, value: 1 }, { time: 1, value: 2 }];
  test('says where the numbers came from, and when they were edited since', () => {
    const provenance = { from: 'xlsx', fileName: 'cap.xlsx', sheet: 'Rates', column: 'DD', rows: 2, importedAt: '2026-10-31T12:00:00.000Z', digest: digestPoints(pts) };
    const { rerender } = render(<ThemeProvider><DataPointsEditor points={pts} onChange={() => {}} provenance={provenance} /></ThemeProvider>);
    expect(screen.getByText('cap.xlsx')).toBeTruthy();
    expect(screen.getByText(/sheet Rates, column DD, 2 rows, 2026-10-31/)).toBeTruthy();
    expect(screen.queryByText(/Edited since the import/)).toBeNull();
    rerender(<ThemeProvider><DataPointsEditor points={[{ time: 0, value: 9 }, pts[1]]} onChange={() => {}} provenance={provenance} /></ThemeProvider>);
    expect(screen.getByText(/Edited since the import/)).toBeTruthy();
  });

  test('an import hands the record its provenance and the date of the newest point', async () => {
    const onChange = vi.fn();
    const { container } = render(<ThemeProvider><DataPointsEditor points={[]} onChange={onChange} experimentDefaults={{ startDate: '2024-01-01', timeUnit: 'months', stopTime: 23 }} /></ThemeProvider>);
    fireEvent.change(container.querySelector('input[type="file"]'), { target: { files: [new File(['Month,Rate\n2024-01-01,10\n2024-02-01,12\n2024-03-01,15'], 'C:\\work\\rates.csv', { type: 'text/csv' })] } });
    fireEvent.click(await screen.findByRole('button', { name: 'Import 3 points' }));
    await waitFor(() => expect(onChange).toHaveBeenCalled());
    const [points, meta] = onChange.mock.calls[0];
    expect(points).toHaveLength(3);
    expect(meta.import).toMatchObject({ from: 'csv', fileName: 'C:\\work\\rates.csv'.split('\\').pop(), column: 'Rate', rows: 3, digest: digestPoints(points) });
    expect(JSON.stringify(meta)).not.toContain('work');
    expect(meta.asOf).toBe('2024-03-01');
  });
});
