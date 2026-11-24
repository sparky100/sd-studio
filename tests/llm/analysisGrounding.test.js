import { describe, test, expect } from 'vitest';
import { buildAnalysisGrounding, groundingBlockText } from '../../src/llm/analysisGrounding.js';
import { detectLoops } from '../../src/engine/loops.js';
import { computeLoopDominance } from '../../src/engine/loopDominance.js';
import { rankParameterSensitivity } from '../../src/engine/sensitivityRanking.js';
import { buildModel } from '../../src/engine/index.js';

// 4I (FN-29): buildAnalysisGrounding is the single source every analysis
// prompt now embeds — these tests pin its own correctness directly (not
// just "the prompt contains SOME json"), since a bug here would silently
// wrongly-ground every prompt at once.

function loopModel() {
  return {
    name: 'Births/Deaths',
    stocks: [{ id: 'pop', name: 'pop', units: '', initialEquation: '100' }],
    flows: [
      { id: 'births', name: 'births', units: '', equation: 'pop * 0.1', sourceStockId: null, destStockId: 'pop', biflow: false },
      { id: 'deaths', name: 'deaths', units: '', equation: 'pop * 0.03', sourceStockId: 'pop', destStockId: null, biflow: false },
    ],
    auxiliaries: [], constants: [],
    causalLinks: [{ id: 'cl1', fromId: 'pop', toId: 'births', polarity: '+' }],
    tableFunctions: [], goals: [], subscriptRanges: [], experimentDefaults: {},
  };
}

describe('buildAnalysisGrounding — loops', () => {
  test('loop ids in the grounding block match detectLoops output exactly', () => {
    const model = loopModel();
    const { reinforcing, balancing } = detectLoops(model);
    const expectedIds = [...reinforcing, ...balancing].map(l => l.id).sort();

    const grounding = buildAnalysisGrounding(model, null);
    const groundedIds = grounding.loops.map(l => l.id).sort();
    expect(groundedIds).toEqual(expectedIds);
  });

  test('loop members are resolved to variable NAMES, not raw ids', () => {
    const model = loopModel();
    const grounding = buildAnalysisGrounding(model, null);
    const r1 = grounding.loops.find(l => l.type === 'R');
    expect(r1.members).toContain('pop');
    expect(r1.members).toContain('births');
  });

  test('a model with zero loops has an empty loops array, not a crash', () => {
    const model = { stocks: [], flows: [], auxiliaries: [], constants: [], causalLinks: [] };
    expect(buildAnalysisGrounding(model, null).loops).toEqual([]);
  });
});

describe('buildAnalysisGrounding — extras (loopDominance / sensitivityRanking) are opt-in', () => {
  test('without extras.loopDominance, the block says explicitly it was not computed', () => {
    const grounding = buildAnalysisGrounding(loopModel(), null);
    expect(grounding.loopDominance).toBe('Not computed for this run.');
  });

  test('with extras.loopDominance provided, the block reports dominance across the whole run, not just the end', () => {
    const model = loopModel();
    const config = { stopTime: 10, dt: 0.5, integrationMethod: 'euler', warmupPeriod: 0, seed: null, stochasticTerms: false, outputVariables: [] };
    const result = buildModel(model, config).run();
    const dom = computeLoopDominance(model, result);
    const grounding = buildAnalysisGrounding(model, result, { loopDominance: dom });
    const ld = grounding.loopDominance;
    expect(Array.isArray(ld.phases)).toBe(true);
    expect(ld.phases.length).toBeGreaterThan(0);
    expect(ld.loops.every(l => 'id' in l && 'shareOfRunInCharge' in l && 'shareAtEnd' in l)).toBe(true);
    // A sampled timeline, first and last step included.
    expect(ld.sharesOverTime.length).toBeGreaterThan(1);
    expect(ld.sharesOverTime[0].time).toBe('t=0');
  });

  test('a subscripted-model loopDominance (unsupported) is reported as not available, not silently dropped', () => {
    const model = loopModel();
    const grounding = buildAnalysisGrounding(model, null, { loopDominance: { unsupported: 'subscripted', loops: [], intervals: [] } });
    expect(grounding.loopDominance).toMatch(/not available.*subscripted/i);
  });

  test('without extras.sensitivityRanking, the block says explicitly it was not computed', () => {
    const grounding = buildAnalysisGrounding(loopModel(), null);
    expect(grounding.sensitivityRanking).toBe('Not computed for this run.');
  });

  test('with extras.sensitivityRanking provided, the block reports name/rho/n per parameter', () => {
    const model = { constants: [{ id: 'a', name: 'a', value: 1 }], stocks: [], flows: [] };
    const specs = [{ id: 'a', name: 'a', distribution: { kind: 'uniform', min: 0, max: 10 } }];
    const draws = Array.from({ length: 10 }, (_, i) => ({ a: i }));
    const runResults = draws.map((d, i) => ({ label: `r${i}`, result: { timeSeries: { y: [d.a * 2] }, timeAxis: [0] } }));
    const ranking = rankParameterSensitivity(specs, draws, runResults, 'y', 'final');
    const grounding = buildAnalysisGrounding(model, null, { sensitivityRanking: ranking });
    expect(grounding.sensitivityRanking[0]).toEqual({ name: 'a', rho: expect.any(Number), n: 10 });
  });
});

