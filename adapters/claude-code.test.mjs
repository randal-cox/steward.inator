import {test} from 'node:test';import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,rm} from 'node:fs/promises';import {join,dirname} from 'node:path';import {tmpdir} from 'node:os';
import {readClaudeHistory,claudeUsage,humanMessage,projectPath} from './claude-code.mjs';
const now=new Date('2030-01-10T00:00:00Z'),cwd='/work/atlas';
const usage=(fresh,read,write,out)=>({input_tokens:fresh,cache_read_input_tokens:read,cache_creation_input_tokens:write,cache_creation:{ephemeral_1h_input_tokens:write,ephemeral_5m_input_tokens:0},output_tokens:out,output_tokens_details:{thinking_tokens:1}});
const reply=(id,at,u,extra={})=>({type:'assistant',cwd,timestamp:at,message:{id,model:'claude-demo',role:'assistant',content:[{type:'text',text:'two words'}],usage:u},...extra});
const typed=(text,at,extra={})=>({type:'user',cwd,timestamp:at,origin:{kind:'human'},message:{role:'user',content:text},...extra});
async function fixture(files,options={}){
 const root=await mkdtemp(join(tmpdir(),'steward claude '));
 try{
  for(const [name,rows] of Object.entries(files)){const path=join(root,name);await mkdir(dirname(path),{recursive:true});await writeFile(path,rows.map(r=>typeof r==='string'?r:JSON.stringify(r)).join('\n')+'\n');}
  return await readClaudeHistory({root,now,...options});
 }finally{await rm(root,{recursive:true,force:true});}
}
test('rows repeated for one response count once and input categories stay separate',async()=>{
 const u=usage(2,100,30,10);
 const r=await fixture({'p/a.jsonl':[reply('m1','2030-01-02T10:00:00Z',u),reply('m1','2030-01-02T10:00:01Z',u,{message:{id:'m1',model:'claude-demo',content:[],usage:u}}),reply('m2','2030-01-02T10:01:00Z',usage(1,200,5,20))]});
 const [row]=r.tokens.rows;
 assert.deepEqual([row.freshInput,row.cached_input_tokens,row.cacheWriteInput,row.input_tokens,row.output_tokens,row.reasoning_output_tokens,row.total],[3,300,35,338,30,2,368]);
 assert.equal(row.responses,2);assert.equal(r.coverage.repeatedUsageRows,1);assert.equal(r.coverage.conflictingUsage,0);assert.deepEqual(row.estimate,{usd:0,unpricedTokens:368});
});
test('a resumed session that copies history is not charged or counted twice',async()=>{
 const shared=[typed('one two three','2030-01-02T09:00:00Z'),reply('m1','2030-01-02T10:00:00Z',usage(2,0,0,10))];
 const r=await fixture({'p/a.jsonl':shared,'p/b.jsonl':[...shared,reply('m2','2030-01-02T11:00:00Z',usage(1,0,0,5))]});
 assert.equal(r.tokens.rows[0].output_tokens,15);assert.equal(r.engagement.events.length,1);assert.equal(r.conversation.projects[0].myWords,3);assert.equal(r.conversation.projects[0].chatCount,2);
});
test('subagents add tokens to the parent project but no chats, words or activity',async()=>{
 const r=await fixture({'p/a.jsonl':[typed('go','2030-01-02T09:00:00Z'),reply('m1','2030-01-02T10:00:00Z',usage(1,0,0,1))],
  'p/a/subagents/agent-1.jsonl':[typed('delegated prompt','2030-01-02T10:01:00Z',{isSidechain:true,cwd:'/elsewhere'}),reply('m2','2030-01-02T10:02:00Z',usage(1,0,0,7),{isSidechain:true,cwd:'/elsewhere'})],
  'p/a/tool-results/copy.jsonl':[reply('m3','2030-01-02T10:02:00Z',usage(1,0,0,999))]});
 assert.equal(r.tokens.rows.length,1);assert.equal(r.tokens.rows[0].name,'atlas');assert.equal(r.tokens.rows[0].output_tokens,8);assert.equal(r.tokens.rows[0].subagentThreads,1);
 assert.equal(r.threads.length,1);assert.equal(r.conversation.projects[0].chatCount,1);assert.equal(r.conversation.projects[0].myWords,1);assert.equal(r.engagement.events.length,1);
});
test('only recorded human messages count; unknown origins are reported, not guessed',()=>{
 const at='2030-01-02T09:00:00Z';
 assert.equal(humanMessage(typed('<system-reminder>context</system-reminder>\nhello',at)).text,'hello');
 assert.equal(humanMessage({type:'attachment',timestamp:at,attachment:{type:'queued_command',prompt:'also this',origin:{kind:'human'}}}).text,'also this');
 for(const r of [typed('x',at,{isMeta:true}),typed('x',at,{isCompactSummary:true}),typed('x',at,{origin:{kind:'peer'}}),typed('x',at,{origin:{kind:'task-notification'}}),
  typed([{type:'tool_result',content:'x'}],at),typed('<system-reminder>only</system-reminder>',at),{type:'attachment',attachment:{type:'date'}}])assert.equal(humanMessage(r),null);
 assert.equal(humanMessage(typed('older row',at,{origin:undefined})).status,'unclassified');
});
test('context uses the newest reading, clears at compaction and never invents a limit',async()=>{
 const before=reply('m1','2030-01-02T10:00:00Z',usage(5,900,95,10)),compact={type:'system',subtype:'compact_boundary',timestamp:'2030-01-02T11:00:00Z',compactMetadata:{postTokens:50}};
 let r=await fixture({'p/a.jsonl':[before]});assert.deepEqual(r.threads[0].contextReading,{used:1000,limit:null,observedAt:'2030-01-02T10:00:00.000Z'});assert.equal(r.threads[0].context,null);
 r=await fixture({'p/a.jsonl':[before,compact]});assert.equal(r.threads[0].contextReading.used,null);assert.equal(r.threads[0].contextReading.status,'compacted');
 r=await fixture({'p/a.jsonl':[before,compact,reply('m2','2030-01-02T12:00:00Z',usage(1,49,0,10))]});assert.equal(r.threads[0].contextReading.used,50);
 r=await fixture({'p/a.jsonl':[typed('hi','2030-01-02T09:00:00Z')]});assert.equal(r.threads[0].contextReading,null);
});
test('since limits tokens only; future, damaged and synthetic rows are excluded',async()=>{
 const r=await fixture({'p/a.jsonl':['{broken',typed('early words','2030-01-01T09:00:00Z'),reply('m1','2030-01-01T10:00:00Z',usage(1,0,0,100)),reply('m2','2030-01-05T10:00:00Z',usage(1,0,0,7)),
  reply('m3','2031-01-01T00:00:00Z',usage(1,0,0,1000)),reply('m4','2030-01-05T11:00:00Z',usage(0,0,0,0),{message:{id:'m4',model:'<synthetic>',content:[],usage:usage(0,0,0,0)}}),reply('m5','2030-01-05T12:00:00Z',undefined)]},{since:'2030-01-03T00:00:00Z'});
 assert.equal(r.tokens.rows[0].output_tokens,7);assert.equal(r.conversation.projects[0].myWords,2);
 assert.deepEqual([r.coverage.invalidLines,r.coverage.futureRows,r.coverage.missingUsage],[1,1,1]);assert.deepEqual(r.tokens.rows[0].models,['claude-demo']);
});
test('unknown is not zero, and a missing data folder is an error',async()=>{
 const partial=claudeUsage({input_tokens:1,output_tokens:2});assert.equal(partial.reasoning_output_tokens,null);assert.equal(partial.cacheWrite1hInput,null);
 assert.equal(claudeUsage({output_tokens:2}),null);assert.equal(claudeUsage(null),null);
 const r=await fixture({'p/a.jsonl':[reply('m1','2030-01-02T10:00:00Z',usage(1,0,0,1)),reply('m2','2030-01-02T10:01:00Z',{input_tokens:1,output_tokens:2})]});
 assert.equal(r.tokens.rows[0].reasoning_output_tokens,null);assert.equal(r.tokens.rows[0].output_tokens,3);
 await assert.rejects(readClaudeHistory({root:join(tmpdir(),'steward-does-not-exist'),now}),/not available/);
});
test('worktrees belong to their project and no conversation text is returned',async()=>{
 assert.equal(projectPath('/work/atlas/.claude/worktrees/fix-1/src'),'/work/atlas');assert.equal(projectPath(cwd),cwd);
 const r=await fixture({'p/a.jsonl':[typed('zebra secret','2030-01-02T09:00:00Z'),reply('m1','2030-01-02T10:00:00Z',usage(1,0,0,1))]});
 assert.doesNotMatch(JSON.stringify(r),/zebra|two words/);
});
test('a session that moves folders belongs to the project its history is filed under',async()=>{
 const at='2030-01-02T10:00:00Z';
 const r=await fixture({'-work-my-atlas/a.jsonl':[reply('m1',at,usage(1,0,0,3),{cwd:'/tmp/scratch'}),reply('m2',at,usage(1,0,0,4),{cwd:'/work/my.atlas'}),reply('m3',at,usage(1,0,0,5),{cwd:'/work/my.atlas/src'})],
  '-work-my-atlas/a/subagents/agent-1.jsonl':[reply('m4',at,usage(1,0,0,6),{cwd:'/tmp/scratch'})]});
 assert.deepEqual(r.tokens.rows.map(x=>[x.projectId,x.output_tokens]),[['/work/my.atlas',18]]);assert.equal(r.threads[0].project,'my.atlas');
});
test('an unattended scheduled run costs tokens but is not a chat',async()=>{
 const trigger=typed('take a reading','2030-01-02T09:00:00Z',{origin:{kind:'task-notification',subkind:'scheduled-trigger'}}),u=usage(1,0,0,7);
 const quiet=await fixture({'p/a.jsonl':[typed('go','2030-01-01T09:00:00Z'),reply('m1','2030-01-01T10:00:00Z',usage(1,0,0,1))],'p/b.jsonl':[trigger,reply('m2','2030-01-02T10:00:00Z',u)]});
 assert.equal(quiet.tokens.rows[0].output_tokens,8);assert.equal(quiet.threads.length,1);assert.equal(quiet.conversation.projects[0].chatCount,1);assert.equal(quiet.engagement.events.length,1);
 const joined=await fixture({'p/b.jsonl':[trigger,reply('m2','2030-01-02T10:00:00Z',u),typed('thanks','2030-01-02T10:01:00Z')]});assert.equal(joined.threads.length,1);
});
