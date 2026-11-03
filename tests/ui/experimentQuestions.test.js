import { describe, test, expect } from 'vitest';
import { interventionSuggestions } from '../../src/ui/execute/interventionSuggestions.js';
import { referenceModels } from '../../src/data/referenceModels.js';
const prey = referenceModels.find(m => m.id === 'ref-predator-prey');
describe('question-led experiment explanations', () => {
 test('explains predation through equations and feedback without predicting the outcome', () => {
  const before = JSON.stringify(prey);
  const idea = interventionSuggestions(prey).candidates.find(c => c.id === 'beta');
  expect(idea.question).toBe('What happens if predation becomes stronger or weaker?');
  expect(idea.reason).toContain('held fixed and positive');
  expect(idea.reason).toContain('reduces prey');
  expect(idea.reason).toContain('predator growth');
  expect(idea.outputs).toEqual(['prey', 'predator']);
  expect(idea.watch).toContain('when do they occur');
  expect(idea.relationships).toEqual([{ name: 'predation', equation: 'beta * prey * predator' }]);
  expect(JSON.stringify(prey)).toBe(before);
 });
 test('the explanation survives template and parameter renaming', () => {
  const renamed = JSON.parse(JSON.stringify(prey));
  renamed.id = 'unfamiliar';
  renamed.constants.find(c => c.id === 'beta').name = 'encounter_rate';
  renamed.flows.find(f => f.id === 'predation').equation = 'encounter_rate * prey * predator';
  const idea = interventionSuggestions(renamed).candidates.find(c => c.id === 'beta');
  expect(idea.question).toContain('predation');
  expect(idea.reason).toContain('raising encounter rate');
 });
 test('a denominator is explained conditionally and only connected outputs are suggested', () => {
  const m = { stocks: [{id:'p',name:'pipeline'},{id:'c',name:'capacity'},{id:'u',name:'unrelated'}],
   flows: [{ id:'f',name:'commissioning',equation:'pipeline / build_time',sourceStockId:'p',destStockId:'c'}],
   constants:[{id:'t',name:'build_time',value:3,units:'years'}],auxiliaries:[],
   experimentDefaults:{outputVariables:['u','c','p']} };
  const idea = interventionSuggestions(m).candidates[0];
  expect(idea.question).toContain('faster or slower');
  expect(idea.reason).toContain('smaller value speeds up');
  expect(idea.outputs).toEqual(['capacity','pipeline']);
 });
 test('mixed effects do not receive an invented directional story', () => {
  const m = { stocks:[{id:'s',name:'stock'}], flows:[{id:'f',name:'net change',equation:'rate * stock - rate * rate',destStockId:'s'}],
   constants:[{id:'r',name:'rate',value:1}],auxiliaries:[] };
  const idea=interventionSuggestions(m).candidates[0];
  expect(idea.reason).toContain('rather than assuming a direction');
  expect(idea.reason).not.toContain('raising');
 });
 test('all templates have a question, explanation, inspectable relationship and watch prompt', () => {
  for (const model of referenceModels) for (const idea of interventionSuggestions(model).candidates) {
   expect(idea.question, model.name).toContain('?');
   expect(idea.reason.length).toBeGreaterThan(50);
   expect(idea.watch.length).toBeGreaterThan(30);
   expect(idea.relationships.length).toBeGreaterThan(0);
  }
 });
});
