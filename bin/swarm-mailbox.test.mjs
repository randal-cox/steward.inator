import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,mkdir,writeFile,readFile,readdir,lstat} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {createMailbox} from './swarm-mailbox.mjs';
const message=(id,extra={})=>({id,from:'codex',to:'claude',subject:'Synthetic request',body:'Invented text.',...extra});
const fast={everyMs:2,timeoutMs:20};
async function bed(t,options){const dir=await mkdtemp(join(tmpdir(),'swarm-product-'));t.after(()=>rm(dir,{recursive:true,force:true}));return [createMailbox(dir,options),dir];}
async function snapshot(dir){const out={};async function scan(p){for(const f of await readdir(p,{withFileTypes:true})){const path=join(p,f.name);if(f.isDirectory())await scan(path);else out[path]=createHash('sha256').update(await readFile(path)).digest('hex');}}await scan(dir);return out;}
function cli(dir,...args){return new Promise((resolve,reject)=>{const child=spawn(process.execPath,[fileURLToPath(new URL('./swarm.mjs',import.meta.url)),'--dir',dir,...args]);let out='',error='';child.stdout.on('data',d=>out+=d);child.stderr.on('data',d=>error+=d);child.on('error',reject);child.on('exit',code=>code?reject(Error(error)):resolve(JSON.parse(out)));});}

