import { describe, test, expect } from 'vitest';
import { interventionSuggestions, validExperimentValue } from '../../src/ui/execute/interventionSuggestions.js';
const model = { stocks: [{id:'s',name:'capacity',initialEquation:'1'}], flows:[{id:'f',name:'delivery',equation:'capacity / build_time + payment * response_enabled'}],auxiliaries:[], constants:[{id:'t',name:'build_time',value:4,units:'years'},{id:'unused',name:'calendar_marker',value:2026,units:'years'},{id:'p',name:'payment',value:10,min:0,max:20},{id:'a',name:'regional_time',value:{North:2},units:'years',subscripts:['r']},{id:'flag',name:'response_enabled',value:1,isBoolean:true}],subscriptRanges:[{id:'r',elements:['North']}],experimentDefaults:{outputVariables:['s','missing']} };
describe('model-grounded intervention suggestions',()=>{
 test('uses referenced time settings and explicit controls, without mutating the model or proposing values',()=>{
  const before=JSON.stringify(model);const r=interventionSuggestions(model);
  expect(r.candidates.map(c=>c.id)).toEqual(['t','p','flag']);expect(r.candidates[0].reason).toContain('delivery');expect(r.outputs).toEqual(['capacity']);expect(r.candidates.every(c=>!('overrides' in c))).toBe(true);expect(JSON.stringify(model)).toBe(before);
 });
 test('reuses only valid saved experiments and avoids duplicating their controls',()=>{
  const r=interventionSuggestions(model,[{id:'ok',name:'Earlier delivery',overrides:{t:2}},{id:'stale',overrides:{gone:2}},{id:'bad',overrides:{t:NaN}},{id:'empty',overrides:{}}]);
  expect(r.existing.map(s=>s.id)).toEqual(['ok']);expect(r.candidates.map(c=>c.id)).not.toContain('t');
 });
 test('requires a changed finite value and respects bounds, positive times and explicit switches',()=>{
  const {candidates:[time,payment,flag]}=interventionSuggestions(model);
  for(const value of ['',null,'NaN','Infinity',4,0,-2])expect(validExperimentValue(time,value)).toBe(false);
  expect(validExperimentValue(time,'2')).toBe(true);expect(validExperimentValue(payment,21)).toBe(false);expect(validExperimentValue(payment,0)).toBe(true);expect(validExperimentValue(flag,.5)).toBe(false);expect(validExperimentValue(flag,0)).toBe(true);
 });
 test('works with an empty model',()=>expect(interventionSuggestions({})).toEqual({existing:[],candidates:[],outputs:[]}));
});

describe('template coverage', () => {
  test('every shipped template offers an equation-grounded parameter without inventing a value', async () => {
    const { referenceModels } = await import('../../src/data/referenceModels.js');
    for (const m of referenceModels) {
      const before = JSON.stringify(m);
      const { candidates } = interventionSuggestions(m);
      expect(candidates.length, m.name).toBeGreaterThan(0);
      for (const c of candidates) expect('overrides' in c).toBe(false);
      expect(JSON.stringify(m)).toBe(before);
    }
  });
  test('Predator–Prey offers all four interaction rates, not just constants with bounds', async () => {
    const { referenceModels } = await import('../../src/data/referenceModels.js');
    const r = interventionSuggestions(referenceModels.find(m => m.id === 'ref-predator-prey'));
    expect(r.candidates.map(c => c.id)).toEqual(['alpha', 'beta', 'delta', 'gamma']);
    expect(r.candidates.find(c => c.id === 'beta').reason).toContain('predation');
    expect(validExperimentValue(r.candidates[0], '')).toBe(false);
  });
  test('subscripted parameters use individual override keys and current element values', async () => {
    const { referenceModels } = await import('../../src/data/referenceModels.js');
    const r = interventionSuggestions(referenceModels.find(m => m.id === 'ref-two-segment-customers'));
    expect(r.candidates.some(c => c.id.includes('::East'))).toBe(true);
    expect(r.candidates.some(c => c.id.includes('::West'))).toBe(true);
    expect(r.candidates.every(c => Number.isFinite(c.value))).toBe(true);
    const { applyOverrides } = await import('../../src/engine/applyOverrides.js');
    const m = referenceModels.find(m => m.id === 'ref-two-segment-customers');
    const west = r.candidates.find(c => c.id.endsWith('::West'));
    const changed = applyOverrides(m, { [west.id]: west.value + 1 });
    expect(changed.skipped).toEqual([]);
    const baseId = west.id.split('::')[0];
    const original = m.constants.find(c => c.id === baseId).value;
    const updated = changed.model.constants.find(c => c.id === baseId).value;
    expect(updated.West).toBe(original.West + 1);
    expect(updated.East).toBe(original.East);

  });
});
