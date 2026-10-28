import { formatDecimalYear, isCalendarYearValue, formatModelValue } from '../../src/ui/published/readableValues.js';
import { describeCaseChanges as describeChanges } from '../../src/ui/published/PublishedCaseComparison.jsx';
import { describe, it, expect } from 'vitest';
import { plainName, plainSeriesLabel } from '../../src/ui/published/plainNames.js';
import { tableViewLabel } from '../../src/ui/published/SimulatorPage.jsx';
import { publishedOutputGroups, limitChartGroups, FIRST_CHART_COUNT } from '../../src/ui/published/PublishedCaseComparison.jsx';
const model = {
  stocks: [{ id: 's1', name: 'Cash', subModelId: 'sm_fin' }],
  auxiliaries: [
    { id: 'a1', name: 'Price', subModelId: 'sm_mkt' },
    { id: 'a2', name: 'Demand', subModelId: 'sm_use' },
  ],
  constants: [],
  subModels: [
    { id: 'sm_fin', name: 'Cash, capital & margin' },
    { id: 'sm_mkt', name: 'Wholesale market' },
    { id: 'sm_use', name: 'Usage profiles' },
  ],
};
const series = [
  { key: 's1', id: 's1', label: 'Cash' },
  { key: 'a1', id: 'a1', label: 'Price' },
  { key: 'a2', id: 'a2', label: 'Demand' },
];

describe('publishedOutputGroups', () => {
  it('groups by sub-model when the model has no authored sections', () => {
    const groups = publishedOutputGroups(series, model);
    expect(groups.map(g => g.subModel.name)).toEqual(['Cash, capital & margin', 'Wholesale market', 'Usage profiles']);
  });

  it('groups by the author\'s sections when there are some, in their order', () => {
    const authored = {
      ...model,
      outputGroups: [
        { id: 'g_price', name: 'Prices', variableIds: ['a1'] },
        { id: 'g_cash', name: 'Survival', variableIds: ['s1', 'a2'] },
      ],
    };
    const groups = publishedOutputGroups(series, authored);
    expect(groups.map(g => g.subModel.name)).toEqual(['Prices', 'Survival']);
    expect(groups[1].items.map(i => i.id)).toEqual(['s1', 'a2']);
  });

  it('returns null (flat) for a model with nothing to separate', () => {
    expect(publishedOutputGroups(series, { ...model, subModels: [] })).toBeNull();
  });
});

import { describeRunPeriod } from '../../src/ui/published/PublishedCaseComparison.jsx';

describe('describeRunPeriod', () => {
  it('says when the runs start and how long they go on', () => {
    expect(describeRunPeriod({ experimentDefaults: { startDate: '2026-10-01', stopTime: 5, timeUnit: 'years' } }))
      .toBe('Runs from 1 Oct 2026 for 5 years.');
  });
  it('says nothing when the model has no start date', () => {
    expect(describeRunPeriod({ experimentDefaults: { stopTime: 5 } })).toBeNull();
  });
});

import { exposedOutputsFor } from '../../src/ui/published/SimulatorPage.jsx';

describe('exposedOutputsFor', () => {
  const withTicks = { experimentDefaults: { outputVariables: ['a1', 'a2'] } };
  it('uses the exposed list when the owner chose one', () => {
    expect([...exposedOutputsFor(['s1'], withTicks)]).toEqual(['s1']);
  });
  it('falls back to the ticked Run settings outputs when the exposed list is empty', () => {
    expect([...exposedOutputsFor([], withTicks)]).toEqual(['a1', 'a2']);
    expect([...exposedOutputsFor(null, withTicks)]).toEqual(['a1', 'a2']);
  });
  it('is empty when neither is set, so every variable shows', () => {
    expect(exposedOutputsFor([], { experimentDefaults: {} }).size).toBe(0);
  });
});

import { leverGroups } from '../../src/ui/execute/sliderUtils.js';

