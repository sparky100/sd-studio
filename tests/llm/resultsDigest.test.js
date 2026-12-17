import { describe, test, expect } from 'vitest';
import { formatNumber, timeLabel, describeSeries, digestResults, modelEquations } from '../../src/llm/resultsDigest.js';

describe('formatNumber', () => {
  test.each([
    [2931.75, '2,930'], [10000, '10,000'], [87.95, '88'], [9.5, '9.5'], [2.7, '2.7'],
    [0.0123, '0.012'], [0.85, '0.85'], [0, '0'], [-1234.5, '-1,230'], [116.57, '117'],
  ])('%s → %s', (v, out) => expect(formatNumber(v)).toBe(out));
});

describe('timeLabel', () => {
  test('uses the model time unit', () => {
    expect(timeLabel(65, 'weeks')).toBe('week 65');
    expect(timeLabel(2.5, 'months')).toBe('month 2.5');
    expect(timeLabel(3, 'unitless')).toBe('t=3');
    expect(timeLabel(3)).toBe('t=3');
  });
});

describe('describeSeries', () => {
  const time = Array.from({ length: 11 }, (_, i) => i * 10);
  test('an epidemic wave: start, peak with when, end, and how it ends', () => {
    const infected = [10, 200, 1500, 2931.75, 2000, 900, 400, 200, 150, 125, 116.57];
    expect(describeSeries('Infected (people)', infected, time, 'weeks'))
      .toBe('Infected (people): starts 10, peaks at 2,930 in week 30, ends 117 (settled by the end)');
    const stillFalling = [10, 200, 1500, 2931.75, 2000, 1500, 1200, 1000, 800, 600, 400];
    expect(describeSeries('Infected', stillFalling, time, 'weeks')).toMatch(/still falling at the end/);
  });
  test('a yes/no indicator reads as share of time, not a mean', () => {
    const flag = [0, 0, 0, 1, 1, 0, 0, 0, 0, 0, 0];
    expect(describeSeries('capacity exceeded', flag, time, 'weeks')).toBe('capacity exceeded (yes/no): true for 18% of the run, first at week 30, last at week 40');
  });
  test('settled and oscillating endings', () => {
    expect(describeSeries('x', [0, 50, 90, 99, 100, 100, 100, 100, 100, 100, 100], time)).toMatch(/settled by the end/);
    expect(describeSeries('y', [0, 10, 0, 10, 0, 10, 0, 10, 0, 10, 0], time)).toMatch(/oscillates/);
  });
  test('a dip and recovery reports the trough with when', () => {
    expect(describeSeries('Susceptible', [10000, 6000, 2000, 489.04, 700, 900, 1058.65], [0, 1, 2, 3, 4, 5, 6], 'weeks'))
      .toMatch(/starts 10,000, bottoms at 489 in week 3, ends 1,060/);
  });
});

describe('digestResults / modelEquations', () => {
  const model = {
    stocks: [{ id: 's1', name: 'Infected', units: 'people', initialEquation: '10' }],
    flows: [{ id: 'f1', name: 'infection', equation: 'beta * Infected', sourceStockId: null, destStockId: 's1' }],
    auxiliaries: [], constants: [{ id: 'c1', name: 'beta', value: 0.3 }],
    experimentDefaults: { timeUnit: 'weeks' },
  };
  test('names and units instead of ids, with the run span', () => {
    const text = digestResults({ timeAxis: [0, 1, 2], timeSeries: { s1: [10, 13, 16.9] } }, model);
    expect(text).toContain('Run from week 0 to week 2.');
    expect(text).toContain('- Infected (people): starts 10, ends 16.9');
  });
  test('equations include stock inflows/outflows and constants', () => {
    const eq = modelEquations(model);
    expect(eq).toContain('Infected (stock, people): starts at 10; in: infection; out: none');
    expect(eq).toContain('infection (flow, outside → Infected) = beta * Infected');
    expect(eq).toContain('beta = 0.3 (constant)');
  });

  // Every analysis prompt reads this digest. A stopped run must not read as a
  // full-horizon one, or an answer describes years that were never simulated.
  test('a run the model stopped says so before the series', () => {
    const text = digestResults({
      timeAxis: [0, 1],
      timeSeries: { s1: [10, 5] },
      meta: { stopped: { variable: 'Infected', operator: '>=', threshold: 0.99, value: 0.99, time: 1 } },
    }, model);
    expect(text).toContain('ended early at week 1');
    expect(text).toContain('Infected reached 0.99 (stop rule >= 0.99)');
    expect(text).toContain('do not describe or extrapolate beyond it');
  });

  test('a completed run carries no stop sentence', () => {
    const text = digestResults({ timeAxis: [0, 1], timeSeries: { s1: [10, 5] } }, model);
    expect(text).not.toContain('ended early');
  });
});

