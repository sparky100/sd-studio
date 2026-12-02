import { describe, test, expect } from 'vitest';
import { computeDefaultHiddenKeys, expandSeries, buildAggregateSeries, segmentChoicesFor, seriesForSegment, ALL_SEGMENTS, SEPARATE_SEGMENTS, buildChartData, mergeComparisonData, mergeBaselineData, comparisonLineStyle, comparisonRunBadge, describeOverrides, subModelIdFor, groupBySubModel, groupBySection, orderColumnsBySection, maskToGroup, MAX_DISTINGUISHABLE_COMPARISONS } from '../../src/ui/execute/resultsSeries.js';

const seriesList = [
  { key: 's1', id: 's1' }, { key: 'f1', id: 'f1' }, { key: 'a1', id: 'a1' },
  { key: 'sub::east', id: 'sub' }, { key: 'sub::west', id: 'sub' },
];

describe('computeDefaultHiddenKeys', () => {
  test('hides every series whose id is not in outputVariables', () => {
    const hidden = computeDefaultHiddenKeys(seriesList, ['s1']);
    expect(hidden).toEqual(new Set(['f1', 'a1', 'sub::east', 'sub::west']));
  });

  test('keeps every element of a subscripted variable together when its id is in outputVariables', () => {
    const hidden = computeDefaultHiddenKeys(seriesList, ['sub']);
    expect(hidden.has('sub::east')).toBe(false);
    expect(hidden.has('sub::west')).toBe(false);
    expect(hidden.has('s1')).toBe(true);
  });

  test('falls back to nothing hidden when outputVariables is absent', () => {
    expect(computeDefaultHiddenKeys(seriesList, undefined)).toEqual(new Set());
  });

  test('falls back to nothing hidden when outputVariables is empty', () => {
    expect(computeDefaultHiddenKeys(seriesList, [])).toEqual(new Set());
  });
});

describe('expandSeries', () => {
  test('a scalar variable produces one series with no element', () => {
    const model = { stocks: [{ id: 's1', name: 'Stock', units: 'u' }], flows: [], auxiliaries: [] };
    const result = { timeSeries: { s1: [1, 2, 3] } };
    expect(expandSeries(result, model)).toEqual([{ key: 's1', id: 's1', element: null, label: 'Stock', unit: 'u' }]);
  });

  test('a single-dimension subscripted variable expands into one series per element (unchanged, single-dim regression)', () => {
    const model = {
      subscriptRanges: [{ id: 'region', name: 'Region', elements: ['East', 'West'] }],
      stocks: [{ id: 's1', name: 'Stock', units: 'u', subscript: 'region' }],
      flows: [], auxiliaries: [],
    };
    const result = { timeSeries: { s1: [{ East: 1, West: 2 }] } };
    expect(expandSeries(result, model)).toEqual([
      { key: 's1::East', id: 's1', element: 'East', label: 'Stock[East]', unit: 'u' },
      { key: 's1::West', id: 's1', element: 'West', label: 'Stock[West]', unit: 'u' },
    ]);
  });

  test('a 2-dimensional subscripted variable expands into one series per composite element', () => {
    const model = {
      subscriptRanges: [
        { id: 'region', name: 'Region', elements: ['East', 'West'] },
        { id: 'product', name: 'Product', elements: ['Widget'] },
      ],
      stocks: [{ id: 's1', name: 'Stock', units: 'u', subscripts: ['region', 'product'] }],
      flows: [], auxiliaries: [],
    };
    const result = { timeSeries: { s1: [{ 'East|Widget': 1, 'West|Widget': 2 }] } };
    expect(expandSeries(result, model)).toEqual([
      { key: 's1::East|Widget', id: 's1', element: 'East|Widget', label: 'Stock[East, Widget]', unit: 'u' },
      { key: 's1::West|Widget', id: 's1', element: 'West|Widget', label: 'Stock[West, Widget]', unit: 'u' },
    ]);
  });

  test('buildChartData reads a composite-key element out of the raw per-step object correctly', () => {
    const model = {
      subscriptRanges: [
        { id: 'region', name: 'Region', elements: ['East', 'West'] },
        { id: 'product', name: 'Product', elements: ['Widget'] },
      ],
      stocks: [{ id: 's1', name: 'Stock', units: 'u', subscripts: ['region', 'product'] }],
      flows: [], auxiliaries: [],
    };
    const result = {
      timeAxis: [0, 1],
      timeSeries: { s1: [{ 'East|Widget': 10 }, { 'East|Widget': 20 }] },
    };
    const seriesList = expandSeries(result, model).filter(s => s.element === 'East|Widget');
    const data = buildChartData(result, seriesList, {});
    expect(data.map(r => r['s1::East|Widget'])).toEqual([10, 20]);
  });
});

