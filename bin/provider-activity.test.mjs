import test from 'node:test';import assert from 'node:assert/strict';import {mkdtemp,rm,writeFile,readFile,symlink} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join} from 'node:path';
import {activitySnapshot,validateActivitySnapshot,combineActivity,createActivityExchange} from './provider-activity.mjs';
const engagement={today:'2030-01-02',observedAt:'2030-01-02T12:00:00Z',data:{'2030-01-01':[0,5,15],'2030-01-02':[600]}};
const make=(provider,extra={})=>activitySnapshot({provider,timeZone:'UTC',engagement,...extra});
test('snapshot carries occupied bins only, never source text or counts',()=>{
 const s=make('codex',{engagement:{...engagement,messages:'private text',data:{'2030-01-02':[0,5,14,15]}}});
 assert.deepEqual(s.occupiedBins,{'2030-01-02':[0,1]});assert.doesNotMatch(JSON.stringify(s),/private text|messages/);assert.deepEqual(validateActivitySnapshot(s),s);
});
test('both providers count overlapping intervals once, and missing days stay unknown',()=>{
 const a=make('codex'),b=make('claude',{engagement:{...engagement,data:{'2030-01-02':[601,630]}}});const r=combineActivity(a,b,engagement.observedAt);
 assert.deepEqual(r.daily['2030-01-02'],{own:.25,other:.5,combined:.5,overlap:.25});assert.equal(r.daily['2030-01-01'].combined,null);assert.equal(r.daily['2030-01-01'].own,.5);
 assert.equal(combineActivity(a,{...b,timeZone:'America/Chicago'}),null);assert.equal(combineActivity(a,a),null);
});
test('invalid bins, dates and future snapshots do not become hours',()=>{
 const s=make('claude');assert.throws(()=>validateActivitySnapshot({...s,occupiedBins:{'2030-01-02':[96]}}));assert.throws(()=>make('codex',{engagement:{...engagement,data:{'bad':[0]}}}));
 assert.equal(combineActivity(make('codex'),{...s,observedAt:'2031-01-01T00:00:00Z'},engagement.observedAt),null);
});
test('exchange discovers an optional peer, contains malformed files, and does not follow symlinks',async()=>{
 const directory=await mkdtemp(join(tmpdir(),'steward-activity-'));
 try{const update=createActivityExchange({directory,provider:'codex',now:()=>new Date(engagement.observedAt)});assert.equal(await update(engagement,'UTC'),null);
  await writeFile(join(directory,'claude.json'),JSON.stringify(make('claude')));assert.equal((await update(engagement,'UTC')).daily['2030-01-02'].combined,.25);
  const saved=JSON.parse(await readFile(join(directory,'codex.json'),'utf8'));assert.equal(saved.provider,'codex');
  await writeFile(join(directory,'claude.json'),'{broken');assert.equal((await update(engagement,'UTC')).status,'unavailable');
  await rm(join(directory,'claude.json'));await symlink(join(directory,'codex.json'),join(directory,'claude.json'));assert.equal(await update(engagement,'UTC'),null);
 }finally{await rm(directory,{recursive:true,force:true});}
});
test('either dashboard retains days recorded only by its peer',()=>{
 const codex=make('codex'),claude=make('claude',{engagement:{...engagement,data:{'2030-01-02':[601,630]}}});
 const fromCodex=combineActivity(codex,claude,engagement.observedAt),fromClaude=combineActivity(claude,codex,engagement.observedAt);
 assert.deepEqual(Object.keys(fromClaude.daily),Object.keys(fromCodex.daily));
 assert.deepEqual(fromClaude.daily['2030-01-01'],{own:null,other:.5,combined:null,overlap:null});
 assert.equal(fromClaude.daily['2030-01-02'].combined,fromCodex.daily['2030-01-02'].combined);
});
