import { describe, test, expect } from 'vitest';
import { xmileToModelJson, modelJsonToXmile, modelJsonToXmileWithReport } from '../../src/engine/xmile.js';
import { loopEquationToXmile } from '../../src/engine/xmileDialect.js';
import { canonicalXmileName, displayXmileName, xmileEquationName } from '../../src/engine/xmileNames.js';
import { runModel } from '../../src/engine/integrator.js';
import { validateModel } from '../../src/engine/validator.js';

// The XMILE gaps closed in ADR-048: name rules, function names both ways,
// graphical functions, modules, macros, groups, and the import report.

function xmile(variables, { vendor = 'isee systems, inc.', simSpecs = '<sim_specs method="Euler"><start>0</start><stop>10</stop><dt>1</dt></sim_specs>', extra = '', models = '' } = {}) {
  return `<?xml version="1.0"?><xmile version="1.0" xmlns="http://docs.oasis-open.org/xmile/ns/XMILE/v1.0"><header><name>T</name><vendor>${vendor}</vendor></header>${simSpecs}${extra}<model><variables>${variables}</variables></model>${models}</xmile>`;
}
const byName = (list, n) => list.find(v => v.name === n);
function run(model) {
  const all = [...model.stocks, ...model.flows, ...model.auxiliaries, ...model.constants];
  return runModel(model, { ...model.experimentDefaults, outputVariables: all.map(v => v.id) });
}
const last = (series) => series[series.length - 1];

describe('XMILE names', () => {
  test('canonical names ignore case and treat spaces, underscores and \\n alike', () => {
    expect(canonicalXmileName('Birth Rate')).toBe('birth_rate');
    expect(canonicalXmileName('BIRTH_RATE')).toBe('birth_rate');
    expect(canonicalXmileName('"birth  rate"')).toBe('birth_rate');
    expect(canonicalXmileName('birth\\nrate')).toBe('birth_rate');
  });

  test('display names turn Stella line breaks into a space or underscore', () => {
    expect(displayXmileName('Birth\\nRate')).toBe('Birth Rate');
    expect(displayXmileName('size_of_one\\ntime_harvest')).toBe('size_of_one_time_harvest');
  });

  test('export identifiers use underscores, and quote anything else', () => {
    expect(xmileEquationName('Birth Rate')).toBe('Birth_Rate');
    expect(xmileEquationName('Cost (£)')).toBe('"Cost (£)"');
    expect(xmileEquationName('time')).toBe('"time"');
  });

  test('flows connect, and equations resolve, whatever case or spacing the file uses', () => {
    const { model, report } = xmileToModelJson(xmile(`
      <stock name="Population"><eqn>100</eqn><inflow>births</inflow></stock>
      <flow name="Births"><eqn>population * BIRTH_RATE</eqn><non_negative/></flow>
      <aux name="Birth Rate"><eqn>0.1</eqn></aux>`));
    const births = byName(model.flows, 'Births');
    expect(births.destStockId).toBe(byName(model.stocks, 'Population').id);
    expect(births.equation).toBe('(Population * "Birth Rate")');
    expect(report.changed.some(m => /XMILE way/.test(m))).toBe(true);
    expect(validateModel(model, { errorsOnly: true }).errors).toEqual([]);
  });

  test('a reference to a name that does not exist is reported for review', () => {
    const { report } = xmileToModelJson(xmile('<aux name="a"><eqn>ghost * 2</eqn></aux>'));
    expect(report.review.some(m => /ghost/.test(m))).toBe(true);
  });
});

