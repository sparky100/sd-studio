import { test, expect } from 'vitest';
import { referenceModels } from '../../src/data/referenceModels.js';
import { detectLoops } from '../../src/engine/loops.js';
import { buildModel } from '../../src/engine/index.js';
import { parseEquation } from '../../src/engine/equations.js';
import { modelPolarityContext, inferPolarity } from '../../src/engine/polarityInference.js';
import { backfillCausalLinks } from '../../src/ui/shared/equationCausalLinks.js';
const template = referenceModels.find(m => m.id === 'ref-population-collapse');
test('population-collapse signs use physical stock constraints and bounded lookup outputs', () => {
 const links=backfillCausalLinks(template), sign=(from,to)=>links.find(l=>l.fromId===from && l.toId===to)?.polarity;
 expect(sign('population','resource_consumption')).toBe('+');
 expect(sign('fractional_net_growth_rate','net_growth')).toBe('+');
 expect(sign('resource_base','carrying_capacity')).toBe('+');
 expect(sign('carrying_capacity','ratio_population_carrying')).toBe('-');
 expect(sign('population','net_growth')).toBe('unknown');
 expect(sign('baseline_fractional_growth_rate','fractional_net_growth_rate')).toBe('unknown');
 expect(template.flows.find(f=>f.id==='net_growth').biflow).toBe(true);
});
test('physical stock constraints leave the template default trajectory unchanged', () => {
 const prior={...template,stocks:template.stocks.map(s=>({...s,nonNegative:false}))};
 const before=buildModel(prior).run(),after=buildModel(template).run();
 expect(after.timeSeries).toEqual(before.timeSeries);
 expect(after.timeAxis).toEqual(before.timeAxis);
});
test('table output bounds include every override and reject extrapolation or malformed curves', () => {
 const table={id:'t',name:'Multiplier',xyData:[{x:0,y:0},{x:1,y:1}]};
 const m=t=>({constants:[],tableFunctions:[t]});
 expect(modelPolarityContext(m(table)).__bounds.Multiplier).toEqual([0,1]);
 expect(modelPolarityContext(m({...table,exceptTables:{West:[{x:0,y:-2},{x:1,y:3}]}})).__bounds.Multiplier).toEqual([-2,3]);
 expect(modelPolarityContext(m({...table,extrapolation:'linear'})).__bounds.Multiplier).toBeUndefined();
 expect(modelPolarityContext(m({...table,xyData:[{x:0,y:NaN}]})).__bounds.Multiplier).toBeUndefined();
 const context=modelPolarityContext(m({...table,extrapolation:'linear'}));
 const ast=parseEquation('x * Multiplier',new Set(['x','Multiplier'])).ast;
 expect(inferPolarity(ast,'x',context)).toBe('unknown');
 expect(modelPolarityContext(m({...table,interpolation:'discrete',extrapolation:'linear'})).__bounds.Multiplier).toEqual([0,1]);
});

test('resource depletion is balancing rather than a provisional reinforcing classification',()=>{
 const found=detectLoops({...template,causalLinks:backfillCausalLinks(template)});
 expect(found.balancing.find(l=>l.nodeIds.includes('resource_consumption'))).toMatchObject({polarityUncertain:false});
 expect(found.balancing.find(l=>!l.nodeIds.includes('resource_consumption'))).toMatchObject({polarityUncertain:false});
 expect(found.reinforcing).toEqual([expect.objectContaining({nodeIds:expect.arrayContaining(['population','net_growth']),polarityUncertain:true})]);
});
