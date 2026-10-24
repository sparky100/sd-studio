import { describe, test, expect } from 'vitest';
import {
  buildOutputSections, normaliseOutputGroups, outputsOf, sectionIdOf,
  addOutputGroup, renameOutputGroup, removeOutputGroup, moveOutputGroup,
  addToOutputGroup, removeFromOutputGroups, moveInOutputGroup,
  materialiseSections, withOutputGroups, hasAuthoredSections, nextGroupId,
  DEFAULT_OUTPUT_GROUP_ID, DEFAULT_OUTPUT_GROUP_NAME, UNGROUPED_SECTION_NAME,
} from '../../src/engine/outputGroups.js';

// Output groups are the model's curated, ordered sections of outputs. The
// rules pinned here are the ones every surface depends on: one section order,
// one flat list derived from it, a variable in at most one group, and a file
// written before groups existed still reading exactly as it did.
function model(over = {}) {
  return {
    stocks: [{ id: 's1' }, { id: 's2' }],
    flows: [{ id: 'f1' }],
    auxiliaries: [{ id: 'a1' }, { id: 'a2' }],
    constants: [{ id: 'c1' }],
    experimentDefaults: { outputVariables: [] },
    ...over,
  };
}

describe('output groups — reading a model written before groups existed', () => {
  // The flat list predates groups. Reading one must not lose or reorder it;
  // the model is only rewritten when it is next saved.
  test('the flat output list becomes one group, in exactly its order', () => {
    const m = model({ experimentDefaults: { outputVariables: ['f1', 's2', 'a1'] } });
    expect(normaliseOutputGroups(m)).toEqual([
      { id: DEFAULT_OUTPUT_GROUP_ID, name: DEFAULT_OUTPUT_GROUP_NAME, variableIds: ['f1', 's2', 'a1'] },
    ]);
    expect(outputsOf(m)).toEqual(['f1', 's2', 'a1']);
  });

  test('a model with no outputGroups and no flat list has no sections', () => {
    expect(normaliseOutputGroups(model())).toEqual([]);
    expect(buildOutputSections(model())).toEqual([]);
    expect(outputsOf(model())).toEqual([]);
  });

  test('an authored empty group list falls back to the flat list, not to nothing', () => {
    // outputGroups: [] is what a model saved before the editor existed looks
    // like after a round trip; treating it as "nothing curated" would blank
    // the Results table of a model that had outputs.
    const m = model({ outputGroups: [], experimentDefaults: { outputVariables: ['a1'] } });
    expect(outputsOf(m)).toEqual(['a1']);
  });

  test('duplicates in the flat list are collapsed, first position kept', () => {
    const m = model({ experimentDefaults: { outputVariables: ['a1', 's1', 'a1'] } });
    expect(outputsOf(m)).toEqual(['a1', 's1']);
  });
});

