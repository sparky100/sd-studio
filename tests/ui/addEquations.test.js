import { describe, test, expect } from 'vitest';
import {
  isPlaceholder, findPlaceholders, findGivenValues, buildModelContext, buildAddEquationsPrompt,
  protectGivenValues, describeShape, expectedShapes, checkReferenceModes, fitToSketch,
} from '../../src/ui/ai-designer/addEquations.js';
import { defaultExtractModel } from '../../src/llm/interview/strategyInterface.js';
import { buildFillEquationsPrompt } from '../../src/ui/interview-designer/interviewHelpers.js';

const model = () => ({
  name: 'Adoption', notes: 'Why sales stall after launch.',
  stocks: [{ id: 's1', name: 'customers', initialEquation: '100', units: 'people' }, { id: 's2', name: 'prospects', initialEquation: '0', placeholder: true }],
  flows: [{ id: 'f1', name: 'joining', equation: '0', placeholder: true, sourceStockId: 's2', destStockId: 's1' }],
  auxiliaries: [{ id: 'a1', name: 'reach', equation: 'customers * contact_rate' }],
  constants: [{ id: 'c1', name: 'contact_rate', value: 0.2 }, { id: 'c2', name: 'conversion', value: 0, placeholder: true }],
  causalLinks: [{ id: 'l1', fromId: 'c1', toId: 'f1', polarity: '+' }],
  referenceModes: [{ id: 'r1', variableId: 's1', description: 'Customers', trendSketch: 'S-curve: slow start, takes off, then levels off' }],
  assumptions: [{ id: 'as1', text: 'About 10,000 prospects at the start', contested: false }],
  evidence: [{ id: 'e1', type: 'expert_judgment', description: 'Sales lead says contact rate is one in five', source: 'sales lead' }],
  backingLinks: [
    { id: 'b1', recordType: 'assumption', recordId: 'as1', targetType: 'stock', targetId: 's2' },
    { id: 'b2', recordType: 'evidence', recordId: 'e1', targetType: 'causal_link', targetId: 'l1' },
  ],
});

describe('placeholders', () => {
  test('empty and zero count as still to fill; real values do not', () => {
    const names = findPlaceholders(model()).map(p => p.name).sort();
    expect(names).toEqual(['conversion', 'joining', 'prospects']);
    expect(isPlaceholder({ equation: ' ' }, 'flow')).toBe(true);
    expect(isPlaceholder({ equation: 'a * b' }, 'auxiliary')).toBe(false);
  });
});

describe('context and prompt', () => {
  test('carries reference modes, assumptions, evidence with its target, and notes', () => {
    const c = buildModelContext(model());
    expect(c).toContain('customers: Customers — S-curve');
    expect(c).toContain('Assumption: About 10,000 prospects at the start [about: prospects]');
    expect(c).toContain('Sales lead says contact rate is one in five');
    expect(c).toContain('contact_rate → joining');
    expect(c).toContain('Why sales stall after launch.');
  });

  test('names what to fill and what to leave, and asks for guesses to be listed', () => {
    const p = buildAddEquationsPrompt(model());
    expect(p).toMatch(/STILL TO FILL IN \(3\): .*joining/);
    expect(p).toMatch(/LEAVE UNCHANGED \(3\): .*customers.*reach.*contact_rate/);
    expect(p).toContain('parameterGuesses');
  });

  test('the Interview handoff keeps its kind check and transcript and gains the model context', () => {
    const p = buildFillEquationsPrompt([{ role: 'user', content: 'About 500' }], model());
    expect(p).toContain('First check the element kinds');
    expect(p).toContain('Person: About 500');
    expect(p).toContain('About 10,000 prospects');
    expect(p).toContain('LEAVE UNCHANGED');
  });
});

describe('protectGivenValues', () => {
  test('puts back a given equation or value the AI changed, keeps filled placeholders', () => {
    const source = model();
    const candidate = JSON.parse(JSON.stringify(source));
    candidate.stocks[0].initialEquation = '500'; // given: 100
    candidate.constants[0].value = 0.9; // given: 0.2
    candidate.flows[0].equation = 'prospects * conversion'; // placeholder, fine
    candidate.constants[1].value = 0.05; // placeholder, fine
    const { model: out, kept, restored } = protectGivenValues(candidate, source);
    expect(out.stocks[0].initialEquation).toBe('100');
    expect(out.constants[0].value).toBe(0.2);
    expect(out.flows[0].equation).toBe('prospects * conversion');
    expect(out.constants[1].value).toBe(0.05);
    expect(restored.sort()).toEqual(['contact_rate', 'customers']);
    expect(kept).toBe(3);
  });
});

