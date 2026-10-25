import { describe, test, expect } from 'vitest';
import {
  buildOutputSections, normaliseOutputGroups, outputsOf, sectionIdOf, tickedOutputIds,
  addOutputGroup, renameOutputGroup, removeOutputGroup, moveOutputGroup,
  addToOutputGroup, removeFromOutputGroups, moveInOutputGroup,
  materialiseSections, withOutputGroups, withTickedOutputs, hasAuthoredSections, nextGroupId,
  NO_SUB_MODEL_NAME, UNGROUPED_SECTION_NAME,
} from '../../src/engine/outputGroups.js';

// Two separate questions: which variables are outputs (the ticked flat list)
// and how they are arranged (sections, or the sub-models when none are
// authored). A section never makes a variable an output.
function model(over = {}) {
  return {
    stocks: [{ id: 's1', subModelId: 'sm1' }, { id: 's2', subModelId: 'sm2' }],
    flows: [{ id: 'f1' }],
    auxiliaries: [{ id: 'a1', subModelId: 'sm1' }, { id: 'a2' }],
    constants: [{ id: 'c1' }],
    subModels: [{ id: 'sm1', name: 'Bills' }, { id: 'sm2', name: 'Emissions' }],
    experimentDefaults: { outputVariables: [] },
    ...over,
  };
}

describe('which outputs are shown', () => {
  test('the ticked list is the output set, in its own order, known ids only, no duplicates', () => {
    const m = model({ experimentDefaults: { outputVariables: ['f1', 'gone', 's2', 'f1', 'c1'] } });
    expect(tickedOutputIds(m)).toEqual(['f1', 's2']);
    expect(outputsOf(m)).toEqual(['s2', 'f1']);
  });

  test('a model with no list at all shows everything, as it always has', () => {
    const m = model({ experimentDefaults: {} });
    expect(tickedOutputIds(m)).toEqual(['s1', 's2', 'f1', 'a1', 'a2']);
  });

  test('an empty list shows nothing', () => {
    expect(outputsOf(model())).toEqual([]);
  });

  test('an unticked variable in a section stays out of the outputs', () => {
    const m = model({
      experimentDefaults: { outputVariables: ['s1'] },
      outputGroups: [{ id: 'g1', name: 'Cash', variableIds: ['s1', 's2'] }],
    });
    expect(outputsOf(m)).toEqual(['s1']);
  });
});

describe('sub-models as the default arrangement', () => {
  test('one section per sub-model with ticked outputs, in sub-model order, then the rest', () => {
    const m = model({ experimentDefaults: { outputVariables: ['s2', 'f1', 'a1', 'a2'] } });
    const sections = buildOutputSections(m);
    expect(sections.map(s => s.name)).toEqual(['Bills', 'Emissions', NO_SUB_MODEL_NAME]);
    expect(sections[0].variableIds).toEqual(['a1']);
    expect(sections[1].variableIds).toEqual(['s2']);
    expect(sections[2].variableIds).toEqual(['f1', 'a2']);
  });

  test('a model with no sub-models and no sections reads as one "Outputs" section', () => {
    const m = model({ subModels: undefined, experimentDefaults: { outputVariables: ['f1'] } });
    expect(buildOutputSections(m)).toEqual([{ id: null, name: 'Outputs', variableIds: ['f1'] }]);
  });

  test('the legacy flat list is not a section: no outputGroups means not authored', () => {
    expect(hasAuthoredSections(model({ experimentDefaults: { outputVariables: ['a1'] } }))).toBe(false);
    expect(normaliseOutputGroups(model({ experimentDefaults: { outputVariables: ['a1'] } }))).toEqual([]);
  });
});

describe('authored sections', () => {
  const authored = (over = {}) => model({
    experimentDefaults: { outputVariables: ['a1', 's1', 's2', 'f1'] },
    outputGroups: [
      { id: 'g1', name: 'Cash', variableIds: ['a1', 's1'] },
      { id: 'g2', name: 'Customers', variableIds: ['s2'] },
    ],
    ...over,
  });

  test('section order and row order are the authored order', () => {
    expect(outputsOf(authored())).toEqual(['a1', 's1', 's2', 'f1']);
    expect(buildOutputSections(authored()).map(s => s.name)).toEqual(['Cash', 'Customers', UNGROUPED_SECTION_NAME]);
  });

  test('a variable in two sections stays in the first', () => {
    const m = authored({ outputGroups: [
      { id: 'g1', name: 'Cash', variableIds: ['s1'] },
      { id: 'g2', name: 'Other', variableIds: ['s1', 's2'] },
    ] });
    expect(sectionIdOf(m, 's1')).toBe('g1');
    expect(outputsOf(m).filter(id => id === 's1')).toHaveLength(1);
  });

  test('an empty section is kept, so it can be filled, and shows no rows', () => {
    const m = authored({ outputGroups: [{ id: 'g1', name: 'Empty', variableIds: [] }] });
    expect(buildOutputSections(m)[0]).toEqual({ id: 'g1', name: 'Empty', variableIds: [] });
  });

  test('an output no section names lands in the trailing section', () => {
    const m = authored({ outputGroups: [{ id: 'g1', name: 'Cash', variableIds: ['a1'] }] });
    expect(buildOutputSections(m).at(-1)).toEqual({ id: null, name: UNGROUPED_SECTION_NAME, variableIds: ['s1', 's2', 'f1'] });
  });

  test('no trailing section when every ticked output is in a section', () => {
    const m = authored({ outputGroups: [{ id: 'g1', name: 'All', variableIds: ['a1', 's1', 's2', 'f1'] }] });
    expect(buildOutputSections(m).map(s => s.name)).toEqual(['All']);
  });

  test('constants are not outputs, even when a section names one', () => {
    const m = authored({ outputGroups: [{ id: 'g1', name: 'Odd', variableIds: ['c1'] }] });
    expect(outputsOf(m)).not.toContain('c1');
  });

  test('a section naming a variable the model no longer has still reads, and renders nothing for it', () => {
    const m = authored({ outputGroups: [{ id: 'g1', name: 'Cash', variableIds: ['gone', 'a1'] }] });
    expect(buildOutputSections(m)[0].variableIds).toEqual(['a1']);
  });

  test('malformed groups and ids do not throw; non-string ids are dropped', () => {
    const m = authored({ outputGroups: [null, { name: 'x', variableIds: [42, 'a1', null] }, 'junk'] });
    expect(() => buildOutputSections(m)).not.toThrow();
    expect(outputsOf(m)).toContain('a1');
    expect(outputsOf(m).every(id => typeof id === 'string')).toBe(true);
  });
});

