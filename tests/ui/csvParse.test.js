import { describe, test, expect } from 'vitest';
import { parseCsv, parseTimeSeriesCsv, timeSeriesToCsv } from '../../src/ui/shared/csvParse.js';

describe('csvParse', () => {
  test('parses comma-separated rows', () => {
    const text = '0,1\n1,2\n2,5';
    expect(parseCsv(text)).toEqual([{ x: 0, y: 1 }, { x: 1, y: 2 }, { x: 2, y: 5 }]);
  });

  test('parses tab-separated rows', () => {
    const text = '0\t1\n1\t2';
    expect(parseCsv(text)).toEqual([{ x: 0, y: 1 }, { x: 1, y: 2 }]);
  });

  test('skips header row when present', () => {
    const text = 'time,value\n0,10\n1,20';
    expect(parseTimeSeriesCsv(text)).toEqual([{ time: 0, value: 10 }, { time: 1, value: 20 }]);
  });

  test('ignores invalid rows', () => {
    const text = '0,1\nbad,row\n1,2';
    expect(parseCsv(text)).toEqual([{ x: 0, y: 1 }, { x: 1, y: 2 }]);
  });

  test('sorts by x when requireIncreasingX is true', () => {
    const text = '2,5\n0,1\n1,2';
    expect(parseCsv(text, { requireIncreasingX: true })).toEqual([{ x: 0, y: 1 }, { x: 1, y: 2 }, { x: 2, y: 5 }]);
  });

  test('exports time series to CSV', () => {
    expect(timeSeriesToCsv([{ time: 0, value: 1 }, { time: 1, value: 2 }]))
      .toBe('time,value\n0,1\n1,2');
  });
});