describe('buildAnalysisGrounding — fit, validation, goals', () => {
  test('no result yet: fit says so explicitly', () => {
    const grounding = buildAnalysisGrounding(loopModel(), null);
    expect(grounding.fit).toMatch(/no simulation result/i);
  });

  test('a result with no empirical data attached: fit says so explicitly, not silently absent', () => {
    const model = loopModel();
    const result = { timeSeries: { pop: [100, 110] }, timeAxis: [0, 1] };
    const grounding = buildAnalysisGrounding(model, result);
    expect(grounding.fit).toMatch(/no empirical data/i);
  });

  test('validator error/warning counts are surfaced', () => {
    const model = { stocks: [], flows: [], auxiliaries: [{ id: 'a', name: 'a', equation: 'undefined_var + 1' }], constants: [] };
    const grounding = buildAnalysisGrounding(model, null);
    expect(grounding.validation.errorCount).toBeGreaterThanOrEqual(0);
    expect(typeof grounding.validation.warningCount).toBe('number');
  });

  test('no goals defined: goals field says so explicitly', () => {
    const grounding = buildAnalysisGrounding(loopModel(), null);
    expect(grounding.goals).toBe('No goals defined.');
  });

  test('goals defined but no result: goals field says so, not a crash', () => {
    const model = { ...loopModel(), goals: [{ id: 'g1', label: 'Pop < 200', metric: 'stock final value', variableId: 'pop', operator: '<', target: 200 }] };
    const grounding = buildAnalysisGrounding(model, null);
    expect(grounding.goals).toMatch(/no simulation result/i);
  });

  test('goals defined with a result: goal outcomes are evaluated and included', () => {
    const model = { ...loopModel(), goals: [{ id: 'g1', label: 'Pop < 200', metric: 'stock final value', variableId: 'pop', operator: '<', target: 200 }] };
    const result = { timeSeries: { pop: [100, 150] }, timeAxis: [0, 1] };
    const grounding = buildAnalysisGrounding(model, result);
    expect(grounding.goals[0]).toMatchObject({ label: 'Pop < 200', pass: true, evaluated: true });
  });

  // A stopped run has no data past the stop; the grounding says so as its own
  // fact so an answer can name what ended the run and cannot use the
  // configured horizon as its length.
  test('a stopped run is reported as its own fact, and a completed one as null', () => {
    const result = {
      timeSeries: { pop: [100, 110] }, timeAxis: [0, 1],
      meta: { stopped: { variable: 'pop', operator: '>=', threshold: 105, value: 110, time: 1 } },
    };
    const grounding = buildAnalysisGrounding(loopModel(), result);
    expect(grounding.runStopped).toMatchObject({ variable: 'pop', operator: '>=', threshold: 105, time: 1 });
    expect(grounding.runStopped.note).toMatch(/nothing after this point is simulated/i);
    expect(buildAnalysisGrounding(loopModel(), { timeSeries: { pop: [100, 110] }, timeAxis: [0, 1] }).runStopped).toBeNull();
  });
});

describe('groundingBlockText', () => {
  test('embeds the grounding object as JSON with an explain-not-rederive instruction', () => {
    const grounding = buildAnalysisGrounding(loopModel(), null);
    const text = groundingBlockText(grounding);
    expect(text).toMatch(/do NOT re-derive/i);
    expect(JSON.parse(text.slice(text.indexOf('{')))).toEqual(grounding);
  });
});


test('structural grounding preserves saved names and marks the catalogue as unranked',()=>{
 const source=loopModel(), loop=detectLoops(source).balancing[0];
 const grounding=buildAnalysisGrounding({...source,loopNames:{[loop.stableId]:'Mortality constraint'}},null);
 expect(grounding.loops[0]).toMatchObject({name:'Mortality constraint',stableId:loop.stableId,polarityUncertain:expect.any(Boolean)});
 expect(grounding.loopCatalogue).toMatchObject({discovered:2,enumerationTruncated:false});
 expect(grounding.loopCatalogue.selection).toContain('Not ranked by importance');
 expect(groundingBlockText(grounding)).toContain('Truncated counts are lower bounds');
});
test('run grounding bounds both scored and unscored loop lists with explicit omissions',()=>{
 const model=loopModel();
 const loops=Array.from({length:51},(_,i)=>({id:`R${i+1}`,stableId:`loop${i}`,type:'R',nodeIds:['pop','births'],nodeNames:['pop','births']}));
 const dom={loops,intervals:[0,1].map(time=>({time,dominantLoopId:null,shares:loops.slice(0,25).map(l=>({loopId:l.id,share:1/25}))})),method:'quick',enumerationTruncated:true};
 const grounding=buildAnalysisGrounding(model,null,{loopDominance:dom});
 expect(grounding.loopDominance.loops).toHaveLength(20);
 expect(grounding.loopDominance.unscoredLoops).toHaveLength(20);
 expect(grounding.loopDominance.omittedRankedLoops).toBe(5);
 expect(grounding.loopDominance.omittedUnscoredLoops).toBe(6);
 expect(grounding.loopDominance.loopCount.enumerationTruncated).toBe(true);
 expect(grounding.loops.filter(l=>typeof l!=='string')).toHaveLength(20);
});
