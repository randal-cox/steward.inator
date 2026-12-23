import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {zstdCompressSync} from 'node:zlib';
import {messageReading,createConversationReader,projectHistories} from './conversation-volume.mjs';
const message=(role,text,at='2026-12-01T00:00:00Z',channel)=>({type:'response_item',timestamp:at,payload:{type:'message',role,channel,content:[{type:role==='user'?'input_text':'output_text',text}]}});
test('counts visible messages, excluding synthetic context and hidden reasoning',()=>{
  assert.equal(messageReading(message('user','Hello, world!')).words,2);
  assert.equal(messageReading(message('user','<send_user_message_question_reply>[{"question":"Many repeated question words","answer":"yes please"}]</send_user_message_question_reply>')).words,2);
  assert.equal(messageReading(message('assistant','A short reply.','x','final')).words,3);
  for(const r of [message('user','<heartbeat>run</heartbeat>'),message('user','<codex_internal_context source="goal">Repeated goal</codex_internal_context>'),message('user','<in-app-browser-context>ambient</in-app-browser-context>'),message('user','# AGENTS.md instructions\nDo this'),message('assistant','hidden','x','analysis'),{type:'compacted',payload:{message:'repeated summary'}}])assert.equal(messageReading(r),null);
  assert.equal(messageReading(message('user','Real request <external_browser_tabs>automatic material</external_browser_tabs>')).words,2);
});
test('aggregates archived chats, deduplicates fork history, reads compressed files and invalidates cache',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'steward-words-'));
  try {
    const a=join(dir,'a.jsonl'),b=join(dir,'b.jsonl'),missing=join(dir,'missing.jsonl');
    const original=message('user','One two three');
    await writeFile(a,[original,message('assistant','Four five')].map(JSON.stringify).join('\n'));
    await writeFile(b+'.zst',zstdCompressSync(Buffer.from([original,message('assistant','Six','later')].map(JSON.stringify).join('\n'))));
    const inventory={projects:[{id:'p',name:'Project'}]};
    const threads=[a,b,missing].map((rollout_path,i)=>({id:String(i),projectId:'p',cwd:dir,rollout_path,archived:i===1}));
    let reader=await createConversationReader(join(dir,'cache.json'));
    let result=await reader(threads,inventory);
    assert.deepEqual(result.projects[0],{id:'p',name:'Project',myWords:3,yourWords:3,chatCount:3,unavailableChats:1,activeDays:1});
    reader=await createConversationReader(join(dir,'cache.json'));
    assert.deepEqual((await reader(threads,inventory)).projects,result.projects);
    await writeFile(a,JSON.stringify(message('user','Now four extra different words','changed'))+'\n');
    result=await reader(threads,inventory);
    assert.equal(result.projects[0].myWords,8);assert.equal(result.projects[0].yourWords,1);
  }finally{await rm(dir,{recursive:true,force:true});}
});
test('uses legacy message events only when a role has no response messages',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'steward-legacy-'));
  try {
    const path=join(dir,'legacy.jsonl');
    const events=[{type:'event_msg',timestamp:'old',payload:{type:'user_message',message:'Two words'}},{type:'event_msg',timestamp:'old',payload:{type:'agent_message',message:'Old answer'}},message('assistant','New visible answer')];
    await writeFile(path,events.map(JSON.stringify).join('\n'));
    const reader=await createConversationReader(join(dir,'cache.json'));
    const result=await reader([{id:'1',cwd:dir,rollout_path:path}],{projects:[]});
    assert.equal(result.projects[0].myWords,2);assert.equal(result.projects[0].yourWords,3);
  }finally{await rm(dir,{recursive:true,force:true});}
});

test('project history includes older chats outside the selected sidebar section',()=>{
  const selected={id:'new',projectId:'p',cwd:'/p'};
  const old={id:'old',projectId:'p',cwd:'/p',archived:1};
  const other={id:'other',projectId:'q',cwd:'/q'};
  assert.deepEqual(projectHistories([selected],{threads:[selected,old,other]}),[selected,old]);
});

test('active days use local calendar dates rather than UTC boundaries',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'steward-days-'));
 try {
  const path=join(dir,'chat.jsonl');await writeFile(path,[message('user','First','2026-12-01T23:00:00Z'),message('user','Second','2026-12-02T01:00:00Z')].map(JSON.stringify).join('\n'));
  const reader=await createConversationReader(join(dir,'cache.json'));const threads=[{id:'1',cwd:dir,rollout_path:path}];
  assert.equal((await reader(threads,{projects:[]},undefined,'America/Chicago')).projects[0].activeDays,1);
  assert.equal((await reader(threads,{projects:[]},undefined,'UTC')).projects[0].activeDays,2);
 }finally{await rm(dir,{recursive:true,force:true});}
});