describe('output variables come first', () => {
  // 200 stocks fill the line cap; the output variable is last in the model.
  const stocks = Array.from({ length: 200 }, (_, i) => ({ id: `s${i}`, name: `Stock${i}`, initialEquation: '1' }));
  const model = {
    stocks, flows: [], auxiliaries: [{ id: 'a_churn', name: 'churn_rate', equation: 'Stock0 / 10' }], constants: [],
    experimentDefaults: { outputVariables: ['a_churn'] },
  };
  const timeSeries = Object.fromEntries([...stocks.map(s => [s.id, [1, 2, 3]]), ['a_churn', [0.1, 0.2, 0.3]]]);
  test('the digest lists output variables before the cap cuts in', () => {
    const lines = digestResults({ timeAxis: [0, 1, 2], timeSeries }, model).split('\n');
    expect(lines[1]).toBe('Outputs the modeller chose:');
    expect(lines[2]).toMatch(/^- churn_rate: starts 0.1/);
    expect(lines.at(-1)).toMatch(/more variables/);
  });
  test('the equations list output variables first', () => {
    expect(modelEquations(model).split('\n')[1]).toBe('- churn_rate = Stock0 / 10');
  });
  test('without output variables the order is unchanged', () => {
    const plain = { ...model, experimentDefaults: {} };
    expect(modelEquations(plain).split('\n')[0]).toMatch(/^- Stock0 \(stock\)/);
  });
});

describe('describeSeries — repeated waves', () => {
  test('a second wave is reported, not just the global peak', () => {
    const t = Array.from({ length: 13 }, (_, i) => i * 10);
    const waves = [10, 1500, 2930, 1200, 300, 150, 900, 1800, 700, 200, 150, 140, 117];
    expect(describeSeries('Infected', waves, t, 'weeks'))
      .toBe('Infected: starts 10, peaks at 2,930 in week 20, bottoms at 150 in week 50, peaks again at 1,800 in week 70, ends 117 (settled by the end)');
  });
});

describe('output groups order the digest', () => {
  // The digest feeds the narrative, so it must read in the same order as the
  // Results table and the report: section after section. Outputs are the ticked
  // list; a section only arranges them.
  const grouped = {
    stocks: [{ id: 's_cash', name: 'Cash', units: '£', initialEquation: '1' }],
    flows: [],
    auxiliaries: [{ id: 'a_margin', name: 'Margin', units: '£/year', equation: 'Cash * 2' }],
    constants: [],
    outputGroups: [
      { id: 'g1', name: 'Cash & funding', variableIds: ['s_cash'] },
      { id: 'g2', name: 'Margin', variableIds: ['a_margin'] },
    ],
    experimentDefaults: { timeUnit: 'years', outputVariables: ['a_margin', 's_cash'] },
  };
  // Recorded in the opposite order to the groups, so only section order can
  // produce the expected output.
  const run = { timeAxis: [0, 1, 2], timeSeries: { a_margin: [2, 4, 6], s_cash: [1, 1, 1] } };
  const lines = () => digestResults(run, grouped).split('\n');

  test('section order wins over recorded order', () => {
    expect(lines()[1]).toBe('Outputs the modeller chose:');
    expect(lines()[2]).toMatch(/^- Cash \(£\)/);
    expect(lines()[3]).toMatch(/^- Margin \(£\/year\)/);
  });

  test('a variable in a section but not ticked is not one of the outputs', () => {
    const unticked = { ...grouped, experimentDefaults: { timeUnit: 'years', outputVariables: ['s_cash'] } };
    const out = digestResults(run, unticked).split('\n');
    expect(out[2]).toMatch(/^- Cash \(£\)/);
    expect(out.slice(2, 4).join('\n')).not.toMatch(/^- Margin/);
  });

  test('the equations use the same membership rule', () => {
    // Both are ticked, so the heading appears and they are listed first.
    expect(modelEquations(grouped).split('\n')[0]).toBe('Outputs the modeller chose:');
    expect(modelEquations(grouped)).toContain('Margin = Cash * 2');
  });
});

describe('negligible drift is steady, not oscillating', () => {
  const axis = Array.from({ length: 60 }, (_, i) => i);
  test('a billionth of a person on a million is steady', () => {
    const vals = axis.map(i => 1e6 + (i % 2 ? 1e-9 : 0));
    const line = describeSeries('Population', vals, axis, 'year');
    expect(line).toMatch(/steady/);
    expect(line).not.toMatch(/oscillat|peaks|bottoms/);
  });
  test('a real wiggle (1%) is still oscillation', () => {
    const vals = axis.map(i => 1e6 * (1 + 0.01 * Math.sin(i)));
    expect(describeSeries('Population', vals, axis, 'year')).toMatch(/oscillates/);
  });
});