test('linked sends are idempotent across writers and survive reopen',async t=>{
 const [box,dir]=await bed(t);const outcomes=await Promise.all([box.send(message('One-TZ')),box.send(message('One-TZ'))]);assert.equal(outcomes.filter(x=>x.added).length,1);
 await box.send(message('reply',{from:'claude',to:'codex',in_reply_to:'One-TZ'}));assert.equal((await createMailbox(dir).status()).items[1].thread,'One-TZ');
 await assert.rejects(box.send(message('One-TZ',{body:'Changed'})),/different/);await assert.rejects(box.send(message('bad-reply',{in_reply_to:'One-TZ'})),/addressed/);
});
test('legacy timestamps, uppercase IDs, broadcasts and arbitrary agents remain readable; bad files are isolated',async t=>{
 const [box,dir]=await bed(t);await mkdir(join(dir,'messages'));
 const legacy='---\nid: Older-TZ\nfrom: assistant-x\nto: all\n---\nHi\n';
 const path=join(dir,'messages/2030-01-02T0034Z-note.md');await writeFile(path,legacy);await writeFile(join(dir,'messages/broken.md'),'broken');
 const result=await box.messages();assert.equal(result.items[0].created_at,'2030-01-02T00:34:00.000Z');assert.equal(result.issues.length,1);assert.equal(result.items[0].subject,'Older-TZ');
 assert.equal((await box.inbox('another-agent')).length,1);await box.receipt('another-agent','Older-TZ','read');assert.equal((await box.status()).items.find(x=>x.to==='another-agent').state,'read');
 assert.equal(await readFile(path,'utf8'),legacy);assert.equal((await box.inbox('assistant-x')).length,0);
});
test('observer operations make no filesystem changes and do not consume inbox state',async t=>{
 const [box,dir]=await bed(t);await box.send(message('one'));const before=await snapshot(dir);await box.messages();await box.status();await box.inbox('claude');await box.unhandled('claude');await box.export();assert.deepEqual(await snapshot(dir),before);
});
test('read differs from handled; waiting and rate limits remain visible without waking',async t=>{
 const [box]=await bed(t);await box.send(message('one'));await assert.rejects(box.receipt('codex','one','handled'),/recipient/);
 await box.receipt('claude','one','read',{id:'other',state:'handled',at:'bad'});assert.equal((await box.status()).items[0].state,'needs-reply');assert.equal((await box.inbox('claude')).length,0);assert.equal((await box.unhandled('claude')).length,1);
 for(const state of ['waiting-on-human','rate-limited']){await box.receipt('claude','one',state);assert.equal((await box.unhandled('claude'))[0].state,state);assert.equal((await box.wait('claude',fast)).reason,'timeout');}
 await box.receipt('claude','one','handled');assert.equal((await box.unhandled('claude')).length,0);await assert.rejects(box.receipt('claude','one','read'),/earlier/);
});
test('restart and a busy-window arrival cannot lose unread messages',async t=>{
 const [box,dir]=await bed(t);await box.send(message('one'));assert.deepEqual((await box.wait('claude',fast)).ids,['one']);await box.send(message('two'));await box.receipt('claude','one','handled');assert.deepEqual((await createMailbox(dir).wait('claude',fast)).ids,['two']);
});
test('pause keeps mail and zero wake attempts; one wake coalesces the backlog',async t=>{
 const [box]=await bed(t);await box.pause();await box.send(message('one'));await box.send(message('two'));assert.equal((await box.wait('claude',fast)).reason,'paused');assert.equal((await box.status()).items[0].wakeAttempts,0);
 await box.pause(false);assert.equal((await box.wait('claude',fast)).ids.length,2);assert.ok((await box.status()).items.every(x=>x.state==='needs-reply'&&x.wakeAttempts===1));
});
test('wake limits roll over and zero disables automatic wake admission',async t=>{
 let clock=Date.parse('2030-01-01T00:00:00Z');const [box]=await bed(t,{now:()=>new Date(clock)});await box.send(message('one'));
 assert.equal((await box.wait('claude',{...fast,maxWakes:0})).reason,'wake-limit');assert.equal((await box.wait('claude',{...fast,maxWakes:1})).reason,'mail');assert.equal((await box.wait('claude',{...fast,maxWakes:1})).reason,'wake-limit');clock+=3600001;assert.equal((await box.wait('claude',{...fast,maxWakes:1})).reason,'mail');
});
test('competing watcher processes cannot spend the same last slot',async t=>{
 const [box,dir]=await bed(t);await box.send(message('one'));
 const outcomes=await Promise.all(Array.from({length:8},()=>cli(dir,'wait','claude','--interval','0.002','--timeout','0.1','--max-wakes','3')));
 assert.equal(outcomes.filter(r=>r.reason==='mail').length,3);assert.equal((await box.status()).items[0].wakeAttempts,3);
});
test('a malformed wake record does not wedge subsequent admission',async t=>{
 const [box,dir]=await bed(t);await box.send(message('one'));await mkdir(join(dir,'wakes/claude'),{recursive:true});await writeFile(join(dir,'wakes/claude/000000000001.json'),'bad');assert.equal((await box.wait('claude',{...fast,maxWakes:2})).reason,'mail');
});
test('claims identify sessions, stay held after expiry, and require holder or human release',async t=>{
 let clock=Date.parse('2030-01-01T00:00:00Z');const [box]=await bed(t,{now:()=>new Date(clock)});
 const results=await Promise.all(Array.from({length:5},(_,i)=>box.claim('agent','session-'+i,'shared',1)));assert.equal(results.filter(r=>r.ok).length,1);const holder=results.find(r=>r.ok).held;
 clock+=120000;const blocked=await box.claim('other','new','shared');assert.equal(blocked.ok,false);assert.equal(blocked.held.expired,true);await assert.rejects(box.release('agent','wrong','shared'),/holder/);
 await box.release('human','operator','shared');assert.equal((await box.claim('other','new','shared')).ok,true);assert.equal((await box.claims())[0].session,'new');
});
test('release events cannot remove a newer claim generation',async t=>{
 const [box]=await bed(t);await box.claim('one','first','shared');await box.release('one','first','shared');await box.claim('two','second','shared');await assert.rejects(box.release('one','first','shared'),/holder/);assert.equal((await box.claims())[0].agent,'two');
});
test('path identifiers and watcher options are validated',async t=>{
 const [box]=await bed(t);await assert.rejects(box.send(message('../escape')),/name/);await assert.rejects(box.inbox('../escape'),/name/);await assert.rejects(box.claim('codex','s','../escape'),/name/);await assert.rejects(box.wait('claude',{everyMs:NaN}),/settings/);await assert.rejects(box.wait('all',fast),/recipient/);
});
test('CLI timeout and pause are explicit, and misspelled budget settings are rejected',async t=>{
 const [box,dir]=await bed(t);await box.send(message('one'));await box.pause();const result=await cli(dir,'wait','claude','--interval','0.002','--timeout','0.01');assert.equal(result.reason,'paused');await assert.rejects(cli(dir,'wait','claude','--max-wake','1'),/Unknown option/);
});
test('invalid claim metadata cannot become a release path',async t=>{
 const [box,dir]=await bed(t);await mkdir(join(dir,'claims/shared'),{recursive:true});await writeFile(join(dir,'claims/shared/000000000001.json'),JSON.stringify({agent:'writer',session:'s',name:'shared',token:'../../escape',until:'2030-01-01T00:00:00Z'}));await assert.rejects(box.release('human','operator','shared'),/Invalid claim/);
});
test('project/thread endpoints are registered independently of provider and snapshotted in new messages',async t=>{
 const [box]=await bed(t);await box.registerEndpoint({id:'editor-one',project:'Atlas',thread:'Editing',provider:'claude'});await box.registerEndpoint({id:'review-one',project:'Atlas',thread:'Review',provider:'claude'});await box.send(message('typed',{from:'editor-one',to:'review-one'}));const [m]=(await box.status()).items;assert.equal(m.fromEndpoint.thread,'Editing');assert.equal(m.toEndpoint.thread,'Review');assert.equal(m.toEndpoint.provider,'claude');
});