describe('output groups — authored groups', () => {
  const authored = () => model({
    outputGroups: [
      { id: 'g1', name: 'Cash', variableIds: ['a1', 's1'] },
      { id: 'g2', name: 'Customers', variableIds: ['s2'] },
    ],
    experimentDefaults: { outputVariables: ['a1', 's1', 's2'] },
  });

  test('section order and row order are the authored order', () => {
    expect(buildOutputSections(authored())).toEqual([
      { id: 'g1', name: 'Cash', variableIds: ['a1', 's1'] },
      { id: 'g2', name: 'Customers', variableIds: ['s2'] },
    ]);
    // Row order differs from the flat list and from model order: the groups win.
    expect(outputsOf(authored())).toEqual(['a1', 's1', 's2']);
    const reversed = model({
      outputGroups: [
        { id: 'g1', name: 'Cash', variableIds: ['s1', 'a1'] },
      ],
    });
    expect(outputsOf(reversed)).toEqual(['s1', 'a1']);
  });

  test('a variable in two groups stays in the first — order, not duplication', () => {
    const m = model({
      outputGroups: [
        { id: 'g1', name: 'One', variableIds: ['s1', 'a1'] },
        { id: 'g2', name: 'Two', variableIds: ['a1', 's2'] },
      ],
    });
    expect(buildOutputSections(m).map(s => s.variableIds)).toEqual([['s1', 'a1'], ['s2']]);
    expect(outputsOf(m)).toEqual(['s1', 'a1', 's2']);
    expect(sectionIdOf(m, 'a1')).toBe('g1');
  });

  test('a group with no id or name is still stable and readable', () => {
    const m = model({ outputGroups: [{ variableIds: ['s1'] }, { id: 'g2', name: 'B' }] });
    expect(normaliseOutputGroups(m)).toEqual([
      { id: 'grp_1', name: '', variableIds: ['s1'] },
      { id: 'g2', name: 'B', variableIds: [] },
    ]);
  });

  test('an empty group is kept, so it can be filled, and shows no rows', () => {
    const m = model({ outputGroups: [{ id: 'g1', name: 'Empty' }, { id: 'g2', name: 'Full', variableIds: ['s1'] }] });
    expect(buildOutputSections(m)).toEqual([
      { id: 'g1', name: 'Empty', variableIds: [] },
      { id: 'g2', name: 'Full', variableIds: ['s1'] },
    ]);
  });

  test('constants are not outputs, so a group naming one renders nothing for it', () => {
    const m = model({ outputGroups: [{ id: 'g1', name: 'G', variableIds: ['c1', 's1'] }] });
    expect(buildOutputSections(m)[0].variableIds).toEqual(['s1']);
  });
});

describe('output groups — a deleted variable, and a stray flat entry', () => {
  test('a group naming a variable the model no longer has still reads, and renders nothing for it', () => {
    const m = model({ outputGroups: [{ id: 'g1', name: 'G', variableIds: ['gone', 's1'] }] });
    // normalise is what the model holds (rewriting it on read would edit a
    // file nobody touched); sections are what a surface draws.
    expect(normaliseOutputGroups(m)[0].variableIds).toEqual(['gone', 's1']);
    expect(buildOutputSections(m)[0].variableIds).toEqual(['s1']);
    expect(outputsOf(m)).toEqual(['s1']);
  });

  test('an output no group covers lands in a trailing section, not in the bin', () => {
    // Transition: the sensitivity panel still unions an output into the flat
    // list. Losing it from every report would be a silent regression.
    const m = model({
      outputGroups: [{ id: 'g1', name: 'G', variableIds: ['s1'] }],
      experimentDefaults: { outputVariables: ['s1', 'a2'] },
    });
    expect(buildOutputSections(m)).toEqual([
      { id: 'g1', name: 'G', variableIds: ['s1'] },
      { id: null, name: UNGROUPED_SECTION_NAME, variableIds: ['a2'] },
    ]);
    expect(outputsOf(m)).toEqual(['s1', 'a2']);
    expect(sectionIdOf(m, 'a2')).toBeNull();
  });

  test('no trailing section when every output is spoken for', () => {
    const m = model({
      outputGroups: [{ id: 'g1', name: 'G', variableIds: ['s1', 'a1'] }],
      experimentDefaults: { outputVariables: ['a1', 's1'] },
    });
    expect(buildOutputSections(m).some(s => s.id === null)).toBe(false);
  });
});

describe('output groups — robustness', () => {  test('malformed groups and ids do not throw', () => {
    const m = model({
      outputGroups: 'nonsense',
      experimentDefaults: { outputVariables: 'also nonsense' },
    });
    expect(buildOutputSections(m)).toEqual([]);
    expect(outputsOf(m)).toEqual([]);
  });

  test('non-string ids are ignored rather than rendered as [object Object]', () => {
    const m = model({ outputGroups: [{ id: 'g1', name: 'G', variableIds: [null, 7, 's1'] }] });
    expect(outputsOf(m)).toEqual(['s1']);
  });

  test('the definition survives a JSON round trip unchanged', () => {
    const m = model({
      outputGroups: [
        { id: 'g1', name: 'Cash', variableIds: ['s1', 'a1'] },
        { id: 'g2', name: 'Empty', variableIds: [] },
      ],
    });
    const round = JSON.parse(JSON.stringify(m));
    expect(buildOutputSections(round)).toEqual(buildOutputSections(m));
    expect(normaliseOutputGroups(round)).toEqual(normaliseOutputGroups(m));
  });
});