describe('XMILE functions on import', () => {
  const eq = (text, opts) => byName(xmileToModelJson(xmile(`<aux name="x"><eqn>1</eqn></aux><aux name="y"><eqn>${text}</eqn></aux>`, opts)).model.auxiliaries, 'y').equation;

  test('SMTH1, SMTH3, INIT, SAFEDIV and DELAY become Loop functions', () => {
    expect(eq('SMTH1(x, 3)')).toBe('SMOOTH(x, 3)');
    expect(eq('SMTH3(x, 3, 0)')).toBe('SMOOTH3(x, 3, 0)');
    expect(eq('INIT(x)')).toBe('INITIAL(x)');
    expect(eq('SAFEDIV(x, 0, 7)')).toBe('XIDZ(x, 0, 7)');
    expect(eq('SAFEDIV(x, 0)')).toBe('ZIDZ(x, 0)');
    expect(eq('DELAY(x, 2)')).toBe('DELAY_FIXED(x, 2, x)');
    expect(eq('LOG10(x)')).toBe('LOG(x)');
  });

  test('INT is floor in XMILE but truncation from a Vensim file', () => {
    expect(eq('INT(x)')).toBe('FLOOR(x)');
    expect(eq('INT(x)', { vendor: 'Ventana Systems, xmutil' })).toBe('INTEGER(x)');
  });

  test('infix MOD, unary plus and XMILE precedence for -a^b', () => {
    expect(eq('x MOD 3')).toBe('MODULO(x, 3)');
    expect(eq('+x')).toBe('x');
    expect(eq('-x^2')).toBe('-((x ^ 2))');
  });

  test('one-argument MIN/MAX over an array become VMIN/VMAX', () => {
    const { model } = xmileToModelJson(xmile(
      '<aux name="v"><dimensions><dim name="D"/></dimensions><eqn>1, 2, 3</eqn></aux><aux name="m"><eqn>MAX(v[*])</eqn></aux>',
      { extra: '<dimensions><dim name="D"><elem name="a"/><elem name="b"/><elem name="c"/></dim></dimensions>' },
    ));
    expect(byName(model.auxiliaries, 'm').equation).toBe('VMAX(v)');
    expect(byName(model.constants, 'v').value).toEqual({ a: 1, b: 2, c: 3 });
  });

  test('a function with no Loop equivalent is reported for review', () => {
    const { report } = xmileToModelJson(xmile('<aux name="y"><eqn>RANK(3)</eqn></aux>'));
    expect(report.review.some(m => /RANK\(\) has no Loop equivalent/.test(m))).toBe(true);
  });

  test('XMILE PULSE moves its amount in one step, as Stella does', () => {
    const { model } = xmileToModelJson(xmile(
      '<stock name="S"><eqn>0</eqn><inflow>f</inflow></stock><flow name="f"><eqn>PULSE(10, 3)</eqn><non_negative/></flow>',
      { simSpecs: '<sim_specs method="Euler"><start>0</start><stop>6</stop><dt>0.5</dt></sim_specs>' },
    ));
    const r = run(model);
    expect(last(r.timeSeries[byName(model.stocks, 'S').id])).toBeCloseTo(10, 9);
  });

  test('a repeating XMILE PULSE becomes PULSE_TRAIN', () => {
    expect(eq('PULSE(5, 2, 3)')).toBe('PULSE_TRAIN((5 / 1), 2, 1, 3)');
  });

  test('DT and PI are replaced by their values; a {comment} placeholder by 0', () => {
    const { model, report } = xmileToModelJson(xmile('<aux name="a"><eqn>DT * PI</eqn></aux><aux name="b"><eqn>{Enter equation}</eqn></aux>'));
    expect(byName(model.auxiliaries, 'a').equation).toBe(`(1 * ${Math.PI})`);
    expect(byName(model.constants, 'b')).toBeUndefined();
    expect(report.review.some(m => /placeholder/.test(m))).toBe(true);
  });
});

describe('XMILE graphical functions', () => {
  test('a standalone <gf> used as table(x), spread over <xscale>, with a sep="…"', () => {
    const { model } = xmileToModelJson(xmile(`
      <gf name="effect"><xscale min="0" max="10"/><ypts sep=";">0;5;10</ypts></gf>
      <aux name="out"><eqn>effect(TIME)</eqn></aux>`));
    const tf = byName(model.tableFunctions, 'effect');
    expect(tf.xyData).toEqual([{ x: 0, y: 0 }, { x: 5, y: 5 }, { x: 10, y: 10 }]);
    expect(byName(model.auxiliaries, 'out').equation).toBe('LOOKUP(effect, TIME)');
    const r = run(model);
    expect(r.timeSeries[byName(model.auxiliaries, 'out').id][4]).toBeCloseTo(4, 9);
  });

  test('an expression as a graphical function input gets its own input variable', () => {
    const { model, report } = xmileToModelJson(xmile(`
      <aux name="a"><eqn>2</eqn></aux>
      <aux name="g"><eqn>a * 2</eqn><gf><xpts>0,10</xpts><ypts>0,100</ypts></gf></aux>`));
    const input = byName(model.auxiliaries, 'g input');
    expect(input.equation).toBe('a * 2');
    expect(byName(model.tableFunctions, 'g').inputVariableId).toBe(input.id);
    expect(report.changed.some(m => /separate input variable/.test(m))).toBe(true);
  });
});

