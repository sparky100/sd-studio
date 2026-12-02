import { describe, test, expect } from 'vitest';
import { formatNumber, seriesPointsFromResult, lineChartSvg, caseComparisonHtml, chartSections, LINE_STYLES } from '../../src/reports/caseComparisonReport.js';
import { ALL_SEGMENTS } from '../../src/engine/segments.js';

describe('formatNumber', () => {
  test('three significant figures, thousands separated', () => {
    expect(formatNumber(2931.75)).toBe('2,930');
    expect(formatNumber(0.123456)).toBe('0.123');
    expect(formatNumber(0)).toBe('0');
  });
  test('nothing for a value that is not a finite number', () => {
    expect(formatNumber(NaN)).toBe('');
    expect(formatNumber(null)).toBe('');
    expect(formatNumber(Infinity)).toBe('');
  });
});

describe('seriesPointsFromResult', () => {
  const result = { timeAxis: [0, 1, 2], timeSeries: { s1: [1, NaN, 3], a1: [{ N: 1, S: 2 }, { N: 3, S: 4 }, { N: 5, S: 6 }] } };
  test('a scalar series, with a non-finite value as a gap', () => {
    expect(seriesPointsFromResult(result, { id: 's1', element: null })).toEqual([[0, 1], [1, null], [2, 3]]);
  });
  test('one element of a subscripted series', () => {
    expect(seriesPointsFromResult(result, { id: 'a1', element: 'S' })).toEqual([[0, 2], [1, 4], [2, 6]]);
  });

  test('a consolidated segment series sums its elements, or averages a per-unit line', () => {
    const sums = seriesPointsFromResult(result, {
      id: 'a1', element: ALL_SEGMENTS, aggregate: 'sum', elements: ['N', 'S'],
    });
    expect(sums).toEqual([[0, 3], [1, 7], [2, 11]]);
    const means = seriesPointsFromResult(result, {
      id: 'a1', element: ALL_SEGMENTS, aggregate: 'mean', elements: ['N', 'S'],
    });
    expect(means).toEqual([[0, 1.5], [1, 3.5], [2, 5.5]]);
  });
});

describe('lineChartSvg', () => {
  test('a line per variant, each in its own style', () => {
    const svg = lineChartSvg([[[0, 1], [1, 2]], [[0, 2], [1, 3]]]);
    expect(svg.match(/<polyline/g)).toHaveLength(2);
    expect(svg).toContain(`stroke="${LINE_STYLES[1].color}"`);
    expect(svg).toContain(`stroke-dasharray="${LINE_STYLES[1].dash}"`);
  });
  test('a gap breaks the line rather than drawing it to zero', () => {
    const svg = lineChartSvg([[[0, 1], [1, null], [2, 3], [3, 4]]]);
    expect(svg.match(/<polyline/g)).toHaveLength(2);
  });
  test('says so when there is nothing to draw', () => {
    expect(lineChartSvg([[[0, null]]])).toContain('No values to draw');
  });
  test('a long run is thinned, and copes with more points than a spread allows', () => {
    const long = Array.from({ length: 200000 }, (_, i) => [i, Math.sin(i / 1000)]);
    const svg = lineChartSvg([long]);
    const points = svg.match(/points="([^"]*)"/)[1].split(' ');
    expect(points.length).toBeLessThanOrEqual(401);
  });
});

describe('caseComparisonHtml', () => {
  const report = {
    title: 'Pathways <draft>',
    description: 'What the cases show.',
    variants: ['Baseline', 'High demand'],
    cases: [{ name: 'High demand', description: 'Demand grows 20%.', changes: 'Build rate = 4' }],
    charts: [{ label: 'Capacity', unit: 'GW', lines: [[[0, 10], [1, 30]], [[0, 12], [1, 45]]] }],
    goals: [{ label: 'Capacity above 40', metric: 'final', operator: '>', target: 40, cells: [{ state: 'missed', detail: 30 }, { state: 'met', detail: 45 }] }],
    xLabel: 'Time (years)',
  };
  const html = caseComparisonHtml(report);
  test('the cases, with what each sets', () => {
    expect(html).toContain('Demand grows 20%.');
    expect(html).toContain('Build rate = 4');
  });
  test('the goals table, met and missed, with the values', () => {
    expect(html).toContain('✗ missed');
    expect(html).toContain('✓ met');
    expect(html).toMatch(/class="met">✓ met<div class="sub">45</);
  });
  test('where each case ends', () => {
    expect(html).toContain('Where each case ends');
    expect(html).toMatch(/Capacity <span class="sub">\(GW\)<\/span><\/td><td>30<\/td><td>45<\/td>/);
  });
  test('a chart per measure, with its key', () => {
    expect(html.match(/<div class="chart">/g)).toHaveLength(1);
    expect(html).toContain('Time (years)');
  });
  test('escapes the author’s text', () => {
    expect(html).toContain('Pathways &lt;draft&gt;');
    expect(html).not.toContain('<draft>');
  });
});

describe('caseComparisonHtml — outputs grouped by sub-model', () => {
  const line = [[[0, 1], [1, 2]], [[0, 1], [1, 3]]];
  const base = {
    title: 'Grouped',
    variants: ['Baseline', 'Case A'],
    charts: [
      { group: 'Supply', label: 'Capacity', unit: 'GW', lines: line },
      { group: 'Demand', label: 'Load', unit: 'GW', lines: line },
      { group: 'Supply', label: 'Builds', unit: '', lines: line },
      { group: 'Ungrouped', label: 'Price', unit: '', lines: line },
    ],
  };
  test('sections keep first-appearance order and gather each group', () => {
    const secs = chartSections(base.charts);
    expect(secs.map(s => s.group)).toEqual(['Supply', 'Demand', 'Ungrouped']);
    expect(secs[0].charts.map(c => c.label)).toEqual(['Capacity', 'Builds']);
  });
  test('a heading per sub-model above its charts, and a row per group in the end table', () => {
    const html = caseComparisonHtml(base);
    expect(html.match(/<h3 class="group">/g)).toHaveLength(3);
    expect(html.match(/<tr class="group">/g)).toHaveLength(3);
    expect(html.indexOf('<h3 class="group">Supply')).toBeLessThan(html.indexOf('<h3>Builds'));
    expect(html.indexOf('<h3>Builds')).toBeLessThan(html.indexOf('<h3 class="group">Demand'));
  });
  test('no group headings when the charts carry no group', () => {
    const html = caseComparisonHtml({ ...base, charts: base.charts.map(({ group, ...c }) => c) });
    expect(html).not.toContain('class="group"');
    expect(html.match(/<div class="chart">/g)).toHaveLength(4);
  });
});