// The editor's operations. Each is a pure groups-array-in, groups-array-out,
// so the ordering rules can be pinned without a browser — and the section
// order it produces is the section order every surface renders.
const groups = () => ([
  { id: 'g1', name: 'Cash', variableIds: ['s1', 'a1'] },
  { id: 'g2', name: 'Customers', variableIds: ['s2'] },
]);

describe('output groups — editing', () => {
  test('a new section gets a stable, collision-free id and an empty body', () => {
    expect(addOutputGroup(groups(), 'Margin')).toEqual([
      ...groups(), { id: 'grp_1', name: 'Margin', variableIds: [] },
    ]);
    expect(nextGroupId([{ id: 'grp_7' }])).toBe('grp_8');
  });

  test('renaming touches the name only', () => {
    expect(renameOutputGroup(groups(), 'g2', 'Customer base')[1])
      .toEqual({ id: 'g2', name: 'Customer base', variableIds: ['s2'] });
  });

  test('moving a section swaps it, and the ends are clamped', () => {
    expect(moveOutputGroup(groups(), 'g1', 1).map(g => g.id)).toEqual(['g2', 'g1']);
    expect(moveOutputGroup(groups(), 'g1', -1).map(g => g.id)).toEqual(['g1', 'g2']);
    expect(moveOutputGroup(groups(), 'g2', 1).map(g => g.id)).toEqual(['g1', 'g2']);
  });

  test('adding a variable to another section moves it there — never two places', () => {
    const moved = addToOutputGroup(groups(), 'g2', 'a1');
    expect(moved[0].variableIds).toEqual(['s1']);
    expect(moved[1].variableIds).toEqual(['s2', 'a1']);
    // ...and at a position, when the caller says so.
    const placed = addToOutputGroup(groups(), 'g2', 'a1', 0);
    expect(placed[1].variableIds).toEqual(['a1', 's2']);
  });

  test('removing a variable takes it out of whichever section holds it', () => {
    expect(removeFromOutputGroups(groups(), 'a1').map(g => g.variableIds)).toEqual([['s1'], ['s2']]);
    expect(removeFromOutputGroups(groups(), 'nope')).toEqual(groups());
  });

  test('reordering inside a section swaps neighbours and clamps the ends', () => {
    expect(moveInOutputGroup(groups(), 'g1', 's1', 1)[0].variableIds).toEqual(['a1', 's1']);
    expect(moveInOutputGroup(groups(), 'g1', 's1', -1)[0].variableIds).toEqual(['s1', 'a1']);
    expect(moveInOutputGroup(groups(), 'g1', 'a1', 1)[0].variableIds).toEqual(['s1', 'a1']);
  });

  test('deleting a section removes it and its membership', () => {
    expect(removeOutputGroup(groups(), 'g1')).toEqual([groups()[1]]);
  });
});

