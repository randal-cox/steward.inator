import test from 'node:test';import assert from 'node:assert/strict';import {dashboardAlerts} from './dashboard-alerts.mjs';
const now=Date.parse('2030-01-03T00:00:00Z');
const state={updated_at:new Date(now).toISOString(),included_usage:{remaining_percent:10,window_duration_minutes:10080,resets_at:'2030-01-06T00:00:00Z',cycle_status:'confirmed'}};
test('capacity warnings derive from fresh account state, not the selected view',()=>{
 const a=dashboardAlerts({refills:{state}},now);assert.equal(a[0].view,'refills');assert.equal(a[0].tone,'danger');assert.match(a[0].text,/10% left/);assert.equal(dashboardAlerts({refills:{state:{...state,updated_at:'2030-01-01T00:00:00Z'}}},now).length,0);
});
test('owner requests remain visible even with an earlier reply; older or unrelated mail is not automatically urgent',()=>{
 const swarm={items:[{id:'one',state:'waiting-on-human',responded:true,subject:'Choose a task',createdAt:'2030-01-02T00:00:00Z'},{id:'two',state:'unknown',subject:'Old note',createdAt:'2029-01-01T00:00:00Z'}]};const result=dashboardAlerts({swarm},now);assert.equal(result.length,1);assert.equal(result[0].messageId,'one');assert.equal(result[0].waiting,true);
});

test('unattributed history does not become a response backlog',()=>{
 const items=Array.from({length:20},(_,n)=>({id:String(n),state:'unknown',createdAt:new Date(now).toISOString()}));assert.equal(dashboardAlerts({swarm:{items}},now).length,0);
 const requested=items.map(m=>({...m,needsResponse:true}));assert.match(dashboardAlerts({swarm:{items:requested}},now)[0].text,/20 messages need a reply/);
});

test('resolved owner requests no longer raise an alert',()=>{
 const items=[{id:'closed',to:'human',state:'waiting-on-human',resolved:true,createdAt:new Date(now).toISOString(),subject:'Finished'}];assert.equal(dashboardAlerts({swarm:{items}},now).length,0);
});