// 4A (FN-25, widened): run-comparison merge helpers.
describe('mergeComparisonData', () => {
  test('merges one comparison run into cmp_<id>_<key> columns, aligned by exact time match', () => {
    const base = [{ time: 0, pop: 10 }, { time: 1, pop: 20 }];
    const comparisons = [{ id: 'r1', chartData: [{ time: 0, pop: 100 }, { time: 1, pop: 200 }] }];
    const merged = mergeComparisonData(base, comparisons);
    expect(merged).toEqual([
      { time: 0, pop: 10, cmp_r1_pop: 100 },
      { time: 1, pop: 20, cmp_r1_pop: 200 },
    ]);
  });

  test('merges multiple comparison runs independently, each under its own id', () => {
    const base = [{ time: 0, pop: 10 }];
    const comparisons = [
      { id: 'r1', chartData: [{ time: 0, pop: 100 }] },
      { id: 'r2', chartData: [{ time: 0, pop: 999 }] },
    ];
    const merged = mergeComparisonData(base, comparisons);
    expect(merged).toEqual([{ time: 0, pop: 10, cmp_r1_pop: 100, cmp_r2_pop: 999 }]);
  });

  // The core correctness fix 4A calls for: a comparison run recorded under
  // a different SAVEPER/startTime (3D) doesn't line up 1:1 by row index —
  // matching must be by TIME VALUE, leaving no cmp_ columns for a base
  // timestamp the comparison never recorded.
  test('a base timestamp with no matching comparison row gets no cmp_ columns (not a misaligned value)', () => {
    const base = [{ time: 0, pop: 10 }, { time: 0.5, pop: 15 }, { time: 1, pop: 20 }];
    const comparisons = [{ id: 'r1', chartData: [{ time: 0, pop: 100 }, { time: 1, pop: 200 }] }]; // coarser SAVEPER, no row at t=0.5
    const merged = mergeComparisonData(base, comparisons);
    expect(merged[0].cmp_r1_pop).toBe(100);
    expect(merged[1].cmp_r1_pop).toBeUndefined();
    expect(merged[2].cmp_r1_pop).toBe(200);
  });

  test('no comparisons returns the original array unchanged (reference-stable no-op)', () => {
    const base = [{ time: 0, pop: 10 }];
    expect(mergeComparisonData(base, [])).toBe(base);
    expect(mergeComparisonData(base, undefined)).toBe(base);
  });

  test('never mutates the input base array', () => {
    const base = [{ time: 0, pop: 10 }];
    mergeComparisonData(base, [{ id: 'r1', chartData: [{ time: 0, pop: 100 }] }]);
    expect(base[0]).toEqual({ time: 0, pop: 10 });
  });
});

