import { describe, test, expect } from 'vitest';
import { parseCsv, parseTimeSeriesCsv, timeSeriesToCsv, parseCsvTable } from '../../src/ui/shared/csvParse.js';
import { csvField } from '../../src/reports/csvExport.js';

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

describe('parseCsvTable', () => {
  test('empty input returns no rows', () => {
    expect(parseCsvTable('')).toEqual([]);
    expect(parseCsvTable(null)).toEqual([]);
  });

  test('parses plain unquoted rows, with and without a trailing newline', () => {
    expect(parseCsvTable('a,b\nc,d')).toEqual([['a', 'b'], ['c', 'd']]);
    expect(parseCsvTable('a,b\nc,d\n')).toEqual([['a', 'b'], ['c', 'd']]);
  });

  test('a quoted field containing the delimiter is kept as one cell', () => {
    expect(parseCsvTable('"a, b",c')).toEqual([['a, b', 'c']]);
  });

  test('a quoted field containing an embedded newline is kept as one cell, not a row break', () => {
    expect(parseCsvTable('"a\nb",c\nd,e')).toEqual([['a\nb', 'c'], ['d', 'e']]);
  });

  test('an escaped double-quote ("") unescapes to a single quote', () => {
    expect(parseCsvTable('"a""b",c')).toEqual([['a"b', 'c']]);
  });

  test('CRLF line endings are normalized the same as LF', () => {
    expect(parseCsvTable('a,b\r\nc,d\r\n')).toEqual([['a', 'b'], ['c', 'd']]);
  });

  // The whole point of this parser: round-trip csvField()'s own quoting —
  // buildDefinitionsCsv (src/reports/csvExport.js) quotes fields with this
  // exact function, and a bulk-CSV-import feature needs to read that back
  // correctly, unlike parseCsv above (a plain .split(delimiter), which
  // would incorrectly split a quoted "a, b" into two columns).
  test('round-trips a row built with csvField, including a comma and a quote', () => {
    const row = ['Widget, Deluxe', 'Amount', 'a "special" formula'];
    const line = row.map(csvField).join(',');
    expect(parseCsvTable(line)).toEqual([row]);
  });
});
