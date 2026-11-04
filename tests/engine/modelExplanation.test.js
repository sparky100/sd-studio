import { describe, test, expect } from 'vitest';
import {
  buildVariableIndex,
  findVariable,
  buildDerivation,
  explainVariable,
  explainSubModel,
  explainModel,
  buildExplanationContext,
  resolveExplanationFocus,
  renderExplanationContext,
  buildQuestionContext,
  DEFAULT_MAX_DEPTH,
} from '../../src/engine/modelExplanation.js';
import { validateModel } from '../../src/engine/validator.js';

// A model with the features an explanation has to survive: a feedback
// loop in the EQUATIONS (not just in the causal links), a sub-model with
// a boundary on both sides, evidence and assumptions, a goal, a causal
// link, a subscripted variable, and a constant with no units (so the
// validator has something to say about it).
function fixture() {
  return {
    name: 'Energy pathways',
    description: 'A decarbonisation pathway model.',
    notes: 'Assumes a 2030 policy switch.',
    stocks: [
      { id: 's_cap', name: 'Capacity', units: 'GW', initialEquation: '10', subModelId: 'sm_supply', description: 'Installed capacity.' },
      { id: 's_dem', name: 'Demand', units: 'GW', initialEquation: '8', subModelId: 'sm_supply' },
      { id: 's_emp', name: 'Employment', units: 'people', initialEquation: '100' },
    ],
    flows: [
      // Material moves FROM the source stock TO the destination stock, so
      // Build rate is an OUTFLOW of Capacity and Retirement is an INFLOW
      // of it. Build rate reads Capacity, which closes a feedback loop (a
      // drawn link the equation doesn't contain would not).
      { id: 'f_build', name: 'Build rate', units: 'GW/year', equation: '"Base rate" * Capacity / 10', sourceStockId: 's_cap', destStockId: 's_dem', subModelId: 'sm_supply' },
      { id: 'f_retire', name: 'Retirement', units: 'GW/year', equation: '"Base rate" / 2', sourceStockId: 's_dem', destStockId: 's_cap' },
    ],
    auxiliaries: [
      { id: 'a_util', name: 'Utilisation', units: '1', equation: 'Capacity * Feedback' },
      { id: 'a_fb', name: 'Feedback', units: '1', equation: 'Utilisation * 1.05' },
    ],
    constants: [
      { id: 'c_base', name: 'Base rate', units: 'GW/year', value: 2, min: 0, max: 10 },
      { id: 'c_bare', name: 'Untuned', units: '', value: 1 },
    ],
    tableFunctions: [
      { id: 't_curve', name: 'Cost curve', xyData: [{ x: 0, y: 1 }, { x: 10, y: 2 }] },
    ],
    subModels: [
      { id: 'sm_supply', name: 'Supply', color: '#336699' },
    ],
    causalLinks: [
      { id: 'cl_1', fromId: 's_cap', toId: 'f_build', polarity: '+', description: 'More capacity, more build.' },
    ],
    goals: [
      { id: 'g_1', label: 'Capacity above 40', variableId: 's_cap', metric: 'stock final', operator: '>', target: 40 },
    ],
    evidence: [
      { id: 'e_1', type: 'data', description: 'Historical capacity data', source: 'National Grid', dateCaptured: '2026-01-01' },
    ],
    assumptions: [
      { id: 'as_1', text: 'Build rates are unconstrained', contested: true },
    ],
    backingLinks: [
      { id: 'bl_1', recordType: 'evidence', recordId: 'e_1', targetType: 'stock', targetId: 's_cap' },
      { id: 'bl_2', recordType: 'assumption', recordId: 'as_1', targetType: 'variable', targetId: 'a_util' },
    ],
    subscriptRanges: [
      { id: 'r_region', name: 'Region', elements: ['North', 'South'] },
    ],
    experimentDefaults: { stopTime: 100, dt: 0.25, integrationMethod: 'rk4', warmupPeriod: 0, seed: 42, stochasticTerms: false, timeUnit: 'years' },
  };
}