describe('XMILE modules, macros and groups', () => {
  test('modules flatten into sub-models, with inputs connected to their sources', () => {
    const xml = xmile(`
      <module name="Firm A"><connect to="price" from=".market_price"/></module>
      <module name="Firm B"><connect to="price" from=".market_price"/></module>
      <aux name="market price"><eqn>5</eqn></aux>`, {
      models: `<model name="Firm A"><variables><aux name="price"><eqn>{input}</eqn></aux><aux name="revenue"><eqn>price * 10</eqn></aux></variables></model>
        <model name="Firm B"><variables><aux name="price"><eqn>{input}</eqn></aux><aux name="revenue"><eqn>price * 20</eqn></aux></variables></model>`,
    });
    const { model } = xmileToModelJson(xml);
    expect(model.subModels.map(s => s.name)).toEqual(['Firm A', 'Firm B']);
    const a = byName(model.auxiliaries, 'revenue (Firm A)');
    expect(a.equation).toBe('("market price" * 10)');
    expect(a.subModelId).toBe(model.subModels[0].id);
    expect(byName(model.auxiliaries, 'price')).toBeUndefined();
    expect(validateModel(model, { errorsOnly: true }).errors).toEqual([]);
  });

  test('an expression macro is expanded where it is called', () => {
    const { model } = xmileToModelJson(xmile('<aux name="x"><eqn>3</eqn></aux><aux name="y"><eqn>TWICE_PLUS(x, 1)</eqn></aux>', {
      extra: '<macro name="TWICE PLUS"><parm>a</parm><parm>b</parm><eqn>a * 2 + b</eqn></macro>',
    }));
    expect(byName(model.auxiliaries, 'y').equation).toBe('((x * 2) + 1)');
  });

  test('a macro with its own stocks is reported, not silently dropped', () => {
    const { report } = xmileToModelJson(xmile('<aux name="y"><eqn>M(1)</eqn></aux>', {
      extra: '<macro name="M"><parm>a</parm><eqn>s</eqn><variables><stock name="s"><eqn>a</eqn></stock></variables></macro>',
    }));
    expect(report.review.some(m => /Macro 'M'/.test(m))).toBe(true);
  });

  test('groups become sub-models and export back as groups', () => {
    const { model } = xmileToModelJson(xmile('<aux name="a"><eqn>1</eqn></aux><group name="Prices"><entity name="a"/></group>'));
    expect(model.subModels).toEqual([{ id: 'sm_prices', name: 'Prices' }]);
    const xml = modelJsonToXmile(model);
    expect(xml).toContain('<group name="Prices">');
    expect(xmileToModelJson(xml).model.constants[0].subModelId).toBe('sm_prices');
  });

  test('a stock initial value that reads another stock is resolved at import', () => {
    const { model } = xmileToModelJson(xmile('<stock name="A"><eqn>5</eqn></stock><stock name="B"><eqn>A * 2</eqn></stock>'));
    expect(byName(model.stocks, 'B').initialEquation).toBe('((5) * 2)');
  });
});

describe('XMILE sim_specs', () => {
  test('a file without a method is Euler, the XMILE default', () => {
    const { model } = xmileToModelJson(xmile('<aux name="a"><eqn>1</eqn></aux>', { simSpecs: '<sim_specs><start>0</start><stop>1</stop><dt>0.5</dt></sim_specs>' }));
    expect(model.experimentDefaults.integrationMethod).toBe('euler');
  });

  test('a reciprocal dt is inverted', () => {
    const { model } = xmileToModelJson(xmile('<aux name="a"><eqn>1</eqn></aux>', { simSpecs: '<sim_specs><start>0</start><stop>1</stop><dt reciprocal="true">4</dt></sim_specs>' }));
    expect(model.experimentDefaults.dt).toBe(0.25);
  });

  test('<non_negative>false</non_negative> means a two-way flow', () => {
    const { model } = xmileToModelJson(xmile('<flow name="f"><eqn>1</eqn><non_negative>false</non_negative></flow>'));
    expect(model.flows[0].biflow).toBe(true);
  });
});

