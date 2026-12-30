import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

// Exercise the dashboard's actual refresh handler without a rendering engine.
const source=readFileSync(new URL('../reports/refill-pattern.fragment.html',import.meta.url),'utf8');
const start=source.indexOf('  window.addEventListener("steward:thread-health-result", event => {\n    if (!event.detail.refills) return;');
const end=source.indexOf('\n  applyDeltaTheme();',start);
function chart(){
 const state={intervals:[],allowanceSlots:[],grantDates:[],root:{selectedRange:null},parse:s=>new Date(s),updatingWindow:false,intervalMax:0};
 for(const key of ['deltaGraph','efficiencyGraph','bankedGraph'])state[key]={updateOptions:options=>state[key].options=options};
 state.allowanceRows=()=>state.allowanceSlots.map(s=>[new Date(s.at),s.used,s.kind]);
 state.window={addEventListener:(_name,handler)=>{state.refresh=handler;}};
 vm.runInNewContext(source.slice(start,end),state);
 return state;
}
const at='2030-01-01T00:00:00Z',next='2030-01-03T00:00:00Z';
const first={occurred_at:at,status:'confirmed',event_type:'scheduled-refill'};
const second={occurred_at:next,status:'confirmed',event_type:'early-refill',interrupted_used_percent:100,interrupted_used_percent_is_lower_bound:false};
function refresh(c,cycle,events){c.refresh({detail:{refreshedAt:cycle,refills:{state:{included_usage:{cycle_began_at:cycle,used_percent:12}},events}}});}
test('first refresh starts an empty chart and exact completed allowance keeps its refill kind',()=>{
 const c=chart();refresh(c,next,[first,second]);
 assert.equal(c.allowanceSlots[0].used,100);assert.equal(c.allowanceSlots[0].kind,'weekly');
 assert.equal(c.allowanceSlots[1].issuedKind,'early');assert.equal(c.allowanceSlots[1].used,12);
 refresh(c,next,[first,second]);assert.equal(c.allowanceSlots.length,2);assert.equal(c.intervals.length,1);
});
test('completed lower bounds stay hollow; exact later evidence restores the correct marker',()=>{
 const c=chart();refresh(c,next,[first,{...second,interrupted_used_percent:80,interrupted_used_percent_is_lower_bound:true}]);
 assert.equal(c.allowanceSlots[0].kind,'reconstructed');refresh(c,next,[first,second]);
 assert.equal(c.allowanceSlots[0].kind,'weekly');assert.equal(c.allowanceSlots[0].used,100);
});
test('a current cycle without earlier recorded intervals still produces a valid empty cadence',()=>{
 const c=chart();refresh(c,at,[first]);assert.equal(c.deltaGraph.options.file[0].length,6);assert.equal(c.allowanceSlots[0].used,12);
});
