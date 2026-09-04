import { describe, test, expect } from 'vitest';
import {
  linspace, buildOverlayChartData, build2DRuns, buildHeatmapGrid, gridValueRange,
  heatmapCellColor, HEATMAP_STATS, MAX_STEPS_2D, MAX_RUNS_MC, defaultMcRow, mcRowValid,
  outputCandidates, outputElementCandidates, outputDisplayName,
} from '../../src/ui/execute/SensitivityPanel.jsx';

describe('linspace', () => {
  test('evenly spaces N values between min and max, inclusive', () => {
    expect(linspace(0, 10, 5)).toEqual([0, 2.5, 5, 7.5, 10]);
  });

  test('a single step returns just the min', () => {
    expect(linspace(3, 9, 1)).toEqual([3]);
  });

  test('two steps returns exactly min and max', () => {
    expect(linspace(1, 5, 2)).toEqual([1, 5]);
  });
});

describe('buildOverlayChartData', () => {
  const runResults = [
    { label: 'low', result: { timeAxis: [0, 1], timeSeries: { out: [1, 2] } } },
    { label: 'high', result: { timeAxis: [0, 1], timeSeries: { out: [10, 20] } } },
    { label: 'failed', error: 'validation error' },
  ];

  test('builds one row per time step with one column per successful run', () => {
    const data = buildOverlayChartData(runResults, 'out');
    expect(data).toEqual([
      { time: 0, low: 1, high: 10 },
      { time: 1, low: 2, high: 20 },
    ]);
  });

  test('failed runs are excluded, not just given null values', () => {
    const data = buildOverlayChartData(runResults, 'out');
    expect(Object.keys(data[0])).not.toContain('failed');
  });

  test('returns an empty array when every run failed', () => {
    const data = buildOverlayChartData([{ label: 'x', error: 'nope' }], 'out');
    expect(data).toEqual([]);
  });

  test('with an element argument, picks that one composite element out of a subscripted output\'s per-timestep object', () => {
    const subResults = [
      { label: 'low', result: { timeAxis: [0, 1], timeSeries: { out: [{ East: 1, West: 5 }, { East: 2, West: 6 }] } } },
      { label: 'high', result: { timeAxis: [0, 1], timeSeries: { out: [{ East: 10, West: 50 }, { East: 20, West: 60 }] } } },
    ];
    expect(buildOverlayChartData(subResults, 'out', undefined, 'East')).toEqual([
      { time: 0, low: 1, high: 10 },
      { time: 1, low: 2, high: 20 },
    ]);
    expect(buildOverlayChartData(subResults, 'out', undefined, 'West')).toEqual([
      { time: 0, low: 5, high: 50 },
      { time: 1, low: 6, high: 60 },
    ]);
  });
});

describe('build2DRuns', () => {
  const model = { constants: [{ id: 'a', name: 'A', value: 1 }, { id: 'b', name: 'B', value: 10 }], stocks: [] };
  const paramA = { id: 'a', name: 'A' };
  const paramB = { id: 'b', name: 'B' };

  test('builds stepsA * stepsB runs, A outer / B inner (row-major)', () => {
    const runs = build2DRuns(paramA, [1, 2], paramB, [10, 20], model, { dt: 0.25 });
    // formatDisplayNumber: 1dp in the 1..10 range, 0dp above 10.
    expect(runs.map(r => r.label)).toEqual([
      'A=1.0, B=10.0', 'A=1.0, B=20',
      'A=2.0, B=10.0', 'A=2.0, B=20',
    ]);
  });

  test('applies both overrides to each run\'s modelJson', () => {
    const runs = build2DRuns(paramA, [1, 2], paramB, [10, 20], model, { dt: 0.25 });
    expect(runs[1].modelJson.constants).toEqual([{ id: 'a', name: 'A', value: 1 }, { id: 'b', name: 'B', value: 20 }]);
    expect(runs[1].config).toEqual({ dt: 0.25 });
  });

  test('caps each axis at MAX_STEPS_2D by convention (documented, not enforced by this pure fn)', () => {
    expect(MAX_STEPS_2D).toBe(6);
  });
});

