import { describe, test, expect } from 'vitest';
import { prepareAsk } from '../../src/llm/askContext.js';
import { balanceLoops } from '../../src/llm/askSubModelFacts.js';
import { runModel } from '../../src/engine/integrator.js';

// Ask on a sub-model gets the facts the app computed: loop shares from the last
// run, member values, goal results, definitions, backing and ports.

const model = {
  name: 'Town',
  stocks: [{ id: 's1', name: 'Residents', units: 'people', initialEquation: '1000', subModelId: 'sm1' }],
  flows: [
    { id: 'f1', name: 'arrivals', units: 'people/year', equation: 'Residents * arrival_rate', destStockId: 's1', subModelId: 'sm1' },
    { id: 'f2', name: 'departures', units: 'people/year', equation: 'Residents * leave_rate * crowding', sourceStockId: 's1', subModelId: 'sm1' },
  ],
  auxiliaries: [
    { id: 'a1', name: 'crowding', units: 'dmnl', equation: 'Residents / 2000', subModelId: 'sm1', port: 'out' },
    { id: 'a2', name: 'tax_income', units: 'GBP/year', equation: 'Residents * 3', subModelId: 'sm2' },
  ],
  constants: [
    { id: 'c1', name: 'arrival_rate', units: '1/year', value: 0.05, subModelId: 'sm1' },
    { id: 'c2', name: 'leave_rate', units: '1/year', value: 0.04, subModelId: 'sm1' },
  ],
  subModels: [{ id: 'sm1', name: 'Housing', interface: 'declared' }, { id: 'sm2', name: 'Finance', interface: 'declared' }],
  goals: [
    { id: 'g1', label: 'Stay under crowding', variableId: 'a1', metric: 'always', operator: '<', target: 1 },
    { id: 'g2', label: 'Keep it comfortable', variableId: 'a1', metric: 'always', operator: '<', target: 0.9 },
  ],
  evidence: [{ id: 'e1', name: 'Census', description: 'Census 2021 residents count', source: 'ONS' }],
  backingLinks: [{ recordType: 'evidence', recordId: 'e1', targetType: 'stock', targetId: 's1' }],
  causalLinks: [],
  experimentDefaults: { timeUnit: 'years', stopTime: 30, dt: 0.25 },
};
const result = runModel(model, model.experimentDefaults);
const run = { result, model, current: true };
const ask = (q, r) => prepareAsk(model, q, r).prompt;
const Q = 'How does the Housing sub-model work?';