describe('buildVariableIndex', () => {
  test('indexes every variable by name, across kinds', () => {
    const { byName } = buildVariableIndex(fixture());
    expect(byName.get('Capacity').id).toBe('s_cap');
    expect(byName.get('Capacity').kind).toBe('stock');
    expect(byName.get('Base rate').kind).toBe('constant');
    expect(byName.get('Cost curve').kind).toBe('tableFunction');
  });

  test('a duplicate name is reported rather than silently resolved', () => {
    const m = fixture();
    m.auxiliaries.push({ id: 'a_dup', name: 'Capacity', units: 'GW', equation: '1' });
    const { byName, duplicates } = buildVariableIndex(m);
    expect(byName.get('Capacity').id).toBe('s_cap'); // the first wins
    expect([...duplicates]).toEqual(['Capacity']);
  });

  test('findVariable finds a variable by id across kinds', () => {
    const m = fixture();
    expect(findVariable(m, 'f_build').kind).toBe('flow');
    expect(findVariable(m, 'nope')).toBeNull();
  });
});

describe('buildDerivation', () => {
  test('a constant is a leaf carrying its value', () => {
    const node = buildDerivation(fixture(), 'c_base');
    expect(node.kind).toBe('constant');
    expect(node.source).toEqual({ label: 'Value', text: '2' });
    expect(node.children).toEqual([]);
  });

  test('a subscripted constant carries its per-element values, not "[object Object]"', () => {
    const m = fixture();
    m.constants.push({ id: 'c_mix', name: 'Segment mix', units: '1', value: { Default: 0.5, Fixed: 0.3 } });
    const node = buildDerivation(m, 'c_mix');
    expect(node.source).toEqual({ label: 'Value', text: 'Default: 0.5; Fixed: 0.3' });
  });

  // A constant has nothing under it, so it must never be reported as
  // "expansion stopped here" — that reads as "something is under this"
  // and there is not.
  test('a constant is a leaf even at the depth limit', () => {
    const m = fixture();
    m.auxiliaries.push({ id: 'a_rate', name: 'Rate', units: 'GW/year', equation: '"Base rate"' });
    const node = buildDerivation(m, 'a_rate', { maxDepth: 1 });
    const constant = node.children.find(c => c.name === 'Base rate');
    expect(constant.kind).toBe('constant');
    expect(constant.truncated).toBe(false);
    expect(constant.children).toEqual([]);
  });

  test('an auxiliary expands to the variables its formula references', () => {
    const node = buildDerivation(fixture(), 'a_util');
    expect(node.source.label).toBe('Equation');
    expect(node.source.text).toBe('Capacity * Feedback');
    expect(node.children.map(c => c.name)).toEqual(['Capacity', 'Feedback']);
  });

  test('a referenced stock is a node with its own initial condition and flows', () => {
    const node = buildDerivation(fixture(), 'a_util');
    const capacity = node.children.find(c => c.name === 'Capacity');
    expect(capacity.kind).toBe('stock');
    expect(capacity.source.label).toBe('Initial condition');
    // Build rate moves material OUT of Capacity; Retirement moves it IN.
    expect(capacity.outflows.map(f => f.name)).toEqual(['Build rate']);
    expect(capacity.inflows.map(f => f.name)).toEqual(['Retirement']);
  });

  // The whole point of the cycle guard: in system dynamics a feedback
  // loop is the NORMAL case, and naive recursion never terminates.
  test('a feedback loop terminates and is marked as a loop', () => {
    const node = buildDerivation(fixture(), 'a_util');
    const feedback = node.children.find(c => c.name === 'Feedback');
    const utilisation = feedback.children.find(c => c.name === 'Utilisation');
    expect(utilisation.cycle).toBe(true);
    expect(utilisation.children).toEqual([]);
    expect(utilisation.note).toMatch(/feedback loop/i);
  });

  test('the expansion is capped at the depth limit and says so', () => {
    const m = fixture();
    m.auxiliaries.push(
      { id: 'a_x', name: 'X', units: '1', equation: 'Y' },
      { id: 'a_y', name: 'Y', units: '1', equation: 'Z' },
      { id: 'a_z', name: 'Z', units: '1', equation: '1' },
    );
    // maxDepth 2 means two levels below the root: X -> Y -> Z, and Z is
    // where the expansion stops.
    const node = buildDerivation(m, 'a_x', { maxDepth: 2 });
    const y = node.children.find(c => c.name === 'Y');
    expect(y.truncated).toBe(false);
    const z = y.children.find(c => c.name === 'Z');
    expect(z.truncated).toBe(true);
    expect(z.children).toEqual([]);
  });

  test('the default depth is bounded', () => {
    expect(DEFAULT_MAX_DEPTH).toBeGreaterThan(0);
    expect(DEFAULT_MAX_DEPTH).toBeLessThan(10);
  });

  // The parser rejects an identifier that is not a variable in the model,
  // so a typo in a formula is a PARSE ERROR. The honest answer is to
  // say so and quote the reason — an empty tree would read as "this
  // variable has no inputs".
  test('a formula that cannot be parsed says so, rather than showing an empty tree', () => {
    const m = fixture();
    m.auxiliaries.push({ id: 'a_bad', name: 'Broken', units: '1', equation: 'Nonexistent + 1' });
    const node = buildDerivation(m, 'a_bad');
    expect(node.parseError).toBeTruthy();
    expect(node.parseError).toContain("isn't a variable in this model");
    expect(node.children).toEqual([]);
    expect(node.note).toMatch(/could not be read/i);
  });

  test('a variable that is not in the model has no derivation', () => {
    expect(buildDerivation(fixture(), 'nope')).toBeNull();
  });
});