test('imported identities are not added to local broadcast recipients',async t=>{
 const {mkdtemp,rm}=await import('node:fs/promises');const {tmpdir}=await import('node:os');const {join}=await import('node:path');const {archiveMessages}=await import('./swarm-archive.mjs');
 const dir=await mkdtemp(join(tmpdir(),'swarm-broadcast-import-'));t.after(()=>rm(dir,{recursive:true,force:true}));const box=createMailbox(dir);
 await box.send({id:'local-note',from:'planner',to:'reviewer',subject:'Note',body:'Note.'});
 await archiveMessages(dir,[{id:'outside',from:'external-author',to:'external-thread',subject:'History',body:'History.',source:'github',createdAt:'2030-01-01T00:00:00Z'}]);
 await box.send({id:'broadcast',from:'planner',to:'all',subject:'Local announcement',body:'Announcement.'});
 const rows=(await box.status()).items.filter(m=>m.id==='broadcast');assert.deepEqual(rows.map(m=>m.to),['reviewer']);
});

test('response expectations distinguish pending, read, informational and answered messages',async t=>{
 const [box,dir]=await bed(t);await box.send(message('request'));await box.send(message('info',{needsResponse:false}));
 let rows=(await box.status()).items;assert.equal(rows.find(m=>m.id==='request').state,'needs-reply');assert.equal(rows.find(m=>m.id==='info').state,'no-response-needed');
 await box.receipt('claude','request','read');const read=(await box.status()).items.find(m=>m.id==='request');assert.equal(read.state,'needs-reply');assert.equal(read.receiptState,'read');assert.equal(read.responded,false);
 await box.send(message('answer',{from:'claude',to:'codex',in_reply_to:'request'}));rows=(await box.status()).items;assert.equal(rows.find(m=>m.id==='request').state,'replied');assert.equal(rows.find(m=>m.id==='answer').state,'no-response-needed');
 await box.send(message('question',{from:'claude',to:'codex',in_reply_to:'info',needsResponse:true}));assert.equal((await box.status()).items.find(m=>m.id==='question').state,'needs-reply');
 await assert.rejects(box.send(message('info',{needsResponse:true})),/different/);await assert.rejects(box.send(message('invalid',{needsResponse:'no'})),/true or false/);
 assert.match(await readFile(join(dir,'messages/info.md'),'utf8'),/needs_response: false/);
});