describe('mergeBaselineData', () => {
  test('merges under the legacy baseline_ prefix, aligned by time value', () => {
    const base = [{ time: 0, pop: 10 }, { time: 1, pop: 20 }];
    const baselineChartData = [{ time: 0, pop: 5 }, { time: 1, pop: 8 }];
    expect(mergeBaselineData(base, baselineChartData)).toEqual([
      { time: 0, pop: 10, baseline_pop: 5 },
      { time: 1, pop: 20, baseline_pop: 8 },
    ]);
  });

  // Regression: the pre-4A merge paired rows by INDEX (chartData.map((row,
  // i) => baselineChartData[i])), which silently mispairs whenever the two
  // runs' time axes don't line up 1:1 — e.g. a baseline saved before a
  // SAVEPER change was applied to the live model.
  test('a baseline with a coarser time axis than the current run aligns by value, not index', () => {
    const base = [{ time: 0, pop: 10 }, { time: 0.5, pop: 12 }, { time: 1, pop: 20 }];
    const baselineChartData = [{ time: 0, pop: 5 }, { time: 1, pop: 8 }]; // half as many rows
    const merged = mergeBaselineData(base, baselineChartData);
    // Index-based merge would have wrongly paired base[1] (t=0.5) with
    // baselineChartData[1] (t=1, value 8) — value-based alignment correctly
    // finds no match for t=0.5 at all.
    expect(merged[0].baseline_pop).toBe(5);
    expect(merged[1].baseline_pop).toBeUndefined();
    expect(merged[2].baseline_pop).toBe(8);
  });
});

describe('comparisonLineStyle', () => {
  test('slot 0 matches the legacy single-baseline look (solid, opacity 0.55)', () => {
    expect(comparisonLineStyle(0)).toEqual({ strokeDasharray: undefined, opacity: 0.55 });
  });

  test('later slots are visually distinct from each other and from slot 0', () => {
    const styles = [0, 1, 2].map(comparisonLineStyle);
    const serialized = styles.map(s => `${s.strokeDasharray}|${s.opacity}`);
    expect(new Set(serialized).size).toBe(3);
  });

  // Every tier must be distinct: two comparison runs drawn identically
  // is a chart that lies, and a published simulator with more cases than
  // tiers produced exactly that.
  test('every tier is distinct from every other', () => {
    const styles = [];
    for (let i = 0; i < MAX_DISTINGUISHABLE_COMPARISONS; i++) styles.push(comparisonLineStyle(i));
    const serialized = styles.map(s => `${s.strokeDasharray}|${s.opacity}`);
    expect(new Set(serialized).size).toBe(styles.length);
  });

  test('an index beyond the defined slots reuses the last style instead of throwing', () => {
    expect(() => comparisonLineStyle(10)).not.toThrow();
    expect(comparisonLineStyle(10)).toEqual(comparisonLineStyle(MAX_DISTINGUISHABLE_COMPARISONS - 1));
  });
});

describe('comparisonRunBadge', () => {
  test('numbers runs 1-based ("R1", "R2", …) matching their position in comparisonRuns', () => {
    expect(comparisonRunBadge(0)).toBe('R1');
    expect(comparisonRunBadge(1)).toBe('R2');
    expect(comparisonRunBadge(2)).toBe('R3');
  });
});

// The consolidated segment reading: one series combining the elements, for
// the published simulator's "All segments" option.
const segmentModel = {
  subscriptRanges: [{ id: 'seg', name: 'Segment', elements: ['East', 'West'] }],
  stocks: [{ id: 'pop', name: 'Population', units: 'people', subscripts: ['seg'] }],
  auxiliaries: [
    { id: 'price', name: 'Price', units: '£/person', subscripts: ['seg'] },
    { id: 'total', name: 'Total customers', units: 'people' },
  ],
  flows: [],
};