describe('Ask on a sub-model', () => {
  test('without a run it says so, and does not invent shares or values', () => {
    const p = ask(Q, null);
    expect(p).toContain('has not been run');
    expect(p).not.toContain('in charge for');
    expect(p).not.toContain('What the last run did');
  });

  test('with a run it gives loop shares, member values and goal results', () => {
    const p = ask(Q, run);
    expect(p).toContain('Loop shares in the last run');
    expect(p).toMatch(/in charge for \d+% of the run, mean share \d+%, peak share \d+%/);
    expect(p).toContain('What the last run did to its members');
    expect(p).toContain('Residents (people): starts 1,000');
    expect(p).toContain('Stay under crowding: always < 1: met');
    expect(p).toContain('Keep it comfortable: always < 0.9: missed');
    expect(p).toContain('Structurally it sits in 1 reinforcing and 2 balancing');
    expect(p).not.toContain('has not been run');
  });

  test('says when the run is of an earlier version of the model', () => {
    const p = ask(Q, { ...run, current: false });
    expect(p).toContain('earlier version of the model');
    const note = prepareAsk(model, Q, { ...run, current: false }).runNote;
    expect(note).toContain('earlier version');
    expect(prepareAsk(model, Q, run).runNote).toBe('using the last run');
  });

  test('gives each member its equation or value, its backing and its ports', () => {
    const p = ask(Q, null);
    expect(p).toContain('arrivals (flow, people/year) = Residents * arrival_rate');
    expect(p).toContain('arrival_rate (constant, 1/year) = 0.05');
    expect(p).toContain('Residents (stock, people): starts at 1000');
    expect(p).toContain('Backing: 1 of 6 members');
    expect(p).toContain('Residents: evidence: Census 2021 residents count (ONS)');
    expect(p).toContain('Not backed: arrivals');
    expect(p).toContain('Interface: declared — outputs: crowding');
  });

  test('a whole-model question gets the top loops, headline values, goals and the status', () => {
    const q = 'What is this model trying to do?';
    const p = ask(q, run);
    expect(p).toContain('the model has been run');
    expect(p).toContain('Loop shares in the last run, for the');
    expect(p).toMatch(/reinforcing \(in charge for \d+% of the run between them\) and \d+ balancing/);
    expect(p).toContain('Stocks in the last run:');
    expect(p).toContain('Residents (people): starts 1,000');
    expect(p).toContain('Stay under crowding: always < 1: met');
    expect(p).toContain('Do not state a run value for anything not listed');
    expect(p).not.toContain('The model has 3 feedback loops'); // the ranked list replaces the sample
    expect(prepareAsk(model, q, run).runNote).toBe('using the last run');
    expect(prepareAsk(model, q, run).promptChars).toBeLessThan(28000);
  });

  test('a whole-model question uses the headline figures when the modeller chose them', () => {
    const m = { ...model, headlineOutputs: ['a1'] };
    const p = prepareAsk(m, 'What is this model about?', { result: runModel(m, m.experimentDefaults), model: m, current: true }).prompt;
    expect(p).toContain('Headline figures in the last run:');
    expect(p).toContain('crowding (dmnl)');
  });

  test('a whole-model question without a run says so and quotes nothing', () => {
    const p = ask('What is this model trying to do?', null);
    expect(p).toContain('has not been run');
    expect(p).not.toContain('Loop shares in the last run');
    expect(p).not.toContain('in the last run:');
    expect(prepareAsk(model, 'What is this model trying to do?', null).runNote).toBeNull();
  });

  test('a variable question gets its values, goals and the loops through it with shares', () => {
    const q = 'Why does crowding rise?';
    const r = prepareAsk(model, q, run);
    expect(r.focus).toBe('crowding');
    expect(r.prompt).toContain('What the last run did to crowding:');
    expect(r.prompt).toContain('crowding (dmnl): starts');
    expect(r.prompt).toContain('Loop shares in the last run, for the');
    expect(r.prompt).toContain('through crowding');
    expect(r.prompt).toContain('Stay under crowding: always < 1: met');
    expect(r.prompt).toContain('Residents / 2000'); // equation, from the structure
    expect(r.runNote).toBe('using the last run');
  });

  test('a variable question without a run, or of an earlier version, says so', () => {
    expect(ask('Why does crowding rise?', null)).toContain('has not been run');
    expect(ask('Why does crowding rise?', null)).not.toContain('What the last run did');
    expect(ask('Why does crowding rise?', { ...run, current: false })).toContain('earlier version of the model');
  });

  test('a variable the run did not record is said to be unavailable, not invented', () => {
    const partial = { ...run, result: { ...run.result, timeSeries: Object.fromEntries(Object.entries(run.result.timeSeries).filter(([k]) => k !== 'a1')) } };
    expect(ask('Why does crowding rise?', partial)).toContain('was not recorded in the last run');
  });

  test('a constant is said not to change in a run', () => {
    expect(ask('What does arrival_rate do?', run)).toContain('arrival_rate is a constant');
  });

  test('a large sub-model stays inside the prompt ceiling and says what it left out', () => {
    const big = JSON.parse(JSON.stringify(model));
    for (let i = 0; i < 40; i++) {
      big.auxiliaries.push({ id: `x${i}`, name: `extra_driver_${i}`, units: 'dmnl', equation: `Residents * ${i} / (1 + crowding) + arrival_rate * leave_rate * ${'0.5 + '.repeat(20)}1`, subModelId: 'sm1' });
    }
    const r = prepareAsk(big, Q, { result: runModel(big, big.experimentDefaults), model: big, current: true });
    expect(r.promptChars).toBeLessThan(28000);
    expect(r.prompt).toContain('Loop shares in the last run');
  });
});

describe('balanceLoops', () => {
  const loop = (type, i, len = 3) => ({ type, stableId: `${type}${i}`, members: Array.from({ length: len }, (_, k) => `v${i}_${k}`) });
  test('a sample of a list that lists reinforcing loops first holds both kinds, in proportion', () => {
    const loops = [...Array.from({ length: 14 }, (_, i) => loop('R', i)), ...Array.from({ length: 9 }, (_, i) => loop('B', i))];
    const { shown, reinforcing, balancing } = balanceLoops(loops, 12);
    expect({ reinforcing, balancing }).toEqual({ reinforcing: 14, balancing: 9 });
    expect(shown).toHaveLength(12);
    expect(shown.filter(l => l.type === 'B').length).toBe(5);
    expect(shown.filter(l => l.type === 'R').length).toBe(7);
  });
  test('a rare kind is still represented, and named loops come first', () => {
    const loops = [...Array.from({ length: 30 }, (_, i) => loop('R', i)), loop('B', 0, 9)];
    const { shown } = balanceLoops(loops, 12);
    expect(shown.some(l => l.type === 'B')).toBe(true);
    const named = balanceLoops([loop('R', 1, 6), loop('R', 2, 2)], 1, { R1: 'Word of mouth' }).shown;
    expect(named[0].stableId).toBe('R1');
  });
  test('a short list is returned whole', () => {
    expect(balanceLoops([loop('B', 1)], 12).shown).toHaveLength(1);
  });
});
