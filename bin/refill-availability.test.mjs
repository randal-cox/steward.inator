import {test} from 'node:test';import assert from 'node:assert/strict';
import {refillAvailability} from './refill-availability.mjs';
const now=Date.parse('2026-12-22T20:00:00Z');
const usage=(remaining,days)=>({remaining_percent:remaining,window_duration_minutes:10080,resets_at:new Date(now+days*86400000).toISOString(),cycle_status:'confirmed-early-refill'});
test('18% over four days leaves 31.5% of normal daily availability',()=>{
 const a=refillAvailability(usage(18,4),new Date(now).toISOString(),now);
 assert.equal(a.availablePerDay,4.5);assert.equal(a.nominalPerDay,100/7);assert.equal(a.percent,31.5);assert.equal(a.status,'critical');
});
test('near reset a remaining balance is surplus, not an exhaustion warning',()=>{
 const a=refillAvailability(usage(18,5/1440),new Date(now).toISOString(),now);
 assert.ok(Math.abs(a.percent-36288)<1e-8);assert.equal(a.status,'excess');
});
test('normal capacity is green; limits and surplus have distinct bands',()=>{
 for(const [remaining,expected] of [[20,'limited'],[25,'balanced'],[40,'surplus'],[60,'excess']])assert.equal(refillAvailability(usage(remaining,2),new Date(now).toISOString(),now).status,expected);
 assert.equal(refillAvailability(usage(50,3.5),new Date(now).toISOString(),now).percent,100);
 assert.equal(refillAvailability(usage(0,1),new Date(now).toISOString(),now).percent,0);
});
test('expired reset, stale or uncertain readings do not yield a usable availability',()=>{
 const at=new Date(now).toISOString();assert.equal(refillAvailability(usage(18,0),at,now).status,'reset-due');
 assert.equal(refillAvailability(usage(18,4),new Date(now-86400001).toISOString(),now).status,'unavailable');
 assert.equal(refillAvailability({...usage(18,4),cycle_status:'apparent'},at,now).status,'unavailable');
 assert.equal(refillAvailability({...usage(18,4),window_duration_minutes:0},at,now).status,'unavailable');
});
test('clock updates use the same saved balance and cannot cross the reset',()=>{
 const u=usage(50,3.5),at=new Date(now).toISOString();
 assert.ok(refillAvailability(u,at,now+60000).percent>100);
 assert.equal(refillAvailability(usage(18,5/1440),at,now+5*60000).status,'reset-due');
});
test('an implausible reset horizon cannot create a reassuring availability',()=>{
 const at=new Date(now).toISOString();
 assert.equal(refillAvailability(usage(90,10),at,now).status,'unavailable');
 assert.equal(refillAvailability(usage(90,-1),at,now).status,'unavailable');
});