describe('XMILE export vocabulary', () => {
  const ctx = { nameFor: xmileEquationName, elementFor: xmileEquationName, dimCount: () => 1, note: () => {} };

  test('Loop functions are written with their XMILE names and meaning', () => {
    expect(loopEquationToXmile('SMOOTH(x, 3)', ctx)).toBe('SMTH1(x, 3)');
    expect(loopEquationToXmile('XIDZ(a, b, 1)', ctx)).toBe('SAFEDIV(a, b, 1)');
    expect(loopEquationToXmile('ZIDZ(a, b)', ctx)).toBe('SAFEDIV(a, b)');
    expect(loopEquationToXmile('INITIAL(x)', ctx)).toBe('INIT(x)');
    expect(loopEquationToXmile('DELAY_FIXED(x, 2, 0)', ctx)).toBe('DELAY(x, 2, 0)');
    expect(loopEquationToXmile('IF_THEN_ELSE(a > 1, 2, 3)', ctx)).toBe('(IF (a > 1) THEN 2 ELSE 3)');
    expect(loopEquationToXmile('PULSE(5, 2, 1)', ctx)).toBe('(IF TIME >= 2 AND TIME < 2 + 1 THEN 5 ELSE 0)');
    expect(loopEquationToXmile('LOOKUP(effect, x)', ctx)).toBe('effect(x)');
    expect(loopEquationToXmile('"Birth Rate" * 2', ctx)).toBe('(Birth_Rate * 2)');
    expect(loopEquationToXmile('SUM(v)', ctx)).toBe('SUM(v[*])');
  });

  test('an equation that needs no change is written exactly as it was', () => {
    expect(loopEquationToXmile('rate * 2', ctx)).toBe('rate * 2');
  });

  test('SAMPLE_IF_TRUE and name clashes are reported on export', () => {
    const { report } = modelJsonToXmileWithReport({
      name: 'X', stocks: [], flows: [], tableFunctions: [],
      constants: [{ id: 'c1', name: 'Rate', value: 1 }, { id: 'c2', name: 'rate', value: 2 }],
      auxiliaries: [{ id: 'a1', name: 'held', equation: 'SAMPLE_IF_TRUE(TIME > 1, Rate, 0)' }],
      experimentDefaults: {},
    });
    expect(report.review.some(m => /SAMPLE_IF_TRUE/.test(m))).toBe(true);
    expect(report.review.some(m => /same name to XMILE/.test(m))).toBe(true);
  });

  test('a model using Loop-only shapes runs the same after export and re-import', () => {
    const original = {
      name: 'Round trip', description: '',
      stocks: [{ id: 's1', name: 'Stock Level', units: '', initialEquation: '10', nonNegative: false }],
      flows: [{ id: 'f1', name: 'In Flow', units: '', equation: 'PULSE(4, 2, 3) + SMOOTH("Target Value", 2) * 0.1 + XIDZ(1, TIME - 5, 0) + INTEGER(-TIME / 4) + LOOKUP(Curve, TIME)', sourceStockId: null, destStockId: 's1', biflow: true }],
      auxiliaries: [{ id: 'a1', name: 'Target Value', units: '', equation: 'IF_THEN_ELSE(TIME > 4, 20, INITIAL("Stock Level")) - -2 ^ 2' }],
      constants: [],
      tableFunctions: [{ id: 'tf1', name: 'Curve', inputVariableId: null, outputUnits: '', xyData: [{ x: 0, y: 0 }, { x: 10, y: 5 }], interpolation: 'linear', description: '' }],
      subModels: [{ id: 'sm1', name: 'Core' }],
      causalLinks: [], goals: [], graph: { nodes: {} },
      experimentDefaults: { startTime: 0, stopTime: 12, dt: 0.25, integrationMethod: 'euler' },
    };
    original.stocks[0].subModelId = 'sm1';
    const xml = modelJsonToXmile(original);
    expect(xml).toContain('SMTH1(');
    expect(xml).toContain('SAFEDIV(');
    expect(xml).toContain('INIT(');
    expect(xml).not.toContain('IF_THEN_ELSE');
    const { model } = xmileToModelJson(xml);
    expect(validateModel(model, { errorsOnly: true }).errors).toEqual([]);
    const before = run(original).timeSeries.s1;
    const after = run(model).timeSeries[byName(model.stocks, 'Stock Level').id];
    expect(after.length).toBe(before.length);
    after.forEach((v, i) => expect(v).toBeCloseTo(before[i], 9));
    expect(byName(model.stocks, 'Stock Level').subModelId).toBeDefined();
  });
});
