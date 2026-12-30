import test from 'node:test';import assert from 'node:assert/strict';
import {allowanceForecast,codexForecast} from './allowance-forecast.mjs';
const base={cycleBeganAt:'2030-01-01T00:00:00Z',resetsAt:'2030-01-08T00:00:00Z',now:'2030-01-03T12:05:00Z'};
const readings=[{at:'2030-01-02T12:00:00Z',usedPercent:20},{at:'2030-01-03T08:00:00Z',usedPercent:30},{at:'2030-01-03T12:00:00Z',usedPercent:40}];
test('main measured interval and recent burst have distinct exhaustion times',()=>{
 const r=allowanceForecast({...base,readings});assert.equal(r.intervalHours,24);assert.equal(r.burnPoints,20);assert.equal(r.runsOutAt,'2030-01-06T12:00:00.000Z');assert.equal(r.recent.runsOutAt,'2030-01-04T12:00:00.000Z');
});
test('flat use lasts, unknown stays unknown, and stale estimates withdraw',()=>{
 const flat=readings.map(r=>({...r,usedPercent:30}));assert.equal(allowanceForecast({...base,readings:flat}).status,'lasts');
 for(const opts of [{readings:[]},{readings:readings.slice(-1)},{readings,now:'2030-01-04T13:00:00Z'},{readings,now:base.resetsAt},{readings:[readings[0],{...readings[2],usedPercent:10}]}])assert.equal(allowanceForecast({...base,...opts}).status,'unavailable');
 assert.equal(allowanceForecast({...base,readings:[{...readings[2],usedPercent:100}]}).status,'used-up');
});
test('zero baseline is used only when caller explicitly accepts it',()=>{
 const opts={...base,readings:[{at:'2030-01-01T20:00:00Z',usedPercent:40}],now:'2030-01-01T20:05:00Z'};
 assert.equal(allowanceForecast(opts).status,'unavailable');assert.equal(allowanceForecast({...opts,baselineKnown:true}).percentPerHour,2);
});
test('Codex excludes other tiers, reset anchors and unconfirmed cycles',()=>{
 const state={plan:{type:'pro'},included_usage:{cycle_status:'confirmed',cycle_began_at:base.cycleBeganAt,resets_at:base.resetsAt,window_duration_minutes:10080}};
 const records=readings.map(r=>({observed_at:r.at,included_used_percent:r.usedPercent,plan_type:'pro',resets_at:base.resetsAt,window_duration_minutes:10080}));
 const r=codexForecast(state,[{...records[0],plan_type:'other',included_used_percent:100},...records],base.now);assert.equal(r.burnPoints,20);
 assert.equal(codexForecast({...state,included_usage:{...state.included_usage,cycle_status:'apparent'}},records,base.now).status,'unavailable');
});
test('fresh readings without enough elapsed history do not request another balance check',()=>{
 const reading={at:'2030-01-01T01:00:00Z',usedPercent:10};
 assert.equal(allowanceForecast({...base,readings:[reading],now:'2030-01-01T01:05:00Z',baselineKnown:true}).reason,'short-interval');
 assert.equal(allowanceForecast({...base,readings:[reading],now:'2030-01-01T04:00:00Z'}).reason,'insufficient-history');
 assert.equal(allowanceForecast({...base,readings:[reading],now:'2030-01-03T00:00:00Z'}).reason,undefined);
});
