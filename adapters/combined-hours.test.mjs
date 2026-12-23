import test from 'node:test';import assert from 'node:assert/strict';import {createServer} from 'node:http';
import {combineHours,readCodexDashboard} from './combined-hours.mjs';
const days=(extra={})=>({...Object.fromEntries(['01','02','03','04','05','06','07','08'].map(d=>['2026-03-'+d,[]])),...extra});
const view=(data,extra={})=>({timeZone:'UTC',engagement:{today:'2026-03-08',data:days(data),unavailableHistories:0,...extra}});

test('counts a shared interval once and leaves today out of the full days',()=>{
 const r=combineHours(view({'2026-03-07':[0,5,14,15],'2026-03-08':[600]}),view({'2026-03-07':[3,45],'2026-03-01':[0],'2026-03-08':[601,620]}));
 assert.deepEqual(r.week,{from:'2026-03-01',to:'2026-03-07',codex:.5,claude:.75,both:.25,combined:1});
 assert.deepEqual(r.today,{codex:.25,claude:.5,both:.25,combined:.5});assert.equal(r.incomplete,false);
});
test('gives no total when a provider or its days are missing',()=>{
 const ok=view({});assert.deepEqual(combineHours(null,ok),{status:'unavailable',missing:'codex'});assert.deepEqual(combineHours(ok,{}),{status:'unavailable',missing:'claude'});
 assert.equal(combineHours({...ok,timeZone:'America/Chicago'},ok).missing,'matching-days');
 const short=view({});delete short.engagement.data['2026-03-02'];assert.equal(combineHours(short,ok).missing,'matching-days');
 assert.equal(combineHours(view({},{unavailableHistories:1}),ok).incomplete,true);
});
test('never claims to be the Codex page and treats a refusal as missing',async t=>{
 let status=200;const seen=[],s=createServer((q,r)=>{seen.push(q.headers);r.writeHead(status).end(JSON.stringify({...view({}),threads:['private']}));});
 await new Promise(r=>s.listen(0,'127.0.0.1',r));t.after(()=>s.close());const origin='http://127.0.0.1:'+s.address().port;
 assert.deepEqual(await readCodexDashboard(origin),view({}));status=403;assert.equal(await readCodexDashboard(origin),null);
 assert.ok(seen.every(h=>!('sec-fetch-site' in h)&&!('origin' in h)));
 assert.equal(await readCodexDashboard('http://example.com'),null);assert.equal(await readCodexDashboard('http://127.0.0.1:1'),null);
});
