import test from 'node:test';import assert from 'node:assert/strict';
import {mkdtemp,rm,readdir} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join} from 'node:path';
import {createMailbox} from './swarm-mailbox.mjs';import {readSwarmSnapshot} from './swarm-snapshot.mjs';
test('missing mailbox stays unconnected without creating directories',async t=>{
 const root=await mkdtemp(join(tmpdir(),'swarm-observer-'));t.after(()=>rm(root,{recursive:true,force:true}));assert.equal((await readSwarmSnapshot(join(root,'missing'))).status,'not-connected');assert.deepEqual(await readdir(root),[]);
});
test('dashboard snapshot contains pending metadata, never message bodies, and does not mark reads',async t=>{
 const root=await mkdtemp(join(tmpdir(),'swarm-observer-'));t.after(()=>rm(root,{recursive:true,force:true}));const box=createMailbox(root);
 await box.send({id:'synthetic-one',from:'writer',to:'reviewer',subject:'Review',body:'PRIVATE TEST BODY'});await box.claim('writer','session-one','shared-file');
 const result=await readSwarmSnapshot(root);assert.equal(result.items[0].state,'stored');assert.equal(result.claims[0].session,'session-one');assert.doesNotMatch(JSON.stringify(result),/PRIVATE TEST BODY/);assert.equal((await box.inbox('reviewer')).length,1);assert.deepEqual((await readdir(root)).sort(),['claims','messages']);
});
