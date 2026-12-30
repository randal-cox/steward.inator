import test from 'node:test';import assert from 'node:assert/strict';import {claudeForecast,useUpGoal} from './claude-forecast.mjs';import {weeklyState} from './claude-allowance.mjs';
const reset='2026-03-08T00:00:00Z',obs=(at,used,resets=reset)=>({id:at,observed_at:at,plan_type:'team',windows:[{window_id:'weekly_all_models',label:'Weekly',duration_minutes:10080,used_percent:used,resets_at:resets}]});
const goal=(at,recorded='2026-03-01T01:00:00Z')=>({event_type:'use-up-goal',goal_at:at,recorded_at:recorded});
test('projects the pace since the week began and checks it against a goal',()=>{
 const seen=[obs('2026-03-01T20:00:00Z',40)],now='2026-03-01T20:10:00Z',r=claudeForecast(seen,[],now),g=useUpGoal(seen,[goal('2026-03-03T06:00:00Z')],now);
 assert.equal(r.percentPerHour,2);assert.equal(r.runsOutAt,'2026-03-03T02:00:00.000Z');assert.equal(r.recent,null);
 assert.equal(g.status,'on-pace');assert.ok(Math.abs(g.neededPercentPerHour-60/34)<1e-9);assert.equal(useUpGoal(seen,[],now),null);
});
test('keeps a busy few hours as a second opinion',()=>{
 const seen=[obs('2026-03-01T18:00:00Z',18),obs('2026-03-01T20:00:00Z',28)],now='2026-03-01T20:10:00Z',r=claudeForecast(seen,[],now);
 assert.equal(r.percentPerHour,1.4);assert.equal(r.recent.percentPerHour,5);assert.equal(r.recent.runsOutAt,'2026-03-02T10:24:00.000Z');
 assert.equal(useUpGoal(seen,[goal('2026-03-02T12:00:00Z')],now).status,'close');assert.equal(useUpGoal(seen,[goal('2026-03-02T01:00:00Z')],now).status,'behind');
});
test('says when the allowance lasts, is gone, or cannot be judged',()=>{
 assert.equal(claudeForecast([obs('2026-03-04T00:00:00Z',10)],[],'2026-03-04T00:10:00Z').status,'lasts');
 assert.equal(claudeForecast([obs('2026-03-04T00:00:00Z',100)],[],'2026-03-04T00:10:00Z').status,'used-up');
 for(const [seen,at] of [[[],'2026-03-01T01:00:00Z'],[[obs('2026-03-01T01:00:00Z',5)],'2026-03-01T01:05:00Z'],[[obs('2026-03-01T10:00:00Z',5)],'2026-03-01T17:00:00Z'],[[obs('2026-03-07T23:00:00Z',5)],'2026-03-08T01:00:00Z']])assert.equal(claudeForecast(seen,[],at).status,'unavailable');
});
test('a one-percent wobble does not withdraw the estimate',()=>{
 assert.equal(claudeForecast([obs('2026-03-01T18:00:00Z',19),obs('2026-03-01T19:00:00Z',18),obs('2026-03-01T20:00:00Z',20)],[],'2026-03-01T20:10:00Z').percentPerHour,1);
});
test('a reset starts a new pace and retires the old goal',()=>{
 const seen=[obs('2026-03-02T00:00:00Z',90),obs('2026-03-02T01:00:00Z',2),obs('2026-03-02T05:00:00Z',10)],now='2026-03-02T05:10:00Z';
 assert.equal(claudeForecast(seen,[],now).percentPerHour,2);assert.equal(useUpGoal(seen,[goal('2026-03-03T00:00:00Z')],now),null);
});
test('a plan change starts a new baseline without inventing a refill',()=>{
 const on=(plan,at,used,resets)=>({...obs(at,used,resets),plan_type:plan}),old=[on('pro','2026-03-01T06:00:00Z',10),on('pro','2026-03-01T12:00:00Z',20)],now='2026-03-01T20:10:00Z';
 // Same reset time and rising use: nothing but the plan shows the change.
 const one=[...old,on('team','2026-03-01T16:00:00Z',21)];assert.equal(claudeForecast(one,[],'2026-03-01T16:10:00Z').status,'unavailable');
 const f=claudeForecast([...one,on('team','2026-03-01T20:00:00Z',25)],[],now);assert.deepEqual([f.from,f.burnPoints,f.percentPerHour],['2026-03-01T16:00:00.000Z',4,1]);
 assert.deepEqual(weeklyState(one,[],new Date(now)).events,[]);
 // Use can also fall because the new allowance is larger. That is not a refill either.
 const drop=weeklyState([...old,on('team','2026-03-01T16:00:00Z',5)],[],new Date(now));assert.deepEqual(drop.events,[]);assert.equal(drop.state.included_usage.cycle_status,'confirmed-provider-window');
 // One reading from each plan confirms nothing.
 assert.equal(weeklyState([old[0],on('team','2026-03-01T16:00:00Z',21)],[],new Date(now)).state.included_usage.cycle_status,'apparent-provider-window');
 // A moved reset time is reported as a plan change, not an early refill.
 assert.deepEqual(weeklyState([...old,on('team','2026-03-01T16:00:00Z',1,'2026-03-08T16:00:00Z')],[],new Date(now)).events.map(e=>e.event_type),['scheduled-refill','plan-change']);
});
