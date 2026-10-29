import { describe, it, expect } from 'vitest';
import { timingForSwitch, describeSwitch, eventBandsFor } from '../../src/ui/published/readableValues.js';
import { describeCaseChanges } from '../../src/ui/published/PublishedCaseComparison.jsx';

const sw = { id: 'supplier_failed', name: 'supplier_failed', isBoolean: true, value: 0, units: '' };
// A timing is the time since the start: 19 months from January 2026 is August 2027.
const failureTime = { id: 'supplier_failure_time', name: 'supplier_failure_time', value: 19, units: 'months' };
const calendarModel = {
  constants: [sw, failureTime, { id: 'carbon_pricing_active', name: 'carbon_pricing_active', isBoolean: true, value: 0, units: '' }],
  stocks: [],
  experimentDefaults: { startDate: '2026-01-01', timeUnit: 'months' },
};

describe('timingForSwitch', () => {
  it('finds the timing constant that shares the switch\'s first word', () => {
    expect(timingForSwitch(sw, calendarModel.constants)).toBe(failureTime);
  });

  it('rejects a timing that shares only a later word', () => {
    const other = { id: 'carbon_price_time', isBoolean: false, value: 30, units: 'months' };
    expect(timingForSwitch({ id: 'supplier_failed' }, [other])).toBeNull();
    expect(timingForSwitch(calendarModel.constants[2], [...calendarModel.constants, other])).toBe(other);
  });

  it('ignores boolean constants as timings', () => {
    const flagTime = { id: 'supplier_time', isBoolean: true, value: 1, units: '' };
    expect(timingForSwitch(sw, [sw, flagTime])).toBeNull();
  });
});

describe('describeSwitch', () => {
  it('reads an off switch as off, whatever its timing', () => {
    expect(describeSwitch(sw, 0, calendarModel)).toBe('Supplier failed: off');
  });

  it('reads an on switch with a calendar timing as a month and year', () => {
    expect(describeSwitch(sw, 1, calendarModel)).toBe('Supplier failed: on from Aug 2027');
  });

  it('reads an on switch with no timing as on', () => {
    const bare = { id: 'trade_open', name: 'trade_open', isBoolean: true, value: 0, units: '' };
    expect(describeSwitch(bare, 1, { constants: [bare] })).toBe('Trade open: on');
  });

  it('falls back to the value and its units when the model has no start date', () => {
    const noCal = { constants: [sw, failureTime], experimentDefaults: { timeUnit: 'months' } };
    expect(describeSwitch(sw, 1, noCal)).toBe('Supplier failed: on from 19 months');
  });
});

describe('describeCaseChanges with switches', () => {
  it('describes a switch as an event, not as a number', () => {
    expect(describeCaseChanges(calendarModel, { supplier_failed: 1 })).toBe('Supplier failed: on from Aug 2027');
  });

  it('keeps the name = value form for ordinary constants', () => {
    const model = { ...calendarModel, constants: [...calendarModel.constants, { id: 'carbon_price', name: 'carbon_price', value: 80, units: '' }] };
    expect(describeCaseChanges(model, { carbon_price: 80, supplier_failed: 1 })).toBe('Carbon price = 80, Supplier failed: on from Aug 2027');
  });
});

describe('eventBandsFor', () => {
  it('shades from each switch that is on and has a timing', () => {
    expect(eventBandsFor(calendarModel, { supplier_failed: 1 })).toEqual([
      { time: 19, date: expect.any(Number), label: 'Supplier failed' },
    ]);
  });

  it('gives no band for a switch that is off, or one with no timing', () => {
    expect(eventBandsFor(calendarModel, {})).toEqual([]);
    expect(eventBandsFor(calendarModel, { carbon_pricing_active: 1 })).toEqual([]);
  });

  it('uses a timing the visitor has moved, not the published one', () => {
    const [band] = eventBandsFor(calendarModel, { supplier_failed: 1, supplier_failure_time: 30 });
    expect(band.time).toBe(30);
  });

  it('leaves the date empty without a calendar, and keeps the time', () => {
    const noCal = { constants: [sw, failureTime], experimentDefaults: { timeUnit: 'months' } };
    expect(eventBandsFor(noCal, { supplier_failed: 1 })).toEqual([{ time: 19, date: null, label: 'Supplier failed' }]);
  });
});
