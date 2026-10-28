import { describe, it, expect } from 'vitest';
import { readShareParams, buildShareSearch, movedValues } from '../../src/ui/published/shareLink.js';

describe('shareLink — what a published view’s address carries', () => {
  it('round-trips a case and moved slider values', () => {
    const search = buildShareSearch('case_6', { rate: 0.05, 'demand::North': 120 });
    expect(readShareParams(search)).toEqual({ caseId: 'case_6', values: { rate: 0.05, 'demand::North': 120 } });
  });

  it('writes nothing for the untouched baseline', () => {
    expect(buildShareSearch(null, {})).toBe('');
  });

  it('drops a set entry with no usable number, rather than failing', () => {
    expect(readShareParams('?set=rate:abc&set=:3&set=cap:7').values).toEqual({ cap: 7 });
  });

  it('keeps only the sliders that differ from the model’s own value', () => {
    const constants = [{ id: 'rate', value: 0.03 }, { id: 'cap', value: 10 }];
    expect(movedValues({ rate: 0.03, cap: 12, 'demand::North': 4 }, constants)).toEqual({ cap: 12, 'demand::North': 4 });
  });
});