describe('buildAggregateSeries', () => {
  const result = {
    timeAxis: [0, 1],
    timeSeries: {
      pop: [{ East: 1, West: 2 }, { East: 3, West: 5 }],
      price: [{ East: 2, West: 4 }, { East: 4, West: 8 }],
      total: [10, 20],
    },
  };

  test('one combined series per subscripted variable, with its elements and rules', () => {
    const series = buildAggregateSeries(result, segmentModel);
    expect(series.map(s => s.id)).toEqual(['pop', 'price']);
    expect(series[0]).toMatchObject({
      key: `pop::${ALL_SEGMENTS}`,
      element: ALL_SEGMENTS,
      label: 'Population (all segments)',
      aggregate: 'sum',
      elements: ['East', 'West'],
    });
    // £/person is a per-unit figure, so its consolidated line is an average.
    expect(series[1].aggregate).toBe('mean');
  });

  test('a model with no subscripted variables has nothing to combine', () => {
    expect(buildAggregateSeries(result, { stocks: [], flows: [], auxiliaries: [{ id: 'total', name: 'Total', units: 'people' }] })).toEqual([]);
  });

  test('buildChartData sums or averages the elements at each step', () => {
    const series = buildAggregateSeries(result, segmentModel);
    const data = buildChartData(result, series, {});
    expect(data.map(r => r[`pop::${ALL_SEGMENTS}`])).toEqual([3, 8]);
    expect(data.map(r => r[`price::${ALL_SEGMENTS}`])).toEqual([3, 6]);
  });

  test('a missing element is left out of that step rather than turning the line into NaN', () => {
    const sparse = {
      timeAxis: [0, 1],
      timeSeries: { pop: [{ East: 1, West: 2 }, { East: 3 }] },
    };
    const series = buildAggregateSeries(sparse, segmentModel).filter(s => s.id === 'pop');
    expect(buildChartData(sparse, series, {}).map(r => r[`pop::${ALL_SEGMENTS}`])).toEqual([3, 3]);
  });
});

describe('segmentChoicesFor', () => {
  test('lists every element in model order, after an All segments option', () => {
    const choices = segmentChoicesFor([
      { id: 'pop', element: 'East' },
      { id: 'pop', element: 'West' },
      { id: 'price', element: 'East' },
    ]);
    expect(choices).toEqual([
      { value: ALL_SEGMENTS, label: 'All segments' },
      { value: 'East', label: 'East' },
      { value: 'West', label: 'West' },
    ]);
  });

  test('a composite element reads as comma-separated dimensions', () => {
    const choices = segmentChoicesFor([{ id: 'pop', element: 'East|Widget' }]);
    expect(choices).toEqual([{ value: 'East|Widget', label: 'East, Widget' }]);
  });

  test('one element needs no All segments option, and no elements means no picker', () => {
    expect(segmentChoicesFor([{ id: 'pop', element: 'East' }])).toEqual([{ value: 'East', label: 'East' }]);
    expect(segmentChoicesFor([{ id: 'total', element: null }])).toEqual([]);
  });

  test('the editor adds "Each segment separately" first, as its default reading', () => {
    expect(segmentChoicesFor([{ id: 'pop', element: 'East' }, { id: 'pop', element: 'West' }], { separate: true })).toEqual([
      { value: SEPARATE_SEGMENTS, label: 'Each segment separately' },
      { value: ALL_SEGMENTS, label: 'All segments' },
      { value: 'East', label: 'East' },
      { value: 'West', label: 'West' },
    ]);
  });
});

describe('seriesForSegment', () => {
  const whole = { key: 'total', id: 'total', element: null };
  const east = { key: 'pop::East', id: 'pop', element: 'East' };
  const west = { key: 'pop::West', id: 'pop', element: 'West' };
  const combined = { key: `pop::${ALL_SEGMENTS}`, id: 'pop', element: ALL_SEGMENTS, aggregate: 'sum' };

  test('a chosen element keeps whole-variable series and that element only', () => {
    expect(seriesForSegment([whole, east, west], [combined], 'East')).toEqual([whole, east]);
  });

  test('All segments swaps the elements for the combined series in their place', () => {
    expect(seriesForSegment([whole, east, west], [combined], ALL_SEGMENTS)).toEqual([whole, combined]);
  });

  test('no choice means no filter', () => {
    expect(seriesForSegment([whole, east, west], [combined], null)).toEqual([whole, east, west]);
  });

  test('"Each segment separately" keeps every element', () => {
    expect(seriesForSegment([whole, east, west], [combined], SEPARATE_SEGMENTS)).toEqual([whole, east, west]);
  });
});

