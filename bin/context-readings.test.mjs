import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {zstdCompressSync} from 'node:zlib';
import {newestContext} from './context-readings.mjs';
const at='2026-12-01T15:02:51.743Z';
const reading=(used)=>({timestamp:at,type:'event_msg',payload:{type:'token_count',info:{last_token_usage:{input_tokens:used},model_context_window:475000}}});
const compact={timestamp:at,type:'compacted',payload:{}};
async function read(records){const dir=await mkdtemp('/private/tmp/steward-context-');try{const p=dir+'/rollout.jsonl';await writeFile(p,records.map(x=>typeof x==='string'?x:JSON.stringify(x)).join('\n'));return await newestContext(p);}finally{await rm(dir,{recursive:true,force:true});}}
test('compaction reset does not reuse the old 62% reading',async()=>{const r=await read([reading(295520),compact,reading(0)]);assert.equal(r.status,'compacted');assert.equal(r.used,null);assert.equal(r.limit,475000);});
test('a measured post-compaction request supersedes pending state',async()=>{const r=await read([reading(295520),compact,reading(0),reading(42000)]);assert.equal(r.used,42000);assert.equal(r.status,undefined);});
test('a compaction marker without a reset placeholder still invalidates the old count',async()=>{assert.equal((await read([reading(295520),compact])).status,'compacted');});
test('a zero placeholder without the marker does not fabricate zero occupancy',async()=>{const r=await read([reading(295520),reading(0)]);assert.equal(r.status,'awaiting-reading');assert.equal(r.used,null);});
test('ordinary readings remain measured and malformed tail lines are ignored',async()=>{assert.equal((await read([reading(295520),'partial {'])).used,295520);});
test('missing histories remain unavailable',async()=>{assert.equal(await newestContext('/private/tmp/steward-no-such-file'),null);});

test('compressed-only histories expose the recorded context and invalidate changed cached files',async()=>{
 const dir=await mkdtemp('/private/tmp/steward-context-zstd-');
 try {
  const p=dir+'/rollout.jsonl';
  await writeFile(p+'.zst',zstdCompressSync(Buffer.from(JSON.stringify(reading(159409)))));
  assert.equal((await newestContext(p)).used,159409);
  assert.equal((await newestContext(p)).used,159409);
  await writeFile(p+'.zst',zstdCompressSync(Buffer.from([reading(159409),compact,reading(0)].map(JSON.stringify).join('\n'))));
  assert.equal((await newestContext(p)).status,'compacted');
 } finally {await rm(dir,{recursive:true,force:true});}
});
test('damaged compressed histories remain unavailable',async()=>{
 const dir=await mkdtemp('/private/tmp/steward-context-zstd-');
 try {const p=dir+'/rollout.jsonl';await writeFile(p+'.zst','not zstd');assert.equal(await newestContext(p),null);}
 finally {await rm(dir,{recursive:true,force:true});}
});