describe('output groups — writing them back', () => {
  test('withOutputGroups writes the groups and the derived flat list together', () => {
    const m = model({ outputGroups: [], experimentDefaults: { outputVariables: ['s1'] } });
    const written = withOutputGroups(m, [
      { id: 'g1', name: 'Cash', variableIds: ['a1', 's2'] },
      { id: 'g2', name: 'Empty', variableIds: [] },
    ]);
    expect(written.outputGroups).toEqual([
      { id: 'g1', name: 'Cash', variableIds: ['a1', 's2'] },
      { id: 'g2', name: 'Empty', variableIds: [] },
    ]);
    // The flat list is derived, in section order — not the old content.
    expect(written.experimentDefaults.outputVariables).toEqual(['a1', 's2']);
    // The rest of experimentDefaults is untouched.
    expect(written.experimentDefaults.timeUnit).toBeUndefined();
  });

  test('writing keeps other experiment settings', () => {
    const m = model({ experimentDefaults: { outputVariables: [], stopTime: 42, timeUnit: 'weeks' } });
    const written = withOutputGroups(m, [{ id: 'g1', name: 'G', variableIds: ['s1'] }]);
    expect(written.experimentDefaults.stopTime).toBe(42);
    expect(written.experimentDefaults.timeUnit).toBe('weeks');
  });

  test('a variable the model no longer has is not written into the flat list', () => {
    const m = model({ outputGroups: [], experimentDefaults: { outputVariables: [] } });
    const written = withOutputGroups(m, [{ id: 'g1', name: 'G', variableIds: ['gone', 's1'] }]);
    expect(written.experimentDefaults.outputVariables).toEqual(['s1']);
    // The group still names it (see the header: don't rewrite what a model holds).
    expect(written.outputGroups[0].variableIds).toEqual(['gone', 's1']);
  });

  test('writing an empty section list clears the selection rather than resurrecting it', () => {
    const m = model({ outputGroups: [], experimentDefaults: { outputVariables: ['s1', 'a1'] } });
    const written = withOutputGroups(m, []);
    expect(written.outputGroups).toEqual([]);
    expect(written.experimentDefaults.outputVariables).toEqual([]);
    expect(buildOutputSections(written)).toEqual([]);
  });

  test('materialiseSections gives the stray bucket a real id so the editor can hold it', () => {
    const m = model({
      outputGroups: [{ id: 'g1', name: 'G', variableIds: ['s1'] }],
      experimentDefaults: { outputVariables: ['s1', 'a2'] },
    });
    expect(materialiseSections(m)).toEqual([
      { id: 'g1', name: 'G', variableIds: ['s1'] },
      { id: 'grp_1', name: UNGROUPED_SECTION_NAME, variableIds: ['a2'] },
    ]);
  });
});

describe('output groups — when sections supersede sub-models', () => {
  const base = () => model({
    subModels: [{ id: 'sm1', name: 'One' }],
    experimentDefaults: { outputVariables: ['s1', 'a1'] },
  });

  test('a model that has never been arranged is not authored: sub-model grouping stands', () => {
    // The read-time migration synthesises a group but never writes it, so a
    // model that has only ever been read keeps the headings it always had.
    expect(hasAuthoredSections(base())).toBe(false);
    expect(hasAuthoredSections({ ...base(), outputGroups: [] })).toBe(false);
  });

  test('any editor write is authored, then clearing the sections is not again', () => {
    const m = base();
    const sections = materialiseSections(m);
    expect(hasAuthoredSections(withOutputGroups(m, sections))).toBe(true);
    expect(hasAuthoredSections(withOutputGroups(m, addOutputGroup(sections, 'Another')))).toBe(true);
    expect(hasAuthoredSections(withOutputGroups(m, renameOutputGroup(sections, sections[0].id, 'P&L')))).toBe(true);
    expect(hasAuthoredSections(withOutputGroups(m, moveInOutputGroup(sections, sections[0].id, 'a1', -1)))).toBe(true);
    // Deleting every section goes back to sub-model grouping, not to a
    // model with no outputs but a stale "authored" flag.
    expect(hasAuthoredSections(withOutputGroups(m, []))).toBe(false);
  });

  test('adding a variable that was not an output makes it authored and selects it', () => {
    const m = base();
    const sections = materialiseSections(m);
    const written = withOutputGroups(m, addToOutputGroup(sections, sections[0].id, 's2'));
    expect(hasAuthoredSections(written)).toBe(true);
    expect(outputsOf(written)).toEqual(['s1', 'a1', 's2']);
  });
});