describe('explainVariable', () => {
  test('gives the formula, units and description', () => {
    const e = explainVariable(fixture(), 's_cap');
    expect(e.kind).toBe('stock');
    expect(e.name).toBe('Capacity');
    expect(e.units).toBe('GW');
    expect(e.description).toBe('Installed capacity.');
    expect(e.source).toEqual({ label: 'Initial condition', text: '10' });
  });

  test('lists what depends on the variable', () => {
    const e = explainVariable(fixture(), 's_cap');
    const via = e.references.map(r => `${r.name}:${r.via}`);
    expect(via).toContain('Utilisation:equation');
    expect(via).toContain('Build rate:causalLink');
  });

  test('lists the causal links touching it, with direction and polarity', () => {
    const e = explainVariable(fixture(), 's_cap');
    expect(e.links).toHaveLength(1);
    expect(e.links[0]).toMatchObject({ from: 'Capacity', to: 'Build rate', direction: 'outgoing', polarity: '+' });
  });

  test('lists the feedback loops the variable sits in', () => {
    const e = explainVariable(fixture(), 's_cap');
    expect(e.loops.length).toBeGreaterThan(0);
    expect(e.loops[0].type).toMatch(/^[RB]$/);
  });

  test('lists the goals that measure it', () => {
    const e = explainVariable(fixture(), 's_cap');
    expect(e.goals).toHaveLength(1);
    expect(e.goals[0].label).toBe('Capacity above 40');
  });

  test('lists the evidence behind it', () => {
    const e = explainVariable(fixture(), 's_cap');
    expect(e.backing).toHaveLength(1);
    expect(e.backing[0].recordType).toBe('evidence');
    expect(e.backing[0].detail).toBe('Historical capacity data');
    expect(e.backing[0].source).toBe('National Grid');
  });

  test('lists the assumption behind an auxiliary, marked contested', () => {
    const e = explainVariable(fixture(), 'a_util');
    expect(e.backing).toHaveLength(1);
    expect(e.backing[0].recordType).toBe('assumption');
    expect(e.backing[0].contested).toBe(true);
  });

  test('surfaces the validator warnings that pertain to the variable', () => {
    // The explanation engine does not RUN the validator — it reports what
    // the validator already found. The caller supplies the result.
    const validation = validateModel(fixture());
    const e = explainVariable(fixture(), 'c_bare', { validation });
    expect(e.warnings.some(w => w.includes("'Untuned'"))).toBe(true);
  });

  test('with no validation supplied, there are no per-variable warnings', () => {
    expect(explainVariable(fixture(), 'c_bare').warnings).toEqual([]);
  });

  test('knows which sub-model the variable is in', () => {
    const e = explainVariable(fixture(), 's_cap');
    expect(e.subModel).toEqual({ id: 'sm_supply', name: 'Supply', color: '#336699' });
  });

  test('a stock lists its flows', () => {
    const e = explainVariable(fixture(), 's_cap');
    expect(e.flows.outflows).toEqual(['Build rate']);
    expect(e.flows.inflows).toEqual(['Retirement']);
  });

  test('reports subscript dimensions', () => {
    const m = fixture();
    m.stocks[0].subscripts = ['r_region'];
    const e = explainVariable(m, 's_cap');
    expect(e.subscripts.dimensions[0].name).toBe('Region');
    expect(e.subscripts.dimensions[0].elements).toEqual(['North', 'South']);
    expect(e.subscripts.elementCount).toBe(2);
  });

  test('a scalar variable has no subscript information', () => {
    expect(explainVariable(fixture(), 's_cap').subscripts).toBeNull();
  });

  test('an unknown id explains nothing', () => {
    expect(explainVariable(fixture(), 'nope')).toBeNull();
  });
});