describe('leverGroups', () => {
  it('splits levers from scenario conditions by the description, keeping the author order', () => {
    const params = [
      { id: 'a', description: 'Lever. Marketing effort.' },
      { id: 'b', description: 'Scenario. A cold snap.' },
      { id: 'c', description: 'Lever. Hedge share.' },
      { id: 'd', description: '' },
    ];
    const groups = leverGroups(params);
    expect(groups.map(g => g.name)).toEqual(['Your levers', 'Scenario conditions']);
    expect(groups[0].items.map(p => p.id)).toEqual(['a', 'c', 'd']);
    expect(groups[1].items.map(p => p.id)).toEqual(['b']);
  });
  it('omits an empty group', () => {
    expect(leverGroups([{ id: 'x', description: 'Lever. Only.' }]).map(g => g.name)).toEqual(['Your levers']);
  });
});

describe('plain names', () => {
  it('reads a modeller name as a visitor reads it', () => {
    expect(plainName('free_cash')).toBe('Free cash');
    expect(plainName('price_shock_start')).toBe('Price shock start');
    expect(plainName('')).toBe('');
  });
  it('keeps a segment in brackets, tidied only before it', () => {
    expect(plainSeriesLabel('customers_by_segment[Default]')).toBe('Customers by segment[Default]');
    expect(plainSeriesLabel('Customers[Default, x]')).toBe('Customers[Default, x]');
  });
});


describe('limitChartGroups — the first charts, then Show all', () => {
  const group = (name, n) => ({ subModel: { id: name, name }, items: Array.from({ length: n }, (_, i) => ({ key: `${name}${i}` })) });

  it('shows a dozen by default', () => {
    expect(FIRST_CHART_COUNT).toBe(12);
  });

  it('keeps the first charts across groups in order and counts the rest as hidden', () => {
    const { groups, hidden } = limitChartGroups([group('A', 8), group('B', 8)], 12);
    expect(groups.map(g => g.items.length)).toEqual([8, 4]);
    expect(groups[1].items[3].key).toBe('B3');
    expect(hidden).toBe(4);
  });

  it('drops groups that fall entirely behind the limit', () => {
    const { groups, hidden } = limitChartGroups([group('A', 12), group('B', 3)], 12);
    expect(groups.map(g => g.subModel.name)).toEqual(['A']);
    expect(hidden).toBe(3);
  });

  it('hides nothing when everything fits, or the limit is lifted', () => {
    expect(limitChartGroups([group('A', 5)], 12).hidden).toBe(0);
    expect(limitChartGroups([group('A', 30)], Infinity)).toEqual({ groups: [group('A', 30)], hidden: 0 });
  });
});

describe('readable values on the published page', () => {
  it('reads a decimal year as a month and a year', () => {
    expect(formatDecimalYear(2027.25)).toBe('Apr 2027');
    expect(formatDecimalYear(2027)).toBe('Jan 2027');
    expect(formatDecimalYear(2027.99)).toBe('Dec 2027');
  });

  it('only treats a value as a calendar year when its units say years and it is in range', () => {
    expect(isCalendarYearValue(2027.25, 'year')).toBe(true);
    expect(isCalendarYearValue(0.5, 'years')).toBe(false);
    expect(isCalendarYearValue(2027.25, '£')).toBe(false);
  });

  it('shows a percent as a percent, and leaves other numbers alone', () => {
    expect(formatModelValue(0.25, { displayAsPercent: true })).toBe('25%');
    expect(formatModelValue(80, { units: '£' })).toBe('80');
  });

  it('case text shows a year and a percent as they read on the page', () => {
    const model = { constants: [
      { id: 'shock_year', name: 'Shock year', units: 'year' },
      { id: 'rate', name: 'Rate', units: '', displayAsPercent: true },
    ] };
    expect(describeChanges(model, { shock_year: 2027.25, rate: 0.05 })).toBe('Shock year = Apr 2027, Rate = 5%');
  });
});

describe('tableViewLabel', () => {
  it('calls it a financial table only when the numbers are money', () => {
    expect(tableViewLabel({ stocks: [{ units: '£' }] })).toBe('Financial table');
    expect(tableViewLabel({ auxiliaries: [{ units: 'dollars' }] })).toBe('Financial table');
  });
  it('calls it a plain table for a model with no money units', () => {
    expect(tableViewLabel({ stocks: [{ units: 'people' }], flows: [{ units: 'MWh/years' }] })).toBe('Table');
    expect(tableViewLabel(null)).toBe('Table');
  });
});