describe('buildHeatmapGrid', () => {
  // Flat results in build2DRuns order for stepsA=2, stepsB=2: index = ia*stepsB + ib.
  const results = [
    { label: 'r00', result: { timeSeries: { out: [1, 2, 3] } } }, // ia=0, ib=0 -> final 3
    { label: 'r01', result: { timeSeries: { out: [4, 5, 6] } } }, // ia=0, ib=1 -> final 6
    { label: 'r10', error: 'validation error' },                  // ia=1, ib=0
    { label: 'r11', result: { timeSeries: { out: [7, 8, 9] } } }, // ia=1, ib=1 -> final 9
  ];

  test('reshapes the flat results into a stepsB x stepsA grid using the chosen stat', () => {
    const grid = buildHeatmapGrid(results, 'out', 2, 2, HEATMAP_STATS.final);
    expect(grid).toEqual([
      [{ value: 3, label: 'r00' }, { value: null, label: 'r10', error: 'validation error' }],
      [{ value: 6, label: 'r01' }, { value: 9, label: 'r11' }],
    ]);
  });

  test('supports min/max stats', () => {
    const grid = buildHeatmapGrid(results, 'out', 2, 2, HEATMAP_STATS.min);
    expect(grid[0][0].value).toBe(1);
    expect(grid[1][1].value).toBe(7);
  });

  // Regression: HEATMAP_STATS.min/max used to spread a cell's full run time
  // series as Math.min/max call arguments, which blows V8's call-stack
  // limit past roughly 100k elements — an ordinary outcome for a
  // fine-timestep, long-horizon run, not an edge case.
  test('min/max stats do not crash on a very long time series', () => {
    const longSeries = Array.from({ length: 200000 }, (_, i) => i % 1000);
    expect(() => HEATMAP_STATS.min(longSeries)).not.toThrow();
    expect(() => HEATMAP_STATS.max(longSeries)).not.toThrow();
    expect(HEATMAP_STATS.min(longSeries)).toBe(0);
    expect(HEATMAP_STATS.max(longSeries)).toBe(999);
  });

  test('with an element argument, picks that composite element out of a subscripted output before applying the stat', () => {
    const subResults = [
      { label: 'r00', result: { timeSeries: { out: [{ East: 1 }, { East: 2 }, { East: 3 }] } } },
      { label: 'r01', result: { timeSeries: { out: [{ East: 4 }, { East: 5 }, { East: 6 }] } } },
      { label: 'r10', error: 'validation error' },
      { label: 'r11', result: { timeSeries: { out: [{ East: 7 }, { East: 8 }, { East: 9 }] } } },
    ];
    const grid = buildHeatmapGrid(subResults, 'out', 2, 2, HEATMAP_STATS.final, 'East');
    expect(grid).toEqual([
      [{ value: 3, label: 'r00' }, { value: null, label: 'r10', error: 'validation error' }],
      [{ value: 6, label: 'r01' }, { value: 9, label: 'r11' }],
    ]);
  });
});

describe('gridValueRange', () => {
  test('ignores null (failed-run) cells when computing min/max', () => {
    const grid = [
      [{ value: 3 }, { value: null, error: 'x' }],
      [{ value: 6 }, { value: 9 }],
    ];
    expect(gridValueRange(grid)).toEqual({ min: 3, max: 9 });
  });

  test('returns {min: 0, max: 0} when every cell is null', () => {
    expect(gridValueRange([[{ value: null }]])).toEqual({ min: 0, max: 0 });
  });

  // Regression: a run that completes without an explicit error can still
  // produce NaN/Infinity in its result — a sweep is specifically designed
  // to probe extreme parameter values, exactly where a model is likely to
  // divide by zero or blow up. typeof NaN === 'number', so a NaN cell used
  // to poison Math.min/max (and therefore heatmapCellColor's lerp) for the
  // WHOLE grid, not just the offending cell.
  test('excludes a NaN cell from the range instead of letting it poison the whole grid', () => {
    const grid = [
      [{ value: 3 }, { value: NaN }],
      [{ value: 6 }, { value: 9 }],
    ];
    const range = gridValueRange(grid);
    expect(range).toEqual({ min: 3, max: 9 });
    expect(Number.isNaN(range.min)).toBe(false);
    expect(Number.isNaN(range.max)).toBe(false);
  });

  test('excludes an Infinity cell from the range', () => {
    const grid = [[{ value: 3 }, { value: Infinity }], [{ value: 6 }, { value: 9 }]];
    expect(gridValueRange(grid)).toEqual({ min: 3, max: 9 });
  });
});

describe('heatmapCellColor', () => {
  const theme = { surfaceAlt: '#000000', accent: '#ffffff' };

  test('interpolates between surfaceAlt (low) and accent (high)', () => {
    expect(heatmapCellColor(5, 0, 10, theme)).toBe('rgb(128, 128, 128)');
  });

  test('falls back to surfaceAlt for a null value', () => {
    expect(heatmapCellColor(null, 0, 10, theme)).toBe(theme.surfaceAlt);
  });

  test('falls back to surfaceAlt when the grid has no range (gridMin === gridMax)', () => {
    expect(heatmapCellColor(5, 5, 5, theme)).toBe(theme.surfaceAlt);
  });

  // Regression: even after gridValueRange excludes NaN cells from
  // gridMin/gridMax, an individual cell's OWN value can still be NaN —
  // this must fall back to surfaceAlt rather than lerping into an invalid
  // 'rgb(NaN, NaN, NaN)'.
  test('falls back to surfaceAlt for a NaN value, even with a valid grid range', () => {
    expect(heatmapCellColor(NaN, 0, 10, theme)).toBe(theme.surfaceAlt);
  });
});

