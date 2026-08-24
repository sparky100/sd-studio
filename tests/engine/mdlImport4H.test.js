import { describe, test, expect } from 'vitest';
import { mdlToModelJson } from '../../src/engine/mdlImport.js';
import { buildModel } from '../../src/engine/index.js';

// 4H (FN-20): Vensim .mdl (scalar) text-format import.

const CONTROL_BLOCK = `
FINAL TIME  = 50
	~	year
	~	The final time for the simulation.
	|

INITIAL TIME  = 0
	~	year
	~	The initial time for the simulation.
	|

TIME STEP  = 0.25
	~	year
	~	The time step for the simulation.
	|

SAVEPER =
        TIME STEP
	~	year [0,?]
	~	The frequency with which output is stored.
	|
`;

function popModel() {
  return `{UTF-8}
Population= INTEG (
	Births-Deaths,
		100)
	~	people
	~	The population stock
	|

Births=
	Population*Birth Fraction
	~	people/year
	~		|

Deaths=
	Population*Death Fraction
	~	people/year
	~		|

Birth Fraction=
	0.05
	~	1/year
	~		|

Death Fraction=
	0.03
	~	1/year
	~		|
${CONTROL_BLOCK}
\\\\\\---/// Sketch information - do not modify anything except names
V300  Do not put anything below this section - it will be ignored
*View 1
$192-192-192,0,Times New Roman|12||0-0-0|0-0-0|0-0-255|-1--1--1|-1--1--1|96,96,100,0
`;
}

describe('mdlToModelJson — INTEG decomposition (the classic births/deaths pattern)', () => {
  test('produces one stock, and claims the separately-defined Births/Deaths variables as its flows', () => {
    const { model, warnings } = mdlToModelJson(popModel());
    expect(warnings).toEqual([]);
    expect(model.stocks).toHaveLength(1);
    expect(model.stocks[0].name).toBe('Population');
    expect(model.stocks[0].initialEquation).toBe('100');

    expect(model.flows).toHaveLength(2);
    const births = model.flows.find(f => f.name === 'Births');
    const deaths = model.flows.find(f => f.name === 'Deaths');
    expect(births.destStockId).toBe(model.stocks[0].id);
    expect(births.sourceStockId).toBeNull();
    expect(deaths.sourceStockId).toBe(model.stocks[0].id);
    expect(deaths.destStockId).toBeNull();

    // Neither Births nor Deaths survives as a redundant standalone auxiliary.
    expect(model.auxiliaries.find(a => a.name === 'Births')).toBeUndefined();
    expect(model.auxiliaries.find(a => a.name === 'Deaths')).toBeUndefined();
  });

  test('a multi-word Vensim name is quoted correctly in the flow equations and left plain as the constant\'s own name', () => {
    const { model } = mdlToModelJson(popModel());
    const births = model.flows.find(f => f.name === 'Births');
    expect(births.equation).toBe('Population*"Birth Fraction"');
    expect(model.constants.find(c => c.name === 'Birth Fraction').value).toBe(0.05);
  });

  test('control variables map to experimentDefaults, including SAVEPER resolved from a "TIME STEP" reference', () => {
    const { model } = mdlToModelJson(popModel());
    expect(model.experimentDefaults.stopTime).toBe(50);
    expect(model.experimentDefaults.startTime).toBe(0);
    expect(model.experimentDefaults.dt).toBe(0.25);
    expect(model.experimentDefaults.savePer).toBe(0.25);
  });

  test('the sketch section is ignored, not imported as noise', () => {
    const { model } = mdlToModelJson(popModel());
    const names = [...model.stocks, ...model.flows, ...model.auxiliaries, ...model.constants].map(v => v.name);
    expect(names).not.toContain('V300  Do not put anything below this section - it will be ignored');
  });

  test('the imported model actually simulates correctly (exponential growth at the net rate)', () => {
    const { model } = mdlToModelJson(popModel());
    const config = { stopTime: model.experimentDefaults.stopTime, dt: model.experimentDefaults.dt, integrationMethod: 'rk4', outputVariables: [] };
    const result = buildModel(model, config).run();
    const stockId = model.stocks[0].id;
    // 2%/year net growth from 100 over 50 years -> 100 * e^1.
    expect(result.timeSeries[stockId].at(-1)).toBeCloseTo(100 * Math.exp(1), 0);
  });
});