// C: prefills SaveSliderRunDialog's default name.
describe('describeOverrides', () => {
  const model = {
    stocks: [{ id: 's1', name: 'population' }],
    flows: [], auxiliaries: [],
    constants: [{ id: 'c1', name: 'growth_rate' }],
  };

  test('a single override', () => {
    expect(describeOverrides(model, { c1: 0.15 })).toBe('growth_rate = 0.15');
  });

  test('multiple overrides, comma-joined, insertion order preserved', () => {
    expect(describeOverrides(model, { s1: 500, c1: 0.15 })).toBe('population = 500, growth_rate = 0.15');
  });

  test('an id with no matching variable in the model falls back to the raw id', () => {
    expect(describeOverrides(model, { unknown_id: 42 })).toBe('unknown_id = 42');
  });

  test('undefined or empty overrides return an empty string', () => {
    expect(describeOverrides(model, undefined)).toBe('');
    expect(describeOverrides(model, {})).toBe('');
  });

  // A subscripted constant's per-element override key is 'id::element' —
  // the element still displays even though the name lookup is keyed on
  // the base id.
  test('a subscripted per-element override key names the element too', () => {
    expect(describeOverrides(model, { 'c1::North': 0.2 })).toBe('growth_rate[North] = 0.2');
  });
});

describe('subModelIdFor', () => {
  const model = {
    stocks: [{ id: 's1', name: 'Inventory', subModelId: 'sm1' }],
    flows: [{ id: 'f1', name: 'Rate' }],
    auxiliaries: [], constants: [{ id: 'c1', name: 'Growth', subModelId: 'sm2' }],
  };

  test('resolves a stock/constant\'s subModelId', () => {
    expect(subModelIdFor('s1', model)).toBe('sm1');
    expect(subModelIdFor('c1', model)).toBe('sm2');
  });

  test('a variable with no sub-model returns null', () => {
    expect(subModelIdFor('f1', model)).toBeNull();
  });

  test('falls back to the legacy sectorId field', () => {
    const legacy = { stocks: [{ id: 's1', sectorId: 'sec1' }], flows: [], auxiliaries: [], constants: [] };
    expect(subModelIdFor('s1', legacy)).toBe('sec1');
  });

  test('an unknown id returns null, not a crash', () => {
    expect(subModelIdFor('nope', model)).toBeNull();
  });
});

describe('groupBySubModel', () => {
  const items = [
    { key: 's1', id: 's1' }, { key: 'f1', id: 'f1' }, { key: 'c1', id: 'c1' },
  ];

  test('returns null when the model defines no sub-models at all', () => {
    const model = { stocks: [{ id: 's1' }], flows: [{ id: 'f1' }], auxiliaries: [], constants: [{ id: 'c1' }] };
    expect(groupBySubModel(items, model)).toBeNull();
  });

  test('returns null when sub-models exist but nothing is assigned to them (would collapse to one bucket)', () => {
    const model = {
      subModels: [{ id: 'sm1', name: 'Sub A' }],
      stocks: [{ id: 's1' }], flows: [{ id: 'f1' }], auxiliaries: [], constants: [{ id: 'c1' }],
    };
    expect(groupBySubModel(items, model)).toBeNull();
  });

  test('groups items by sub-model, in model.subModels order, with a trailing Ungrouped bucket', () => {
    const model = {
      subModels: [{ id: 'sm2', name: 'Sub B' }, { id: 'sm1', name: 'Sub A' }],
      stocks: [{ id: 's1', subModelId: 'sm1' }],
      flows: [{ id: 'f1', subModelId: 'sm2' }],
      auxiliaries: [],
      constants: [{ id: 'c1' }], // ungrouped
    };
    const groups = groupBySubModel(items, model);
    expect(groups.map(g => g.subModel?.name ?? 'Ungrouped')).toEqual(['Sub B', 'Sub A', 'Ungrouped']);
    expect(groups[0].items).toEqual([{ key: 'f1', id: 'f1' }]);
    expect(groups[1].items).toEqual([{ key: 's1', id: 's1' }]);
    expect(groups[2].items).toEqual([{ key: 'c1', id: 'c1' }]);
  });

  test('a sub-model with no matching items at all collapses to a single remaining bucket, which is itself "nothing to separate" -> null', () => {
    const model = {
      subModels: [{ id: 'sm1', name: 'Sub A' }, { id: 'sm2', name: 'Sub B (empty)' }],
      stocks: [{ id: 's1', subModelId: 'sm1' }],
      flows: [{ id: 'f1', subModelId: 'sm1' }],
      auxiliaries: [], constants: [{ id: 'c1', subModelId: 'sm1' }],
    };
    expect(groupBySubModel(items, model)).toBeNull();
  });

  test('an empty sub-model group is omitted from the result while other non-empty groups still render', () => {
    const model = {
      subModels: [{ id: 'sm1', name: 'Sub A' }, { id: 'sm2', name: 'Sub B (empty)' }],
      stocks: [{ id: 's1', subModelId: 'sm1' }],
      flows: [{ id: 'f1' }], // ungrouped — keeps this from collapsing to one bucket
      auxiliaries: [], constants: [{ id: 'c1', subModelId: 'sm1' }],
    };
    const groups = groupBySubModel(items, model);
    expect(groups.map(g => g.subModel?.name ?? 'Ungrouped')).toEqual(['Sub A', 'Ungrouped']);
  });

  test('resolveId callback: resolves via a different field than "id" (e.g. a parameter row\'s baseId)', () => {
    const model = {
      subModels: [{ id: 'sm1', name: 'Sub A' }],
      stocks: [{ id: 's1', subModelId: 'sm1' }], flows: [], auxiliaries: [], constants: [{ id: 'c1' }],
    };
    const rows = [{ id: 's1::North', baseId: 's1' }, { id: 'c1', baseId: 'c1' }];
    const groups = groupBySubModel(rows, model, r => r.baseId);
    expect(groups[0].items).toEqual([{ id: 's1::North', baseId: 's1' }]);
    expect(groups[1].subModel).toBeNull();
    expect(groups[1].items).toEqual([{ id: 'c1', baseId: 'c1' }]);
  });
});