describe('MAX_RUNS_MC', () => {
  test('is a sane positive cap', () => {
    expect(MAX_RUNS_MC).toBe(300);
  });
});

describe('defaultMcRow', () => {
  test('defaults to a uniform distribution spanning 0.5x-1.5x the variable\'s current value', () => {
    const row = defaultMcRow({ id: 'a', value: 10 });
    expect(row).toMatchObject({ id: 'a', kind: 'uniform', min: '5', max: '15' });
  });

  test('falls back to a base of 1 when the variable has no value', () => {
    const row = defaultMcRow({ id: 'a' });
    expect(row).toMatchObject({ min: '0.5', max: '1.5' });
  });

  test('also pre-fills mean/stddev so switching kind to normal has a sensible starting point', () => {
    const row = defaultMcRow({ id: 'a', value: 10 });
    expect(row.mean).toBe('10');
    expect(Number(row.stddev)).toBeGreaterThan(0);
  });
});

describe('mcRowValid', () => {
  test('a uniform row is valid when min < max', () => {
    expect(mcRowValid({ id: 'a', kind: 'uniform', min: '1', max: '2' })).toBe(true);
    expect(mcRowValid({ id: 'a', kind: 'uniform', min: '2', max: '2' })).toBe(false);
    expect(mcRowValid({ id: 'a', kind: 'uniform', min: '', max: '2' })).toBe(false);
  });

  test('a normal row is valid when stddev >= 0', () => {
    expect(mcRowValid({ id: 'a', kind: 'normal', mean: '5', stddev: '0' })).toBe(true);
    expect(mcRowValid({ id: 'a', kind: 'normal', mean: '5', stddev: '-1' })).toBe(false);
    expect(mcRowValid({ id: 'a', kind: 'normal', mean: '', stddev: '1' })).toBe(false);
  });

  test('a row with no parameter selected is never valid', () => {
    expect(mcRowValid({ id: '', kind: 'uniform', min: '1', max: '2' })).toBe(false);
  });
});

describe('outputCandidates', () => {
  test('includes both scalar and subscripted variables — subscripted outputs are selectable', () => {
    const model = {
      stocks: [
        { id: 's1', name: 'Scalar Stock', units: 'u' },
        { id: 's2', name: 'Sub Stock', units: 'u', subscript: 'region' },
      ],
      flows: [], auxiliaries: [],
    };
    const outputs = outputCandidates(model);
    expect(outputs.map(o => o.id)).toEqual(['s1', 's2']);
    expect(outputs[0].subscripts).toEqual([]);
    expect(outputs[1].subscripts).toEqual(['region']);
  });

  test('a multi-dimensional (subscripts array) variable carries its full dimension list through', () => {
    const model = { stocks: [{ id: 's1', name: 'Grid', units: 'u', subscripts: ['region', 'product'] }], flows: [], auxiliaries: [] };
    expect(outputCandidates(model)[0].subscripts).toEqual(['region', 'product']);
  });
});

describe('outputElementCandidates', () => {
  const model = {
    subscriptRanges: [
      { id: 'region', name: 'Region', elements: ['East', 'West'] },
      { id: 'product', name: 'Product', elements: ['Widget'] },
    ],
  };

  test('a scalar output has no element candidates', () => {
    const outputs = [{ id: 's1', subscripts: [] }];
    expect(outputElementCandidates(model, outputs, 's1')).toEqual([]);
  });

  test('a single-dimension output lists its bare element names', () => {
    const outputs = [{ id: 's1', subscripts: ['region'] }];
    expect(outputElementCandidates(model, outputs, 's1')).toEqual(['East', 'West']);
  });

  test('a multi-dimensional output lists composite ("|"-joined) element keys', () => {
    const outputs = [{ id: 's1', subscripts: ['region', 'product'] }];
    expect(outputElementCandidates(model, outputs, 's1')).toEqual(['East|Widget', 'West|Widget']);
  });

  test('an unrecognised output id returns no candidates rather than throwing', () => {
    expect(outputElementCandidates(model, [], 'nope')).toEqual([]);
  });
});

describe('outputDisplayName', () => {
  const outputs = [{ id: 's1', name: 'Population' }];

  test('a scalar output (no element) is just its name', () => {
    expect(outputDisplayName(outputs, 's1', '')).toBe('Population');
    expect(outputDisplayName(outputs, 's1', null)).toBe('Population');
  });

  test('a single-dimension element appends [Element]', () => {
    expect(outputDisplayName(outputs, 's1', 'East')).toBe('Population[East]');
  });

  test('a composite element appends comma-separated, not the raw "|" key', () => {
    expect(outputDisplayName(outputs, 's1', 'East|Widget')).toBe('Population[East, Widget]');
  });

  test('falls back to the raw id when the output isn\'t found', () => {
    expect(outputDisplayName([], 'unknown_id', '')).toBe('unknown_id');
  });
});
