import {test,expect} from 'vitest';
import {prepareNewModelJson} from '../../src/ui/shared/prepareNewModelJson.js';
import {applyLoopNameChanges,namedMechanisms,resolveLoopPath} from '../../src/engine/loopPaths.js';
const base=()=>({stocks:[{id:'s',name:'Inventory',initialEquation:'10'}],flows:[{id:'f',name:'Shipping',equation:'Inventory / 2',sourceStockId:'s'}],auxiliaries:[],constants:[],causalLinks:[]});
test('saved equation-only loop names follow the exact path when import generates arrows',()=>{
 const before=applyLoopNameChanges(base(),[{path:['s','f'],name:'Depletion'}]);
 const after=prepareNewModelJson(before);
 expect(namedMechanisms(after)).toEqual([expect.objectContaining({mechanismName:'Depletion',nodeIds:expect.arrayContaining(['s','f'])})]);
 expect(namedMechanisms(after)[0].unavailable).toBeUndefined();
 expect(Object.keys(after.loopNames)).not.toEqual(Object.keys(before.loopNames));
});
test('new JSON naming proposals are consumed after arrow generation',()=>{
 const after=prepareNewModelJson({...base(),loopNameChanges:[{path:['Inventory','Shipping'],name:'Depletion'}]});
 expect(after).not.toHaveProperty('loopNameChanges');
 expect(namedMechanisms(after)[0]).toMatchObject({mechanismName:'Depletion'});
 expect(namedMechanisms(after)[0].unavailable).toBeUndefined();
});

test('verified pre-import stable IDs resolve after arrows are generated',()=>{
 const before=base(),stableId=resolveLoopPath(before,{path:['s','f']}).stableId;
 const after=prepareNewModelJson({...before,loopNameChanges:[{stableId,name:'Depletion'}]});
 expect(namedMechanisms(after)[0]).toMatchObject({mechanismName:'Depletion'});
 expect(namedMechanisms(after)[0].unavailable).toBeUndefined();
});
