import { describe, test, expect } from 'vitest';
import { declareSubModelInterface } from '../../src/engine/subModelInterface.js';
import { buildModelDocumentation, modelDocumentationMarkdown, modelDocumentationHtml } from '../../src/reports/modelDocumentation.js';
import { restorePreservedFields } from '../../src/ui/ai-designer/preservedFields.js';
import { buildPromptPackText } from '../../src/llm/prompts.js';
import { applyEdits, EditError, EDIT_OPERATIONS } from '../../mcp/src/edit.js';
import { explain, formatGuide } from '../../mcp/src/tools.js';
import { buildModel } from '../../src/engine/index.js';

// ADR-042 step 1c: the places outside the canvas that describe a model —
// the documentation, the AI Designer prompt, the MCP's edits, explain and
// format guide — know about declared interfaces and ports.

function model() {
  return {
    name: 'Ports',
    stocks: [
      { id: 's_orders', name: 'Orders', units: 'widgets', initialEquation: '10', subModelId: 'sm_demand' },
      { id: 's_cash', name: 'Cash', units: 'GBP', initialEquation: '1000' },
    ],
    flows: [
      { id: 'f_order', name: 'ordering', units: 'widgets/year', equation: '50 / "Unit price"', sourceStockId: null, destStockId: 's_orders', subModelId: 'sm_demand' },
      { id: 'f_spend', name: 'spending', units: 'GBP/year', equation: '0.01 * Cash', sourceStockId: 's_cash', destStockId: null, subModelId: 'sm_demand' },
    ],
    auxiliaries: [{ id: 'a_backlog', name: 'Backlog ratio', units: 'dmnl', equation: 'Orders / 100' }],
    constants: [{ id: 'c_price', name: 'Unit price', units: 'GBP/widgets', value: 5 }],
    tableFunctions: [],
    causalLinks: [],
    goals: [],
    subModels: [{ id: 'sm_demand', name: 'Demand', color: '#336699' }],
    experimentDefaults: { stopTime: 5, dt: 0.5, integrationMethod: 'euler', seed: 1 },
  };
}
const declared = () => declareSubModelInterface(model(), 'sm_demand').model;

describe('model documentation', () => {
  test('a declared sub-model lists its ports, not the derived boundary', () => {
    const doc = buildModelDocumentation(declared());
    const sm = doc.subModels[0];
    expect(sm.interface).toBe('declared');
    expect(sm.ports.filter(p => p.port === 'in').map(p => p.name).sort()).toEqual(['Demand Cash', 'Demand Unit price']);
    const md = modelDocumentationMarkdown(doc);
    expect(md).toContain('**Interface:** declared.');
    expect(md).toContain('**Inputs** (2):');
    expect(md).toContain('- Demand Unit price (GBP/widgets)');
    expect(md).toContain('**Outputs** (1):');
    expect(md).toContain('**Flow ports** (1):');
    expect(md).not.toContain('Takes in from outside');
    expect(md).not.toContain('Boundary warnings');
    const html = modelDocumentationHtml(doc);
    expect(html).toContain('<strong>Interface:</strong> declared.');
    expect(html).not.toContain('Takes in from outside');
  });

  test('an open sub-model keeps the derived boundary, and a skipped port is a warning', () => {
    const md = modelDocumentationMarkdown(buildModelDocumentation(model()));
    expect(md).toContain('Takes in from outside');
    expect(md).not.toContain('**Interface:**');

    const m = declared();
    m.flows = m.flows.map(f => (f.id === 'f_order' ? { ...f, equation: '50 / "Unit price"' } : f));
    const warned = modelDocumentationMarkdown(buildModelDocumentation(m));
    expect(warned).toContain('**Boundary warnings** (1):');
    expect(warned).toContain("reads 'Unit price' from outside without an input port");
  });
});

describe('AI Designer', () => {
  test('the shared prompt describes interface and port and says to keep them', () => {
    const text = buildPromptPackText();
    expect(text).toContain('subModels: [{id, name, description, color, headlineVariableId, interface}]');
    expect(text).toContain('"interface": "declared"');
    expect(text).toContain('on an edit keep them exactly as shown');
  });

  test('a port flag the LLM dropped comes back, unless the variable moved sub-model', () => {
    const source = declared();
    const strip = v => { const { port, ...rest } = v; return rest; }; // eslint-disable-line no-unused-vars
    const candidate = {
      ...source,
      stocks: source.stocks.map(strip),
      flows: source.flows.map(f => (f.id === 'f_spend' ? { ...strip(f), subModelId: null } : strip(f))),
      auxiliaries: source.auxiliaries.map(strip),
    };
    const restored = restorePreservedFields(candidate, source);
    expect(restored.stocks.find(s => s.id === 's_orders').port).toBe('out');
    expect(restored.auxiliaries.filter(a => a.port === 'in')).toHaveLength(2);
    expect(restored.flows.find(f => f.id === 'f_spend').port).toBeUndefined();
  });
});

describe('MCP', () => {
  test('declare_interface and remove_interface edit the model and keep the run', () => {
    expect(EDIT_OPERATIONS).toEqual(expect.arrayContaining(['declare_interface', 'remove_interface']));
    const before = model();
    const { model: m, log } = applyEdits(before, [{ op: 'declare_interface', subModel: 'demand' }]);
    expect(m.subModels[0].interface).toBe('declared');
    expect(log[0]).toContain('Demand: interface declared — 2 input port(s) (2 added: ');
    const run = x => buildModel(x, x.experimentDefaults).run().timeSeries;
    const after = run(m);
    for (const [id, series] of Object.entries(run(before))) expect(after[id]).toEqual(series);

    const { model: again } = applyEdits(m, [{ op: 'declare_interface', subModel: 'Demand' }]);
    expect(again.auxiliaries).toHaveLength(m.auxiliaries.length);

    const { model: removed } = applyEdits(m, [{ op: 'remove_interface', subModel: 'Demand' }]);
    expect(removed.subModels[0].interface).toBeUndefined();
    expect(() => applyEdits(removed, [{ op: 'remove_interface', subModel: 'Demand' }])).toThrow(/has no declared interface/);
    expect(() => applyEdits(before, [{ op: 'declare_interface', subModel: 'Nope' }])).toThrow(EditError);
  });

  test('loop_explain lists the ports of a declared sub-model', async () => {
    const text = await explain({ model: declared(), element: 'Demand' });
    expect(text).toContain('Interface: declared - 4 port(s).');
    expect(text).toContain('Input ports: Demand Unit price (GBP/widgets), Demand Cash (GBP)');
    expect(text).toContain('Output ports: Orders (widgets)');
    expect(text).toContain('Flow ports: spending (GBP/year)');
    const open = await explain({ model: model(), element: 'Demand' });
    expect(open).toContain('Interface: open');
  });

  test('the format guide points to declare_interface', () => {
    expect(formatGuide('none')).toContain("use loop_edit_model's declare_interface op");
  });
});