describe('explainSubModel', () => {
  test('lists its members', () => {
    const e = explainSubModel(fixture(), 'sm_supply');
    expect(e.name).toBe('Supply');
    expect(e.memberCount).toBe(3);
    expect(e.members.map(m => m.name).sort()).toEqual(['Build rate', 'Capacity', 'Demand']);
  });

  test('shows the internal accumulation structure', () => {
    const e = explainSubModel(fixture(), 'sm_supply');
    const build = e.internalFlows.find(f => f.name === 'Build rate');
    expect(build).toMatchObject({ from: 'Capacity', to: 'Demand', fromInside: true, toInside: true });
  });

  // The boundary is the point of this function: what the sub-model takes
  // in, and what it feeds to the outside.
  test('detects what flows in from outside', () => {
    const e = explainSubModel(fixture(), 'sm_supply');
    const names = e.boundary.inputs.map(i => i.name);
    expect(names).toContain('Base rate');   // read by the inside Build rate
    expect(names).toContain('Retirement'); // an outside flow that drains an inside stock
  });

  test('detects what flows out to the outside', () => {
    const e = explainSubModel(fixture(), 'sm_supply');
    const names = e.boundary.outputs.map(o => o.name);
    expect(names).toContain('Capacity');   // read by the outside Utilisation
    expect(names).toContain('Retirement'); // an outside flow fed by an inside stock
  });

  test('the boundary says how each crossing happens', () => {
    const e = explainSubModel(fixture(), 'sm_supply');
    const base = e.boundary.inputs.find(i => i.name === 'Base rate');
    expect(base.via).toBe('equation');
    expect(base.from).toBe('Build rate');
  });

  test('shows the stocks it owns and what drives them', () => {
    const e = explainSubModel(fixture(), 'sm_supply');
    const demand = e.stocks.find(s => s.name === 'Demand');
    expect(demand.inflows.map(f => f.name)).toEqual(['Build rate']);
    expect(demand.inflows[0].inside).toBe(true);
  });

  test('reports how much of it is backed by evidence', () => {
    const e = explainSubModel(fixture(), 'sm_supply');
    expect(e.evidenceCoverage).toEqual({ backed: 1, total: 3 });
  });

  test('lists the goals its members are measured by', () => {
    const e = explainSubModel(fixture(), 'sm_supply');
    expect(e.goals.map(g => g.label)).toEqual(['Capacity above 40']);
  });

  test('lists the feedback loops its members sit in', () => {
    const e = explainSubModel(fixture(), 'sm_supply');
    expect(e.loops.length).toBeGreaterThan(0);
    expect(e.loops[0].members.length).toBeGreaterThan(1);
  });

  test('an unknown id explains nothing', () => {
    expect(explainSubModel(fixture(), 'nope')).toBeNull();
  });
});

describe('the caller may supply the validation', () => {
  // Validating the whole model is the expensive part of an explanation,
  // and the app already has the result — so a caller that has it should
  // not pay for it twice. And a caller that does NOT have it must not
  // have it computed on its behalf: an explanation panel that re-validates
  // the model on every render would make the canvas slow.
  test('a supplied validation is used rather than recomputed', () => {
    const m = fixture();
    const supplied = { errors: [], warnings: ['Stock \'Capacity\': supplied warning.'] };
    const e = explainVariable(m, 's_cap', { validation: supplied });
    expect(e.warnings).toEqual(['Stock \'Capacity\': supplied warning.']);
  });

  test('without one, nothing is validated on the caller\'s behalf', () => {
    const e = explainVariable(fixture(), 'c_bare');
    expect(e.warnings).toEqual([]);
  });
});