describe('maskToGroup', () => {
  test('hides everything outside the group, on top of any already-hidden keys', () => {
    const allSeries = [{ key: 'a' }, { key: 'b' }, { key: 'c' }];
    const groupSeries = [{ key: 'a' }];
    const masked = maskToGroup(new Set(['a']), allSeries, groupSeries);
    // 'a' is in the group but was already hidden by the user — stays hidden.
    expect(masked).toEqual(new Set(['a', 'b', 'c']));
  });

  test('a group series stays visible when not already hidden', () => {
    const allSeries = [{ key: 'a' }, { key: 'b' }];
    const groupSeries = [{ key: 'a' }];
    const masked = maskToGroup(new Set(), allSeries, groupSeries);
    expect(masked).toEqual(new Set(['b']));
  });
});

// The modeller's own output sections (engine/outputGroups.js) take precedence
// over sub-model grouping, but only once they have arranged outputs: a model
// that was migrated on read keeps its sub-model headings.
describe('groupBySection', () => {
  const base = () => ({
    stocks: [{ id: 's1', name: 'Cash', subModelId: 'sm1' }, { id: 's2', name: 'Debt', subModelId: 'sm2' }],
    flows: [], auxiliaries: [{ id: 'a1', name: 'Margin', subModelId: 'sm2' }],
    constants: [],
    subModels: [{ id: 'sm1', name: 'One' }, { id: 'sm2', name: 'Two' }],
    experimentDefaults: { outputVariables: ['s1', 's2', 'a1'] },
  });
  const items = [{ key: 's2', id: 's2' }, { key: 's1', id: 's1' }, { key: 'a1', id: 'a1' }];

  test('without authored sections it returns null, leaving the caller on sub-model grouping', () => {
    expect(groupBySection(items, base())).toBeNull();
  });

  test('section order wins over recorded order, and empty sections are skipped', () => {
    const m = {
      ...base(),
      outputGroups: [
        { id: 'g1', name: 'Cash & funding', variableIds: ['s1'] },
        { id: 'g2', name: 'Empty', variableIds: [] },
        { id: 'g3', name: 'Margin', variableIds: ['a1', 's2'] },
      ],
    };
    const groups = groupBySection(items, m);
    expect(groups.map(g => g.section.name)).toEqual(['Cash & funding', 'Margin']);
    // Section order, and then the row order the modeller set inside each
    // section (g3 lists a1 before s2), not the order the run recorded.
    expect(groups.map(g => g.items.map(i => i.key))).toEqual([['s1'], ['a1', 's2']]);
  });

  test('an output no section covers lands in the synthetic "Other" section', () => {
    // buildOutputSections (engine/outputGroups.js) appends that section for a
    // curated output no group names — a transition state, e.g. the
    // sensitivity panel unioning an output into the flat list.
    const m = {
      ...base(),
      outputGroups: [
        { id: 'g1', name: 'Cash', variableIds: ['s1'] },
        { id: 'g2', name: 'Margin', variableIds: ['a1'] },
      ],
    };
    const groups = groupBySection(items, m);
    expect(groups.at(-1).section.name).toBe('Other');
    expect(groups.at(-1).items.map(i => i.key)).toEqual(['s2']);
  });

  test('a recorded series outside the curated outputs gets an unlabelled group of its own', () => {
    const m = {
      ...base(),
      outputGroups: [
        { id: 'g1', name: 'Cash', variableIds: ['s1'] },
        { id: 'g2', name: 'Margin', variableIds: ['a1', 's2'] },
      ],
    };
    const groups = groupBySection([...items, { key: 'unrecorded', id: 'unrecorded' }], m);
    expect(groups.at(-1).section).toBeNull();
    expect(groups.at(-1).items.map(i => i.key)).toEqual(['unrecorded']);
  });

  test('subscripted elements follow their base variable into its section', () => {
    const m = {
      ...base(),
      outputGroups: [
        { id: 'g1', name: 'Cash', variableIds: ['s1'] },
        { id: 'g2', name: 'Debt', variableIds: ['s2'] },
      ],
    };
    const groups = groupBySection(
      [{ key: 's2::east', id: 's2' }, { key: 's2::west', id: 's2' }, { key: 's1', id: 's1' }],
      m,
    );
    expect(groups.map(g => g.items.map(i => i.key))).toEqual([['s1'], ['s2::east', 's2::west']]);
  });
});