describe('editing the arrangement', () => {
  const groups = () => [
    { id: 'g1', name: 'Cash', variableIds: ['a1', 's1'] },
    { id: 'g2', name: 'Customers', variableIds: ['s2'] },
  ];

  test('a new section gets a stable, collision-free id and an empty body', () => {
    expect(nextGroupId(groups())).toBe('grp_1');
    expect(addOutputGroup(groups()).at(-1)).toMatchObject({ name: 'New section', variableIds: [] });
  });

  test('renaming and moving sections touch only the name or the order', () => {
    expect(renameOutputGroup(groups(), 'g1', 'Liquidity')[0].name).toBe('Liquidity');
    expect(moveOutputGroup(groups(), 'g2', -1).map(g => g.id)).toEqual(['g2', 'g1']);
    expect(moveOutputGroup(groups(), 'g1', -1).map(g => g.id)).toEqual(['g1', 'g2']);
  });

  test('moving a variable into another section moves it, never two places', () => {
    const next = addToOutputGroup(groups(), 'g2', 'a1');
    expect(next[0].variableIds).toEqual(['s1']);
    expect(next[1].variableIds).toEqual(['s2', 'a1']);
  });

  test('removing a variable from a section leaves it ticked, in the trailing section', () => {
    const next = removeFromOutputGroups(groups(), 'a1');
    expect(next[0].variableIds).toEqual(['s1']);
  });

  test('reordering inside a section swaps neighbours and clamps the ends', () => {
    expect(moveInOutputGroup(groups(), 'g1', 's1', -1)[0].variableIds).toEqual(['s1', 'a1']);
    expect(moveInOutputGroup(groups(), 'g1', 'a1', -1)[0].variableIds).toEqual(['a1', 's1']);
  });

  test('deleting a section keeps its variables ticked; they fall to the trailing section', () => {
    expect(removeOutputGroup(groups(), 'g1').map(g => g.id)).toEqual(['g2']);
  });
});

describe('writing the arrangement and the ticks', () => {
  test('withOutputGroups writes the sections, and ticks any variable a section now names', () => {
    const m = model({ experimentDefaults: { outputVariables: ['a1'] } });
    const written = withOutputGroups(m, [{ id: 'g1', name: 'Cash', variableIds: ['s1', 'a1'] }]);
    expect(written.outputGroups).toEqual([{ id: 'g1', name: 'Cash', variableIds: ['s1', 'a1'] }]);
    expect(written.experimentDefaults.outputVariables).toEqual(['a1', 's1']);
  });

  test('withOutputGroups never unticks: an output left out of every section stays an output', () => {
    const m = model({ experimentDefaults: { outputVariables: ['a1', 'f1'] } });
    const written = withOutputGroups(m, []);
    expect(written.experimentDefaults.outputVariables).toEqual(['a1', 'f1']);
  });

  test('writing keeps other experiment settings', () => {
    const m = model({ experimentDefaults: { outputVariables: [], stopTime: 10 } });
    expect(withOutputGroups(m, []).experimentDefaults.stopTime).toBe(10);
  });

  test('a variable the model no longer has is not written into the list', () => {
    const m = model({ experimentDefaults: { outputVariables: ['a1'] } });
    const written = withOutputGroups(m, [{ id: 'g1', name: 'x', variableIds: ['gone'] }]);
    expect(written.experimentDefaults.outputVariables).toEqual(['a1']);
  });

  test('withTickedOutputs sets the list and keeps the arrangement', () => {
    const m = model({ outputGroups: [{ id: 'g1', name: 'Cash', variableIds: ['s1'] }] });
    const written = withTickedOutputs(m, ['s1', 's1', 'bogus', 'a2']);
    expect(written.experimentDefaults.outputVariables).toEqual(['s1', 'a2']);
    expect(written.outputGroups).toEqual(m.outputGroups);
  });

  test('materialiseSections keeps an arranged model as it is, unticked variables included', () => {
    const m = model({ experimentDefaults: { outputVariables: ['s1'] }, outputGroups: [{ id: 'g1', name: 'Cash', variableIds: ['s1', 's2'] }] });
    expect(materialiseSections(m)).toEqual([{ id: 'g1', name: 'Cash', variableIds: ['s1', 's2'] }]);
  });

  test('materialiseSections copies the sub-model arrangement for a model not yet arranged', () => {
    const m = model({ experimentDefaults: { outputVariables: ['s1', 'f1'] } });
    expect(materialiseSections(m).map(s => [s.id, s.name, s.variableIds])).toEqual([
      ['sm1', 'Bills', ['s1']],
      ['grp_1', NO_SUB_MODEL_NAME, ['f1']],
    ]);
  });
});