describe('reference-mode check', () => {
  const s = Array.from({ length: 101 }, (_, i) => 1000 / (1 + Math.exp(-(i - 50) / 8)));
  test('shapes', () => {
    expect(describeShape(s).kind).toBe('s_curve');
    expect(describeShape(Array.from({ length: 50 }, (_, i) => 100 - i)).kind).toBe('falling');
    expect(describeShape(Array.from({ length: 80 }, (_, i) => Math.sin(i / 5))).kind).toBe('oscillating');
    expect(describeShape(Array(20).fill(5)).kind).toBe('flat');
    expect(describeShape(Array.from({ length: 60 }, (_, i) => i < 30 ? i : 60 - i)).kind).toBe('peak');
  });
  test('words to shapes; unrecognised words give no verdict', () => {
    expect(expectedShapes('grows then levels off').has('rise_level')).toBe(true);
    expect(expectedShapes('rises then collapses').has('peak')).toBe(true);
    expect(expectedShapes('it is complicated')).toBeNull();
  });
  test('matches when the run looks like the description, differs when it does not', () => {
    const run = { timeSeries: { s1: s } };
    expect(checkReferenceModes(model(), run)[0]).toMatchObject({ verdict: 'matches', variable: 'customers' });
    const falling = { timeSeries: { s1: Array.from({ length: 50 }, (_, i) => 100 - i) } };
    expect(checkReferenceModes(model(), falling)[0].verdict).toBe('differs');
  });

  describe('numeric fit to a sketch', () => {
    const timeAxis = Array.from({ length: 101 }, (_, i) => i);
    const sketchModel = (sketchData, description = '') => ({
      ...model(),
      referenceModes: [{ id: 'r1', variableId: 's1', description, sketchData }],
    });
    const at = fn => sketchData => sketchData.map(p => ({ time: p.time, value: fn(p.time) }));
    const pts = [0, 20, 40, 60, 80, 100].map(time => ({ time, value: 0 }));
    const runOf = fn => ({ timeAxis, timeSeries: { s1: timeAxis.map(fn) } });
    const sig = t => 1000 / (1 + Math.exp(-(t - 50) / 8));

    test('close when the run follows the sketch, with the measure reported', () => {
      const m = sketchModel(at(sig)(pts));
      const fit = fitToSketch(m, m.referenceModes[0], runOf(sig));
      expect(fit.level).toBe('close');
      expect(fit.nrmse).toBeLessThan(0.01);
      expect(fit.used).toBe(6);
    });
    test('roughly when it is off by about a fifth of the range, far when the run goes the other way', () => {
      const m = sketchModel(at(sig)(pts));
      const shifted = t => sig(t) + 220; // sketch range is about 1000, so the gap is about 0.2
      expect(fitToSketch(m, m.referenceModes[0], runOf(shifted)).level).toBe('roughly');
      const result = checkReferenceModes(m, runOf(t => 1000 - sig(t)));
      expect(result[0].fit.level).toBe('far');
      expect(result[0].verdict).toBe('differs');
    });
    test('a sketch alone gives a verdict; points beyond the run are left out; too few means no fit', () => {
      const m = sketchModel(at(sig)(pts));
      expect(checkReferenceModes(m, runOf(sig))[0]).toMatchObject({ verdict: 'matches', shapeVerdict: 'unchecked' });
      const wide = sketchModel(at(sig)([0, 50, 100, 150, 200].map(time => ({ time, value: 0 }))));
      expect(fitToSketch(wide, wide.referenceModes[0], runOf(sig))).toMatchObject({ used: 3, total: 5 });
      const few = sketchModel(at(sig)([{ time: 10, value: 0 }, { time: 500, value: 0 }]));
      expect(fitToSketch(few, few.referenceModes[0], runOf(sig))).toBeNull();
      expect(checkReferenceModes(few, runOf(sig))[0].fit).toBeNull();
    });
    test('words that disagree still win over a good fit', () => {
      const m = sketchModel(at(sig)(pts), 'collapses');
      expect(checkReferenceModes(m, runOf(sig))[0].verdict).toBe('differs');
    });
  });
});

describe('deliberate zeros are not "still empty"', () => {
  // The Heat Pump Installations case: accounting stocks that start at 0 and a
  // scenario switch set to 0, none of them flagged by Promote.
  const deliberate = {
    stocks: [
      { id: 's1', name: 'orders_received', initialEquation: '0', units: 'home' },
      { id: 's2', name: 'public_spending', initialEquation: '0', units: 'GBP' },
    ],
    flows: [{ id: 'f1', name: 'ordering', equation: '10', units: 'home/year', sourceStockId: null, destStockId: 's1' }],
    auxiliaries: [],
    constants: [{ id: 'c1', name: 'extra_training', value: 0, units: 'team/year' }],
  };

  test('an unmarked zero is given, not a placeholder', () => {
    expect(findPlaceholders(deliberate)).toEqual([]);
    expect(findGivenValues(deliberate).map(g => g.name)).toEqual(['orders_received', 'public_spending', 'ordering', 'extra_training']);
  });

  test('a zero Promote put there (marked) is still a placeholder; blanks always are', () => {
    const m = {
      stocks: [{ id: 's1', name: 'a', initialEquation: '0', placeholder: true }, { id: 's2', name: 'b', initialEquation: '' }],
      flows: [], auxiliaries: [],
      constants: [{ id: 'c1', name: 'k', value: 0, placeholder: true }, { id: 'c2', name: 'j' }],
    };
    expect(findPlaceholders(m).map(p => p.name)).toEqual(['a', 'b', 'k', 'j']);
  });

  test('a marked element given a real value is no longer a placeholder', () => {
    expect(isPlaceholder({ initialEquation: '5', placeholder: true }, 'stock')).toBe(false);
    expect(isPlaceholder({ value: 0.3, placeholder: true }, 'constant')).toBe(false);
  });

  test('Promote marks only what the Interview never gave', () => {
    const out = defaultExtractModel({ extractedState: {
      stocks: [{ id: 'a', name: 'Stock A', initialEquation: '0' }, { id: 'b', name: 'Stock B' }],
      flows: [], variables: [
        { id: 'c', name: 'Rate', type: 'exogenous', value: 0 },
        { id: 'd', name: 'Other', type: 'exogenous' },
      ],
    } });
    expect(out.stocks.find(s => s.name === 'Stock A').placeholder).toBeUndefined();
    expect(out.stocks.find(s => s.name === 'Stock B').placeholder).toBe(true);
    expect(out.constants.find(c => c.name === 'Rate').placeholder).toBeUndefined();
    expect(out.constants.find(c => c.name === 'Other').placeholder).toBe(true);
  });
});