describe('mdlToModelJson — WITH LOOKUP and RANDOM UNIFORM/NORMAL', () => {
  function reservoirModel() {
    return `{UTF-8}
Effect on Rate=
	WITH LOOKUP ( Ratio,
		((0,0),(1,1),(2,1.5),(3,1.6)))
	~	dmnl
	~		|

Ratio=
	2
	~	dmnl
	~		|

Noise=
	RANDOM UNIFORM(0, 10, 42)
	~	dmnl
	~		|

Reservoir= INTEG (
	Inflow*Effect on Rate-Outflow,
		50)
	~	units
	~		|

Inflow=
	5
	~	units/month
	~		|

Outflow=
	Reservoir*0.1
	~	units/month
	~		|
${CONTROL_BLOCK}`;
  }

  test('WITH LOOKUP synthesizes a real table function and rewrites the equation to LOOKUP(table, input)', () => {
    const { model, warnings } = mdlToModelJson(reservoirModel());
    expect(warnings.some(w => /LOOKUP/i.test(w))).toBe(false); // clean translation, no warning needed
    expect(model.tableFunctions).toHaveLength(1);
    expect(model.tableFunctions[0].xyData).toEqual([{ x: 0, y: 0 }, { x: 1, y: 1 }, { x: 2, y: 1.5 }, { x: 3, y: 1.6 }]);
    const effect = model.auxiliaries.find(a => a.name === 'Effect on Rate');
    expect(effect.equation).toBe(`LOOKUP(${model.tableFunctions[0].name}, Ratio)`);
  });

  test('RANDOM UNIFORM is rewritten with a warning about the dropped seed', () => {
    const { model, warnings } = mdlToModelJson(reservoirModel());
    const noise = model.auxiliaries.find(a => a.name === 'Noise');
    expect(noise.equation).toBe('UNIFORM(0, 10)');
    expect(warnings.some(w => /seed/i.test(w))).toBe(true);
  });

  test('a non-decomposable net expression (Inflow*Effect on Rate, a product not a +/- chain) synthesizes ONE flow, not a crash', () => {
    const { model } = mdlToModelJson(reservoirModel());
    const stockId = model.stocks[0].id;
    const inflowLike = model.flows.find(f => f.destStockId === stockId);
    expect(inflowLike.equation).toBe('(Inflow * "Effect on Rate")');
    expect(inflowLike.biflow).toBe(false); // decomposed into a directional term, not the whole-net-biflow fallback
  });

  test('the full model actually simulates without throwing', () => {
    const { model } = mdlToModelJson(reservoirModel());
    const config = { stopTime: model.experimentDefaults.stopTime, dt: model.experimentDefaults.dt, integrationMethod: 'rk4', outputVariables: [], seed: 42 };
    const result = buildModel(model, config).run();
    expect(result.timeSeries[model.stocks[0].id].every(v => Number.isFinite(v))).toBe(true);
  });
});

describe('mdlToModelJson — a genuinely non-decomposable net expression falls back to a single net biflow', () => {
  test('IF THEN ELSE at the top level of an INTEG net does not split into +/- terms, and warns', () => {
    const mdl = `{UTF-8}
Buffer= INTEG (
	IF THEN ELSE(Buffer<10, 5, -5),
		0)
	~	units
	~		|
${CONTROL_BLOCK}`;
    const { model, warnings } = mdlToModelJson(mdl);
    expect(model.flows).toHaveLength(1);
    expect(model.flows[0].biflow).toBe(true);
    expect(model.flows[0].destStockId).toBe(model.stocks[0].id);
    expect(model.flows[0].sourceStockId).toBeNull();
    expect(warnings.some(w => /net \(two-way\) flow/.test(w))).toBe(true);
  });
});

describe('mdlToModelJson — rejections', () => {
  test('a subscripted (arrayed) variable is rejected with a specific error', () => {
    const mdl = `{UTF-8}\nPop[Region]=\n\t5\n\t~\tpeople\n\t~\t\t|\n${CONTROL_BLOCK}`;
    expect(() => mdlToModelJson(mdl)).toThrow(/subscripted/i);
  });

  test('a macro definition is rejected with a specific error', () => {
    const mdl = `{UTF-8}\n:MACRO: FOO(x)\nFOO=x*2\n:END OF MACRO:\n${CONTROL_BLOCK}`;
    expect(() => mdlToModelJson(mdl)).toThrow(/macro/i);
  });

  test('empty input is rejected, not a crash', () => {
    expect(() => mdlToModelJson('')).toThrow();
    expect(() => mdlToModelJson('   ')).toThrow();
  });

  test('a file with no variable definitions at all is rejected with a clear message', () => {
    expect(() => mdlToModelJson('{UTF-8}\n\\\\\\---/// nothing here\n')).toThrow(/no variable/i);
  });
});

describe('mdlToModelJson — honesty defaults', () => {
  test('missing FINAL TIME / TIME STEP control variables default sensibly and warn', () => {
    const mdl = `{UTF-8}\nx=\n\t5\n\t~\t\n\t~\t\t|\n`;
    const { model, warnings } = mdlToModelJson(mdl);
    expect(model.experimentDefaults.stopTime).toBe(100);
    expect(model.experimentDefaults.dt).toBe(0.25);
    expect(warnings.some(w => /FINAL TIME/.test(w))).toBe(true);
    expect(warnings.some(w => /TIME STEP/.test(w))).toBe(true);
  });

  test('a duplicate variable definition keeps the first and warns about the rest', () => {
    const mdl = `{UTF-8}\nx=\n\t5\n\t~\t\n\t~\t\t|\n\nx=\n\t10\n\t~\t\n\t~\t\t|\n${CONTROL_BLOCK}`;
    const { model, warnings } = mdlToModelJson(mdl);
    expect(model.constants.filter(c => c.name === 'x')).toHaveLength(1);
    expect(model.constants[0].value).toBe(5);
    expect(warnings.some(w => /Duplicate/.test(w))).toBe(true);
  });
});