describe('orderColumnsBySection', () => {
  const model = () => ({
    stocks: [{ id: 's1', name: 'Cash' }, { id: 's2', name: 'Debt' }],
    flows: [], auxiliaries: [{ id: 'a1', name: 'Margin' }], constants: [],
    outputGroups: [
      { id: 'g1', name: 'Cash & funding', variableIds: ['s1'] },
      { id: 'g2', name: 'Margin', variableIds: ['a1', 's2'] },
    ],
  });
  const columns = () => [
    { id: 'a1', element: null, label: 'Margin' },
    { id: 's1', element: null, label: 'Cash' },
    { id: 's2', element: 'east', label: 'Debt[east]' },
    { id: 's2', element: 'west', label: 'Debt[west]' },
  ];

  test('reorders columns into section order and reports each group with its columns', () => {
    const out = orderColumnsBySection(columns(), model());
    expect(out.items.map(c => c.label)).toEqual(['Cash', 'Margin', 'Debt[east]', 'Debt[west]']);
    expect(out.groups.map(g => [g.section.name, g.items.length])).toEqual([['Cash & funding', 1], ['Margin', 3]]);
  });

  test('a column no section names goes last, unlabelled', () => {
    const out = orderColumnsBySection([...columns(), { id: 'stray', element: null, label: 'Stray' }], model());
    expect(out.items.at(-1).label).toBe('Stray');
    expect(out.groups.at(-1).section).toBeNull();
  });

  test('nothing to separate (one section holds everything) keeps the flat table', () => {
    const one = { ...model(), outputGroups: [{ id: 'g1', name: 'All', variableIds: ['a1', 's1', 's2'] }] };
    expect(orderColumnsBySection(columns(), one)).toBeNull();
  });

  test('no authored sections keeps the flat table', () => {
    const plain = { ...model(), outputGroups: [] };
    expect(orderColumnsBySection(columns(), plain)).toBeNull();
  });
});
