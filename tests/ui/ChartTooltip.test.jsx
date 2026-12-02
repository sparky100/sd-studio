import { describe, test, expect, afterEach } from 'vitest';
import { render, cleanup } from '@testing-library/react';
import ChartTooltip, { buildTooltipRows, truncateLabel, dataHeightFraction } from '../../src/ui/shared/charts/ChartTooltip.jsx';

afterEach(cleanup);

const colors = { background: '#fff', border: '#ccc', text: '#000', muted: '#666' };

// The reported tile: "Waiting time (year)" with four scenario comparisons.
const payload = [
  { dataKey: 'wait', name: 'Waiting time', value: 0.32, color: 'blue' },
  { dataKey: 'cmp_a_wait', name: 'Waiting time (A bigger grant with more funding)', value: 0.39, color: 'red' },
  { dataKey: 'cmp_b_wait', name: 'Waiting time (A bigger grant, the same pot)', value: 0.44, color: 'green' },
  { dataKey: 'cmp_c_wait', name: 'Waiting time (Train more teams)', value: 0.3, color: 'pink' },
];
const unitByKey = { wait: 'year', cmp_a_wait: 'year', cmp_b_wait: 'year', cmp_c_wait: 'year' };
const tooltipLabelByKey = {
  wait: 'This run',
  cmp_a_wait: 'A bigger grant with more funding',
  cmp_b_wait: 'A bigger grant, the same pot',
  cmp_c_wait: 'Train more teams',
};

describe('buildTooltipRows', () => {
  test('shared unit goes to the header and is dropped from each value', () => {
    const { unit, rows } = buildTooltipRows(payload, { unitByKey, tooltipLabelByKey });
    expect(unit).toBe('year');
    expect(rows.map(r => r.text)).toEqual(['0.44', '0.39', '0.32', '0.30']);
  });

  test('uses the short tooltip label, not the repeated variable name', () => {
    const { rows } = buildTooltipRows(payload, { unitByKey, tooltipLabelByKey });
    expect(rows.every(r => !r.fullName.includes('Waiting time'))).toBe(true);
  });

  test('rows are sorted highest first', () => {
    const { rows } = buildTooltipRows(payload, { unitByKey, tooltipLabelByKey });
    expect(rows.map(r => r.value)).toEqual([0.44, 0.39, 0.32, 0.3]);
  });

  test('mixed units keep the unit on each value and none in the header', () => {
    const { unit, rows } = buildTooltipRows(
      [{ dataKey: 'a', name: 'A', value: 5 }, { dataKey: 'b', name: 'B', value: 2 }],
      { unitByKey: { a: 'GW', b: 'people' } },
    );
    expect(unit).toBeNull();
    expect(rows.map(r => r.text)).toEqual(['5.0 GW', '2.0 people']);
  });

  test('a currency keeps its symbol even when the unit is shared', () => {
    const { unit, rows } = buildTooltipRows([{ dataKey: 'a', name: 'Cost', value: 2.5e9 }], { unitByKey: { a: '£' } });
    expect(unit).toBe('£');
    expect(rows[0].text).toBe('£2.5B');
  });

  test('a baseline key resolves its unit through keyOf', () => {
    const { unit } = buildTooltipRows([{ dataKey: 'baseline_a', name: 'A (baseline)', value: 1 }], { unitByKey: { a: 'GW' }, keyOf: k => k.replace(/^baseline_/, '') });
    expect(unit).toBe('GW');
  });

  test('without a tooltip label, the series name is used (several variables on one chart)', () => {
    const { rows } = buildTooltipRows([{ dataKey: 'a', name: 'Demand', value: 1 }], {});
    expect(rows[0].name).toBe('Demand');
  });
});

describe('truncateLabel', () => {
  test('cuts a long name with an ellipsis and leaves short names alone', () => {
    expect(truncateLabel('Train more teams')).toBe('Train more teams');
    const cut = truncateLabel('More support, with capacity to deliver and then some');
    expect(cut.endsWith('…')).toBe(true);
    expect(cut.length).toBeLessThanOrEqual(28);
  });
});

describe('dataHeightFraction', () => {
  test('mean of the row values as a fraction of the domain', () => {
    expect(dataHeightFraction([{ value: 8 }, { value: 10 }], [0, 10])).toBeCloseTo(0.9);
    expect(dataHeightFraction([{ value: 1 }], [0, 10])).toBeCloseTo(0.1);
    expect(dataHeightFraction([{ value: 1 }], null)).toBeNull();
  });
});

describe('ChartTooltip', () => {
  test('renders one header with the date and unit, and one short row per series', () => {
    const { getByTestId } = render(
      <ChartTooltip active payload={payload} label="Oct 2035" unitByKey={unitByKey} tooltipLabelByKey={tooltipLabelByKey} colors={colors} />,
    );
    const box = getByTestId('chart-tooltip');
    expect(box.textContent).toContain('Oct 2035 · year');
    expect(box.textContent).not.toContain('Waiting time');
    expect(box.textContent).not.toMatch(/0\.\d+ year/);
    expect(box.textContent).toContain('This run');
    expect(box.children).toHaveLength(1 + payload.length);
  });

  test('renders nothing when inactive', () => {
    const { container } = render(<ChartTooltip active={false} payload={payload} colors={colors} />);
    expect(container.innerHTML).toBe('');
  });
});
