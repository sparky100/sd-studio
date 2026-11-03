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