describe('explainModel', () => {
  test('summarises the model', () => {
    const e = explainModel(fixture());
    expect(e.name).toBe('Energy pathways');
    expect(e.counts).toMatchObject({ stocks: 3, flows: 2, auxiliaries: 2, constants: 2, subModels: 1, goals: 1 });
  });

  test('indexes every variable, compactly', () => {
    const e = explainModel(fixture());
    // 3 stocks + 2 flows + 2 auxiliaries + 2 constants + 1 table function
    expect(e.variables).toHaveLength(10);
    expect(e.variables.find(v => v.name === 'Capacity')).toMatchObject({ kind: 'stock', units: 'GW', subModelId: 'sm_supply' });
  });

  test('counts the sub-models and their members', () => {
    const e = explainModel(fixture());
    expect(e.subModels).toHaveLength(1);
    expect(e.subModels[0]).toMatchObject({ name: 'Supply', memberCount: 3 });
  });

  test('lists the feedback loops', () => {
    const e = explainModel(fixture());
    expect(e.loops.length).toBeGreaterThan(0);
    expect(e.loops[0].members.length).toBeGreaterThan(1);
  });

  test('lists the evidence and assumptions', () => {
    const e = explainModel(fixture());
    expect(e.evidence[0].description).toBe('Historical capacity data');
    expect(e.assumptions[0].contested).toBe(true);
  });

  test('reports ambiguous names', () => {
    const m = fixture();
    m.auxiliaries.push({ id: 'a_dup', name: 'Capacity', units: 'GW', equation: '1' });
    expect(explainModel(m).ambiguousNames).toEqual(['Capacity']);
  });
});

describe('buildExplanationContext', () => {
  test('bundles the model summary with a focused variable', () => {
    const ctx = buildExplanationContext(fixture(), { variableId: 's_cap', question: 'how is this calculated?' });
    expect(ctx.focusKind).toBe('variable');
    expect(ctx.focus.name).toBe('Capacity');
    expect(ctx.model.name).toBe('Energy pathways');
    expect(ctx.question).toBe('how is this calculated?');
  });

  test('bundles the model summary with a focused sub-model', () => {
    const ctx = buildExplanationContext(fixture(), { subModelId: 'sm_supply' });
    expect(ctx.focusKind).toBe('subModel');
    expect(ctx.focus.name).toBe('Supply');
  });

  test('works with no focus at all', () => {
    const ctx = buildExplanationContext(fixture());
    expect(ctx.focus).toBeNull();
    expect(ctx.focusKind).toBeNull();
  });
});

// ── The retrieval problem ───────────────────────────────────────────────────
// Deciding which element a question is about is the part that decides
// whether a conversational surface about a model is trustworthy. An
// assistant handed the whole model would sometimes pick the wrong
// variable and answer confidently about it.

describe('resolveExplanationFocus', () => {
  test('finds the element a question names', () => {
    const f = resolveExplanationFocus(fixture(), 'How is Capacity calculated?');
    expect(f.kind).toBe('variable');
    expect(f.variableKind).toBe('stock');
    expect(f.id).toBe('s_cap');
  });

  test('matches case-insensitively', () => {
    expect(resolveExplanationFocus(fixture(), 'how does UTILISATION work?').id).toBe('a_util');
  });

  test('finds a sub-model', () => {
    const f = resolveExplanationFocus(fixture(), 'How does the Supply sub-model work?');
    expect(f.kind).toBe('subModel');
    expect(f.id).toBe('sm_supply');
  });

  // A name inside a longer name is not a match: "Capacity" must not match
  // a question about "Capacity factor".
  test('a name is only matched on a word boundary', () => {
    const m = fixture();
    m.auxiliaries.push({ id: 'a_cap2', name: 'Capacity factor', units: '1', equation: '1' });
    const f = resolveExplanationFocus(m, 'How is Capacity factor used?');
    expect(f.id).toBe('a_cap2');
  });

  test('the longer name wins when two start at the same place', () => {
    const m = fixture();
    m.auxiliaries.push({ id: 'a_chain', name: 'Supply chain', units: '1', equation: '1' });
    const f = resolveExplanationFocus(m, 'How does Supply chain work?');
    expect(f.id).toBe('a_chain');
  });

  test('the earliest mention wins', () => {
    const m = fixture();
    m.auxiliaries.push({ id: 'a_late', name: 'Emissions', units: '1', equation: '1' });
    const f = resolveExplanationFocus(m, 'How does Emissions relate to Capacity?');
    expect(f.id).toBe('a_late');
  });

  test('a question naming nothing has no focus', () => {
    const f = resolveExplanationFocus(fixture(), 'What is this model trying to do?');
    expect(f.kind).toBeNull();
    expect(f.id).toBeNull();
  });

  // A name on two different elements is ambiguous, and guessing is how an
  // explanation ends up confidently wrong.
  test('a name on two elements is reported as ambiguous, not guessed at', () => {
    const m = fixture();
    m.auxiliaries.push({ id: 'a_dup', name: 'Capacity', units: '1', equation: '1' });
    const f = resolveExplanationFocus(m, 'How is Capacity calculated?');
    expect(f.ambiguous).toBe(true);
    expect(f.kind).toBeNull();
    expect(f.candidates).toHaveLength(2);
  });

  test('the candidate list covers every element', () => {
    const f = resolveExplanationFocus(fixture(), 'anything');
    // 3 stocks + 2 flows + 2 auxiliaries + 2 constants + 1 table function
    // + 1 sub-model
    expect(f.candidates).toHaveLength(11);
  });
});

