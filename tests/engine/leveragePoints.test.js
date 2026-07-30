import { describe, test, expect } from 'vitest';
import { classifyModelLevers, NOT_COVERED } from '../../src/engine/leveragePoints.js';

function minimal() {
  return { stocks: [], flows: [], auxiliaries: [], constants: [], causalLinks: [], backingLinks: [], referenceModes: [], goals: [] };
}

// Two distinct loops sharing cl1 — same fixture shape validator.test.js's
// multiLoopModel() uses for its W12 high-centrality check, reused here
// since loopStrength's unbackedHighCentralityCount is the identical signal.
function multiLoopModel() {
  const m = minimal();
  m.stocks = [
    { id: 's1', name: 'A' }, { id: 's2', name: 'B' }, { id: 's3', name: 'C' },
  ];
  m.causalLinks = [
    { id: 'cl1', fromId: 's1', toId: 's2', polarity: '+' },
    { id: 'cl2', fromId: 's2', toId: 's1', polarity: '+' },
    { id: 'cl4', fromId: 's2', toId: 's3', polarity: '+' },
    { id: 'cl5', fromId: 's3', toId: 's1', polarity: '+' },
  ];
  return m;
}

describe('classifyModelLevers', () => {
  test('empty model: every tier is zero, notCovered is always present, only the no-goals nudge fires', () => {
    const result = classifyModelLevers(minimal());
    expect(result.tiers.numbers.count).toBe(0);
    expect(result.tiers.delays.count).toBe(0);
    expect(result.tiers.loopStrength.reinforcingCount).toBe(0);
    expect(result.tiers.loopStrength.balancingCount).toBe(0);
    expect(result.tiers.informationFlows.total).toBe(0);
    expect(result.tiers.goals.count).toBe(0);
    expect(result.notCovered).toEqual(NOT_COVERED);
    expect(result.nudges).toContain('No goals defined — a goal is higher leverage than most parameter tweaks. Add one from the Run tab.');
  });

  test('handles a null/undefined model without throwing', () => {
    expect(() => classifyModelLevers(null)).not.toThrow();
    expect(() => classifyModelLevers(undefined)).not.toThrow();
  });

  test('numbers tier counts constants and lists up to 5 examples', () => {
    const m = minimal();
    m.constants = [{ id: 'c1', name: 'Growth rate' }, { id: 'c2', name: 'Cap' }];
    const result = classifyModelLevers(m);
    expect(result.tiers.numbers.count).toBe(2);
    expect(result.tiers.numbers.examples).toEqual(['Growth rate', 'Cap']);
  });

  test('a model with only constants (no stocks/flows) triggers the "only numbers" nudge', () => {
    const m = minimal();
    m.constants = [{ id: 'c1', name: 'Price' }];
    const result = classifyModelLevers(m);
    expect(result.nudges.some(n => n.includes('only constants'))).toBe(true);
  });

  test('a model with stocks/flows present does not trigger the "only numbers" nudge, even with constants', () => {
    const m = minimal();
    m.constants = [{ id: 'c1', name: 'Price' }];
    m.stocks = [{ id: 's1', name: 'Inventory' }];
    const result = classifyModelLevers(m);
    expect(result.nudges.some(n => n.includes('only constants'))).toBe(false);
  });

  test('defining a goal clears the no-goals nudge', () => {
    const m = minimal();
    m.goals = [{ id: 'g1', label: 'Grow revenue', metric: 'stock final value', operator: '>', target: 1000 }];
    const result = classifyModelLevers(m);
    expect(result.tiers.goals.count).toBe(1);
    expect(result.tiers.goals.examples).toEqual(['Grow revenue']);
    expect(result.nudges.some(n => n.includes('No goals defined'))).toBe(false);
  });

  test('delays tier counts only causal links with a short/long delay set', () => {
    const m = minimal();
    m.stocks = [{ id: 's1', name: 'A' }, { id: 's2', name: 'B' }];
    m.causalLinks = [
      { id: 'cl1', fromId: 's1', toId: 's2', polarity: '+', delay: 'long' },
      { id: 'cl2', fromId: 's2', toId: 's1', polarity: '+', delay: 'none' },
      { id: 'cl3', fromId: 's1', toId: 's2', polarity: '+' },
    ];
    const result = classifyModelLevers(m);
    expect(result.tiers.delays.count).toBe(1);
    expect(result.tiers.delays.total).toBe(3);
  });

  test('loopStrength: counts reinforcing/balancing loops and flags an unbacked high-centrality link', () => {
    const result = classifyModelLevers(multiLoopModel());
    expect(result.tiers.loopStrength.reinforcingCount + result.tiers.loopStrength.balancingCount).toBeGreaterThanOrEqual(2);
    expect(result.tiers.loopStrength.unbackedHighCentralityCount).toBe(1); // cl1 only
  });

  test('loopStrength: backing the high-centrality link removes it from the unbacked count', () => {
    const m = multiLoopModel();
    m.assumptions = [{ id: 'as1', text: 'A drives B', contested: false, confidence: 0.5 }];
    m.backingLinks = [{ id: 'bl1', recordType: 'assumption', recordId: 'as1', targetType: 'causal_link', targetId: 'cl1' }];
    const result = classifyModelLevers(m);
    expect(result.tiers.loopStrength.unbackedHighCentralityCount).toBe(0);
  });

  test('informationFlows: classifies causal links and reference modes as evidenced/assumed/unbacked', () => {
    const m = minimal();
    m.stocks = [{ id: 's1', name: 'A' }, { id: 's2', name: 'B' }];
    m.causalLinks = [
      { id: 'cl1', fromId: 's1', toId: 's2', polarity: '+' }, // evidenced
      { id: 'cl2', fromId: 's2', toId: 's1', polarity: '+' }, // assumed
      { id: 'cl3', fromId: 's1', toId: 's2', polarity: '-' }, // unbacked
    ];
    m.referenceModes = [{ id: 'rm1', variableId: 's1', description: 'declining' }]; // unbacked
    m.evidence = [{ id: 'ev1', type: 'data', description: 'x' }];
    m.assumptions = [{ id: 'as1', text: 'y', contested: false, confidence: 0.5 }];
    m.backingLinks = [
      { id: 'bl1', recordType: 'evidence', recordId: 'ev1', targetType: 'causal_link', targetId: 'cl1' },
      { id: 'bl2', recordType: 'assumption', recordId: 'as1', targetType: 'causal_link', targetId: 'cl2' },
    ];
    const result = classifyModelLevers(m);
    expect(result.tiers.informationFlows.total).toBe(4); // 3 causal links + 1 reference mode
    expect(result.tiers.informationFlows.evidencedCount).toBe(1);
    expect(result.tiers.informationFlows.assumedCount).toBe(1);
    expect(result.tiers.informationFlows.unbackedCount).toBe(2);
  });
});
