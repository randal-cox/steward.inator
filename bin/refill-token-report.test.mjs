import {test} from 'node:test';
import assert from 'node:assert/strict';
import {estimateTokens,priceReport} from './token-cost.mjs';
import {refillPeriods} from './refill-token-report.mjs';
test('cost separates fresh and cached input and does not add reasoning twice',()=>{
 const estimate=estimateTokens({'gpt-6.3-astra':{input_tokens:1000000,cached_input_tokens:900000,output_tokens:10000,reasoning_output_tokens:5000}});
 assert.equal(estimate.credits,39);assert.equal(estimate.unpricedTokens,0);
 assert.equal(estimateTokens({unknown:{input_tokens:10,output_tokens:5}}).unpricedTokens,15);
});
test('cost ranking can differ from raw tokens and shares cover only priced local tokens',()=>{
 const report=priceReport({rows:[{name:'cached',nonAutomaticReviewTotal:1e6,byModel:{'gpt-6.3-astra':{input_tokens:1e6,cached_input_tokens:1e6,output_tokens:0}}},{name:'fresh',nonAutomaticReviewTotal:1e5,byModel:{'gpt-6.3-astra':{input_tokens:1e5,cached_input_tokens:0,output_tokens:0}}}]});
 assert.equal(report.rows[0].name,'fresh');assert.equal(report.rows[0].estimatedShare,2/3);
});
test('periods use only confirmed anchors, deduplicate, and terminate at next actual reset',()=>{
 const events=[{id:'a',event_type:'early-refill',status:'confirmed',occurred_at:'2026-12-01T00:00:00Z'},{id:'b',event_type:'early-refill',status:'apparent',occurred_at:'2026-12-02T00:00:00Z'},{id:'c',event_type:'user-requested-reset',status:'confirmed',occurred_at:'2026-12-03T00:00:00Z'},{id:'d',event_type:'early-refill-confirmation',status:'confirmed',occurred_at:'2026-12-01T00:00:00Z'}];
 const periods=refillPeriods(events,{included_usage:{cycle_began_at:'2026-12-03T00:00:00Z'}},'2026-12-04T00:00:00.000Z');
 assert.equal(periods.length,2);assert.equal(periods[0].current,true);assert.equal(periods[1].until,periods[0].since);
});

test('efficiency belongs to the period ending at a reset, and preserves lower bounds',()=>{
 const events=[{id:'a',event_type:'early-refill',status:'confirmed',occurred_at:'2026-12-01T00:00:00Z'},{id:'b',event_type:'user-requested-reset',status:'confirmed',occurred_at:'2026-12-03T00:00:00Z',interrupted_used_percent:100,interrupted_used_percent_is_lower_bound:false},{id:'c',event_type:'early-refill',status:'confirmed',occurred_at:'2026-12-04T00:00:00Z',interrupted_used_percent:11,interrupted_used_percent_is_lower_bound:true}];
 const periods=refillPeriods(events,{updated_at:'2026-12-05T00:00:00Z',included_usage:{cycle_began_at:'2026-12-04T00:00:00Z',used_percent:82}},'2026-12-06T00:00:00.000Z');
 assert.equal(periods[2].efficiency.percent,100);assert.equal(periods[2].efficiency.lowerBound,false);
 assert.equal(periods[1].efficiency.percent,11);assert.equal(periods[1].efficiency.lowerBound,true);
 assert.equal(periods[0].efficiency.percent,82);assert.equal(periods[0].efficiency.current,true);
});

test('precomputation scans all missing periods once; cached selections never scan',async()=>{
 const {mkdtemp,mkdir,writeFile,rm}=await import('node:fs/promises');
 const {tmpdir}=await import('node:os');const {join}=await import('node:path');
 const {precomputeRefillReports,createRefillTokenReader}=await import('./refill-token-report.mjs');
 const base=await mkdtemp(join(tmpdir(),'steward-refill-cache-'));
 try{
  await mkdir(join(base,'data'));await mkdir(join(base,'state'));
  const events=[{id:'a',event_type:'early-refill',status:'confirmed',occurred_at:'2026-12-01T00:00:00Z'},{id:'b',event_type:'early-refill',status:'confirmed',occurred_at:'2026-12-03T00:00:00Z',interrupted_used_percent:15}];
  await writeFile(join(base,'data/allowance-events.jsonl'),events.map(JSON.stringify).join('\n'));
  await writeFile(join(base,'state/current.json'),JSON.stringify({included_usage:{cycle_began_at:'2026-12-03T00:00:00Z',used_percent:12}}));
  const now='2026-12-04T00:00:00.000Z';let calls=0;
  const read=async({periods})=>{calls++;assert.equal(periods.length,2);return periods.map(p=>({since:p.since,until:p.until,rows:[],coverage:{}}));};
  assert.equal((await precomputeRefillReports(base,{read,now})).computed,2);
  assert.equal((await precomputeRefillReports(base,{read,now})).computed,0);assert.equal(calls,1);
  const reader=createRefillTokenReader(base,{now:()=>now,read:()=>{throw new Error('Unexpected rescan');}});
  const current=await reader();const previous=await reader(current.periods[1].since);
  assert.equal(current.period.current,true);assert.equal(previous.period.efficiency.percent,15);
  assert.equal(current.timeline.length,2);assert.deepEqual(current.timeline[0].costs,{});assert.equal(current.timeline[1].through,current.periods[1].until);
 }finally{await rm(base,{recursive:true,force:true});}
});

test('pending refill balance is not attributed to the prior accepted period',()=>{
 const state={included_usage:{cycle_began_at:'2026-12-01T00:00:00Z',cycle_status:'apparent-refill',used_percent:1},updated_at:'2026-12-02T12:00:00Z',derived_from:['pending']};
 const periods=refillPeriods([],state,'2026-12-02T12:00:00Z');
 assert.equal(periods[0].efficiency.percent,null);
});