describe('renderExplanationContext', () => {
  test('renders the model structure', () => {
    const ctx = buildExplanationContext(fixture());
    const text = renderExplanationContext(ctx);
    expect(text).toContain('Model: Energy pathways');
    expect(text).toContain('3 stocks');
    expect(text).toContain('Feedback loops in the model:');
  });

  test('renders the focused element and how it is calculated', () => {
    const ctx = buildExplanationContext(fixture(), { variableId: 'a_util' });
    const text = renderExplanationContext(ctx);
    expect(text).toContain('The question is about: Utilisation (auxiliary');
    expect(text).toContain('How it is calculated:');
    expect(text).toContain('Capacity');
  });

  test('renders a sub-model and its boundary', () => {
    const ctx = buildExplanationContext(fixture(), { subModelId: 'sm_supply' });
    const text = renderExplanationContext(ctx);
    expect(text).toContain('The question is about the sub-model: Supply');
    expect(text).toContain('It takes in from outside:');
    expect(text).toContain('It feeds to the outside:');
  });

  test('a long model\'s element list is truncated, so the prompt stays a sane size', () => {
    const m = fixture();
    for (let i = 0; i < 80; i++) m.auxiliaries.push({ id: `a${i}`, name: `Aux ${i}`, units: '1', equation: '1' });
    const text = renderExplanationContext(buildExplanationContext(m));
    // The fixture's 10 elements plus 80 more; 40 are listed.
    expect(text).toContain('… and 50 more');
  });
});

describe('buildQuestionContext', () => {
  test('resolves the question and focuses the element it names', () => {
    const ctx = buildQuestionContext(fixture(), 'How is Capacity calculated?');
    expect(ctx.focusKind).toBe('variable');
    expect(ctx.focus.name).toBe('Capacity');
    expect(ctx.ambiguous).toBe(false);
  });

  test('a general question gets the model summary and no focus', () => {
    const ctx = buildQuestionContext(fixture(), 'What is this model trying to do?');
    expect(ctx.focusKind).toBeNull();
    expect(ctx.model.counts.stocks).toBe(3);
  });

  test('an ambiguous question is flagged, and no element is focused', () => {
    const m = fixture();
    m.auxiliaries.push({ id: 'a_dup', name: 'Capacity', units: '1', equation: '1' });
    const ctx = buildQuestionContext(m, 'How is Capacity calculated?');
    expect(ctx.ambiguous).toBe(true);
    expect(ctx.focusKind).toBeNull();
  });
});

// Sub-model cards in the Explorer skip the whole-model loop search
// ({ loops: false }); the MCP and the default keep the loops.
describe('explainSubModel loops option', () => {
  test('loops: false gives no loops and does not run the loop search', async () => {
    const { explainSubModel: explain } = await import('../../src/engine/modelExplanation.js');
    const m = {
      stocks: [
        { id: 's1', name: 'Pop', units: 'p', initialEquation: '10', subModelId: 'sm1' },
        { id: 's2', name: 'Food', units: 'f', initialEquation: '5' },
      ],
      flows: [{ id: 'f1', name: 'Growth', units: 'p/yr', equation: '0.1 * Pop * Food', sourceStockId: null, destStockId: 's1', subModelId: 'sm1' }],
      auxiliaries: [], constants: [], tableFunctions: [],
      causalLinks: [
        { id: 'c1', fromId: 's1', toId: 'f1', polarity: '+' },
        { id: 'c2', fromId: 'f1', toId: 's1', polarity: '+' },
      ],
      goals: [],
      subModels: [{ id: 'sm1', name: 'Pop sector' }],
      experimentDefaults: { stopTime: 5, dt: 1, integrationMethod: 'euler' },
    };
    expect(explain(m, 'sm1', { loops: false }).loops).toEqual([]);
    expect(explain(m, 'sm1').loops.length).toBeGreaterThan(0);
  });
});
