import { describe, expect, test } from 'vitest';
import { buildIncrementalEditPrompt, parseIncrementalEditResponse, applyIncrementalProposal, shouldTryIncrementalEdit } from '../../src/ui/ai-designer/incrementalEdits.js';

const model = () => ({
  name: 'Test model',
  stocks: [{ id: 's1', name: 'customers', initialEquation: '100', units: 'people', subModelId: 'sm1', description: 'Customer base', port: 'out' }],
  flows: [{ id: 'f1', name: 'new_customers', equation: 'customers * rate', sourceStockId: null, destStockId: 's1', units: 'people/year', subModelId: 'sm1' }],
  auxiliaries: [], constants: [{ id: 'c1', name: 'rate', value: 0.1, units: '1/year', min: 0, max: 1 }],
  tableFunctions: [], subscriptRanges: [],
  subModels: [{ id: 'sm1', name: 'Customers', description: 'Customer dynamics', interface: 'declared' }],
  causalLinks: [], outputGroups: [{ id: 'og1', name: 'Metrics', variableIds: ['s1'] }],
  evidence: [{ id: 'ev1', description: 'Source data' }],
  assumptions: [{ id: 'as1', text: 'Starting value assumed' }],
  backingLinks: [{ id: 'bl1', recordId: 'ev1', targetId: 's1', targetType: 'stock' }],
  referenceModes: [], loopNames: { feedback: 'Growth' },
  tests: [{ id: 't1', variableId: 's1' }],
  graph: { nodes: { s1: { x: 40, y: 50 }, f1: { x: 120, y: 50 } }, edges: [] },
  experimentDefaults: { startTime: 0, stopTime: 10, dt: 1, outputVariables: ['s1'] },
});

describe('Describe incremental editing', () => {
  test('the plan contains variable context but excludes evidence, tests and layout', () => {
    const prompt = buildIncrementalEditPrompt('Change rate to 0.2', model());
    expect(prompt).toContain('new_customers');
    expect(prompt).toContain('rate');
    expect(prompt).not.toContain('Source data');
    expect(prompt).not.toContain('Starting value assumed');
    expect(prompt).not.toContain('"nodes"');
    expect(prompt).toContain('full_model');
    expect(prompt).toContain('use add_flow when adding a rate that fills or drains an existing stock');
    expect(prompt).toContain('add_stock only for a new quantity that accumulates over time');
    expect(prompt).toContain('Never add an auxiliary for a rate that changes a stock');
  });

  test('supports only a bounded, safe operation list', () => {
    expect(parseIncrementalEditResponse('{"mode":"full_model"}')).toBeNull();
    expect(parseIncrementalEditResponse('{"mode":"operations","operations":[{"op":"update","name":"rate","value":0.2}]}'))
      .toEqual([{ op: 'update', name: 'rate', value: 0.2 }]);
    expect(parseIncrementalEditResponse('{"mode":"operations","operations":[{"op":"set_output_sections","sections":[]}]}')).toBeNull();
    expect(parseIncrementalEditResponse('{"mode":"operations","operations":[{"op":"delete","name":"customers","force":true}]}')).toBeNull();
    expect(parseIncrementalEditResponse('{"mode":"operations","operations":[]}')).toBeNull();
    expect(parseIncrementalEditResponse('{"mode":"operations","operations":[{"op":"update","name":"rate","value":0.2,"unknownMetadata":true}]}')).toBeNull();
    expect(parseIncrementalEditResponse(JSON.stringify({mode:'operations', operations:Array.from({length:13},()=>({op:'add_link',from:'customers',to:'rate'}))}))).toBeNull();
  });

  test('large models and overlong requests skip the planner', () => {
    expect(shouldTryIncrementalEdit('Change rate', model())).toBe(true);
    expect(shouldTryIncrementalEdit('x'.repeat(1201), model())).toBe(false);
    const huge = model();
    huge.auxiliaries = Array.from({ length: 101 }, (_, i) => ({ id: 'a' + i, name: 'a' + i, equation: '1' }));
    expect(shouldTryIncrementalEdit('Change rate', huge)).toBe(false);
  });

  test('a single change does not rewrite unrelated model content', () => {
    const source = model();
    const { model: next, log } = applyIncrementalProposal(source, [{ op: 'update', name: 'rate', value: 0.2 }]);
    expect(next.constants[0].value).toBe(0.2);
    expect(next.stocks).toEqual(source.stocks);
    expect(next.flows).toEqual(source.flows);
    for (const field of ['subModels','graph','evidence','assumptions','backingLinks','outputGroups','referenceModes','loopNames','tests','experimentDefaults']) {
      expect(next[field]).toEqual(source[field]);
    }
    expect(source.constants[0].value).toBe(0.1);
    expect(log).toHaveLength(1);
  });

  test('a rename updates equations without losing ids and metadata', () => {
    const source = model();
    const { model: next } = applyIncrementalProposal(source, [{ op: 'rename', name: 'rate', to: 'customer_growth_rate' }]);
    expect(next.constants[0].id).toBe('c1');
    expect(next.constants[0].name).toBe('customer_growth_rate');
    expect(next.flows[0].equation).toContain('customer_growth_rate');
    expect(next.stocks[0].subModelId).toBe('sm1');
    expect(next.outputGroups).toEqual(source.outputGroups);
  });

  test('a failing operation cannot partially apply changes', () => {
    const source = model();
    expect(() => applyIncrementalProposal(source, [
      { op: 'update', name: 'rate', value: 0.2 },
      { op: 'update', name: 'missing', value: 1 },
    ])).toThrow();
    expect(source.constants[0].value).toBe(0.1);
  });

  test('explicitly disallows forced deletion or sub-model reassignments', () => {
    expect(() => applyIncrementalProposal(model(), [{ op: 'delete', name: 'rate', force: true }])).toThrow();
    expect(() => applyIncrementalProposal(model(), [{ op: 'update', name: 'rate', subModel: 'Other' }])).toThrow();
  });
});


test('targeted naming uses the verified MCP operation without replacing author metadata',()=>{
 const source=model();
 const operations=parseIncrementalEditResponse(JSON.stringify({mode:'operations',operations:[{op:'name_loop',path:['customers','new_customers'],name:'Customer growth'}]}));
 const {model:after}=applyIncrementalProposal(source,operations);
 expect(Object.values(after.loopNames)).toContain('Customer growth');
 expect(after.loopNames.feedback).toBe('Growth');
 expect(after.graph).toEqual(source.graph);
 expect(buildIncrementalEditPrompt('Name customer growth',source)).toContain('Current loop names:');
});
