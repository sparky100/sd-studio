import { test, expect } from 'vitest';
import { prepareAsk } from '../../src/llm/askContext.js';
test('bounds broad context and declares omitted facts without modifying the model', () => {
  const model = {name:'Large model', stocks:[], flows:[], auxiliaries:[], constants:[], causalLinks:[], evidence:Array.from({length:100},(_,i)=>({id:String(i),description:`Evidence ${i}`})), assumptions:[]};
  const r = prepareAsk(model, 'What is this model trying to do?');
  expect(r.prompt).toContain('92 additional evidence entries omitted');
  expect(r.prompt).not.toContain('Evidence 99');
  expect(model.evidence).toHaveLength(100);
  expect(r.prompt).not.toContain('2–3 significant figures');
});
