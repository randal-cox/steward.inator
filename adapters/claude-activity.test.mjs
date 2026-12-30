import test from 'node:test';import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm} from 'node:fs/promises';import {join} from 'node:path';import {tmpdir} from 'node:os';
import {createActivityExchange} from '../bin/provider-activity.mjs';import {exchangeClaudeActivity,hoursSummary} from './claude-activity.mjs';
const days=extra=>({...Object.fromEntries(['01','02','03','04','05','06','07','08'].map(d=>['2026-03-'+d,[]])),...extra}),now=()=>new Date('2026-03-08T12:00:00Z');
const engagement=data=>({today:'2026-03-08',observedAt:'2026-03-08T11:00:00Z',data:days(data),unavailableHistories:0});
const view=data=>({timeZone:'UTC',coverage:{},engagement:engagement(data)});
test('publishes from the first active day and counts a shared interval once',async t=>{
 const directory=await mkdtemp(join(tmpdir(),'steward-activity-'));t.after(()=>rm(directory,{recursive:true,force:true}));
 const claude=createActivityExchange({directory,provider:'claude',now}),codex=createActivityExchange({directory,provider:'codex',now});
 const v=view({'2026-03-01':[3,45],'2026-03-08':[601,620]});assert.equal(await exchangeClaudeActivity(claude,v),null);assert.deepEqual(hoursSummary(v),{scope:'claude',today:.5,week:.5});
 await codex(engagement({'2026-03-01':[5],'2026-03-07':[0],'2026-03-08':[600]}),'UTC');v.activityHours=await exchangeClaudeActivity(claude,v);
 assert.deepEqual(hoursSummary(v),{scope:'combined',today:.5,week:.75});assert.equal(hoursSummary({...v,activityHours:{...v.activityHours,stale:true}}).scope,'claude');
 const {'2026-03-08':_,...past}=v.activityHours.daily;assert.deepEqual(hoursSummary({...v,activityHours:{...v.activityHours,daily:past}}),{scope:'combined',today:null,week:.75});
 await exchangeClaudeActivity(claude,view({'2026-03-05':[1]}));const saved=JSON.parse(await readFile(join(directory,'claude.json'),'utf8'));
 assert.deepEqual(Object.keys(saved.occupiedBins),['2026-03-05','2026-03-06','2026-03-07','2026-03-08']);assert.equal(saved.coverage.incomplete,true);
});
