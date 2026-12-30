import {test} from 'node:test';import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,readFile,rm} from 'node:fs/promises';import {join} from 'node:path';import {Script} from 'node:vm';import {tmpdir} from 'node:os';
import {DEFAULT_SETTINGS} from '../bin/steward-settings.mjs';
import {refillAvailability} from '../bin/refill-availability.mjs';
import {responseCost,modelKey} from './claude-cost.mjs';
import {claudeUsage,createClaudeArchive,summarizeClaude,projectNames,projectLabels} from './claude-code.mjs';
import {normalizeUsage,recordObservation,readAllowance,windowHistory,wallCheck,weeklyState,short,weekly} from './claude-allowance.mjs';
import {claudeDashboard,claudeTokenReport,claudeWindows} from './claude-dashboard.mjs';
import {createClaudeServer,claudePage,wording} from './claude-server.mjs';
import {writeDemo} from './claude-demo.mjs';
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-9,`${a} is not ${b}`);
const temp=async fn=>{const dir=await mkdtemp(join(tmpdir(),'steward claude '));try{return await fn(dir);}finally{await rm(dir,{recursive:true,force:true});}};
const usage=(fresh,read,write,hour,out)=>claudeUsage({input_tokens:fresh,cache_read_input_tokens:read,cache_creation_input_tokens:write,cache_creation:{ephemeral_1h_input_tokens:hour},output_tokens:out});
const obs=(at,five,week,extra={})=>({id:'o'+at,observed_at:at,provider:'claude',plan_type:'team',windows:[
 ...(five?[{window_id:short,label:'5-hour limit',duration_minutes:300,used_percent:five[0],resets_at:five[1]}]:[]),
 ...(week?[{window_id:weekly,label:'Weekly · all models',duration_minutes:10080,used_percent:week[0],resets_at:week[1]}]:[])],...extra});

test('each token category is priced separately, with Haiku tiers, speed, region and searches',()=>{
 const m=1e6;
 near(responseCost('claude-opus-5-6',usage(m,m,2*m,m,m)).usd,4+.2+5+8+20);
 near(responseCost('claude-haiku-5-5',usage(100000,0,0,0,0)).usd,.01);near(responseCost('claude-haiku-5-5',usage(100001,0,0,0,0)).usd,.0500005);
 near(responseCost('claude-opus-5-6',usage(m,0,0,0,0),{speed:'fast'}).usd,8);near(responseCost('claude-opus-5-6',usage(m,0,0,0,0),{inference_geo:'us'}).usd,4.4);
 near(responseCost('claude-opus-5-6',usage(0,0,0,0,0),{server_tool_use:{web_search_requests:3}}).usd,.03);
 assert.equal(modelKey('claude-sonnet-4-5-20250929'),'claude-sonnet-4-5');assert.equal(modelKey('claude-opus-5-6[1m]'),'claude-opus-5-6');
});
test('unknown models and unknown cache durations stay unpriced',()=>{
 assert.deepEqual(responseCost('claude-future-9',usage(1,2,3,3,4)),{usd:0,unpricedTokens:10});
 assert.equal(responseCost('claude-opus-5-6',claudeUsage({input_tokens:1,output_tokens:1,cache_creation_input_tokens:50})).unpricedTokens,50);
 assert.equal(responseCost('claude-haiku-4-5',usage(1,0,0,0,1),{speed:'fast'}).unpricedTokens,2);
});
test('usage payloads are normalized, saved once, and failures stay unknown',()=>temp(async dir=>{
 const payload={plan:{status:'ok',plan:'Team',windows:[{label:'5-hour limit',percentUsed:10,resetsAt:'2030-01-01T05:00:00Z'},{label:'Weekly · all models',percentUsed:0,resetsAt:'2030-01-07T00:00:00Z'},{label:'Weekly · Opus',percentUsed:null,resetsAt:null}]},context:{status:'ok',tokensUsed:5,contextWindow:100}};
 const o=normalizeUsage(payload,{at:'2030-01-01T01:00:00Z',session:'a'});
 assert.deepEqual(o.windows.map(w=>[w.window_id,w.used_percent,w.duration_minutes]),[[short,10,300],[weekly,0,10080],['weekly_opus',null,10080]]);assert.equal(o.context.limit_tokens,100);
 assert.equal(await recordObservation(dir,o),true);assert.equal(await recordObservation(dir,o),false);assert.equal((await readAllowance(dir)).observations.length,1);
 const failed=normalizeUsage({plan:{status:'unavailable'}},{at:'2030-01-01T02:00:00Z'});assert.equal(failed.evidence_status,'unreadable');assert.deepEqual(failed.windows,[]);assert.equal(failed.context,null);
}));
test('the short window is quiet unless it would run out before it resets',()=>{
 const reset='2030-01-01T05:00:00Z',check=(rows,at)=>wallCheck(windowHistory(rows,short,[],new Date(at)),Date.parse(at)).status;
 assert.equal(check([obs('2030-01-01T04:30:00Z',[80,reset])],'2030-01-01T04:30:00Z'),'clear');
 assert.equal(check([obs('2030-01-01T02:00:00Z',[80,reset])],'2030-01-01T02:00:00Z'),'wall-ahead');
 assert.equal(check([obs('2030-01-01T01:00:00Z',[40,reset])],'2030-01-01T01:00:00Z'),'clear');
 assert.equal(check([obs('2030-01-01T04:00:00Z',[60,reset]),obs('2030-01-01T04:20:00Z',[85,reset])],'2030-01-01T04:20:00Z'),'wall-ahead');
 assert.equal(check([obs('2030-01-01T04:20:00Z',[84,reset]),obs('2030-01-01T04:21:00Z',[85,reset])],'2030-01-01T04:21:00Z'),'clear');
 assert.equal(check([obs('2030-01-01T02:00:00Z',[100,reset])],'2030-01-01T03:00:00Z'),'blocked');
 assert.equal(check([obs('2030-01-01T02:00:00Z',[100,reset])],reset),'reset-due');assert.equal(check([],reset),'unavailable');
});
test('scheduled, early and redeemed resets are told apart; one reading confirms nothing',()=>{
 const w1='2030-01-08T00:00:00Z',w2='2030-01-15T00:00:00Z',now=new Date('2030-01-20T00:00:00Z');
 let h=windowHistory([obs('2030-01-07T00:00:00Z',null,[70,w1]),obs('2030-01-09T00:00:00Z',null,[5,w2])],weekly,[],now);
 assert.deepEqual([h.events[0].event_type,h.events[0].status,h.events[0].occurred_at,h.events[0].interrupted_used_percent,h.events[0].interrupted_used_percent_is_lower_bound],['scheduled-refill','apparent','2030-01-08T00:00:00.000Z',70,true]);
 h=windowHistory([obs('2030-01-02T00:00:00Z',null,[70,w1]),obs('2030-01-03T00:00:00Z',null,[0,w1]),obs('2030-01-04T00:00:00Z',null,[3,w1])],weekly,[],now);
 assert.deepEqual([h.events[0].event_type,h.events[0].status,h.events[0].occurred_at],['early-refill','confirmed','2030-01-03T00:00:00.000Z']);
 h=windowHistory([obs('2030-01-02T00:00:00Z',null,[70,w1]),obs('2030-01-03T00:00:00Z',null,[0,w1])],weekly,[{event_type:'user-requested-reset',occurred_at:'2030-01-02T12:00:00Z'}],now);
 assert.deepEqual([h.events[0].event_type,h.events[0].occurred_at],['user-requested-reset','2030-01-02T12:00:00.000Z']);
 const one=weeklyState([obs('2030-01-02T00:00:00Z',null,[70,w1])],[],now);assert.equal(one.state.included_usage.cycle_status,'apparent-provider-window');
 assert.equal(refillAvailability(one.state.included_usage,one.state.updated_at,Date.parse('2030-01-02T00:00:00Z')).status,'unavailable');
 assert.equal(one.state.banked_resets.available_count,null);assert.equal(one.state.purchased_credits.balance,null);
});

const row=(id,at,out,cwd='/work/atlas')=>({type:'assistant',cwd,timestamp:at,message:{id,model:'claude-opus-5-6',content:[{type:'text',text:'a reply'}],usage:{input_tokens:10,cache_read_input_tokens:100,cache_creation_input_tokens:20,cache_creation:{ephemeral_1h_input_tokens:20},output_tokens:out}}});
const human=(text,at,cwd='/work/atlas')=>({type:'user',cwd,timestamp:at,origin:{kind:'human'},message:{content:text}});
const write=(path,rows)=>writeFile(path,rows.map(r=>JSON.stringify(r)).join('\n')+'\n');
const now=new Date('2030-01-05T12:00:00Z'),week='2030-01-08T00:00:00Z';
const evidence={events:[],observations:[obs('2030-01-04T00:00:00Z',[20,'2030-01-04T03:00:00Z'],[30,week]),obs('2030-01-05T11:00:00Z',[90,'2030-01-05T14:00:00Z'],[40,week],{context:{session_id:'a',used_tokens:130,limit_tokens:1000}})]};

test('saved history survives deleted transcripts and rereads only changed ones',()=>temp(async dir=>{
 const root=join(dir,'projects'),path=join(dir,'state/history.json');await mkdir(join(root,'-work-atlas'),{recursive:true});
 const file=join(root,'-work-atlas/a.jsonl');await write(file,[human('hello there','2030-01-02T09:00:00Z'),row('m1','2030-01-02T10:00:00Z',5)]);
 await createClaudeArchive(path,{root,now})();const first=await readFile(path,'utf8');assert.doesNotMatch(first,/hello there|a reply/);
 const refresh=createClaudeArchive(path,{root,now});await refresh();assert.equal(await readFile(path,'utf8'),first);
 await write(file,[human('hello there','2030-01-02T09:00:00Z'),row('m1','2030-01-02T10:00:00Z',5),row('m2','2030-01-02T11:00:00Z',7)]);
 assert.equal(summarizeClaude(await refresh(),{now}).tokens.rows[0].output_tokens,12);
 await rm(file);const after=summarizeClaude(await createClaudeArchive(path,{root,now})(),{now});
 assert.equal(after.tokens.rows[0].output_tokens,12);assert.equal(after.conversation.projects[0].myWords,2);assert.equal(after.coverage.deletedHistories,1);
}));
test('the server feeds the existing page and keeps its boundaries',()=>temp(async dir=>{
 const root=join(dir,'projects'),base=join(dir,'base');await mkdir(join(root,'-work-atlas'),{recursive:true});await mkdir(join(base,'data/claude'),{recursive:true});
 await write(join(root,'-work-atlas/a.jsonl'),[human('hello there','2030-01-02T09:07:00Z'),row('m0','2029-12-30T10:00:00Z',1),row('m1','2030-01-02T10:00:00Z',5)]);
 await write(join(base,'data/claude/usage-observations.jsonl'),evidence.observations);
 const {server,origin,settle}=await createClaudeServer({base,root,mailboxDirectory:join(base,'llm-mailbox'),port:0,now:()=>now});
 try{
  const get=(path,headers={'sec-fetch-site':'same-origin'})=>fetch(origin+path,{headers});
  const mail=await(await get('/messages')).json();assert.equal(mail.status,'not-connected');assert.deepEqual(mail.items,[]);assert.equal((await get('/messages',{})).status,403);
  const d=await (await get('/dashboard')).json();
  assert.equal(d.refills.state.included_usage.used_percent,40);assert.equal(d.refills.pace.status,'on-pace');
  assert.equal(refillAvailability(d.refills.state.included_usage,d.refills.state.updated_at,+now).remainingPercent,60);
  assert.deepEqual(d.threads[0].context,{used:130,limit:1000,observedAt:'2030-01-02T10:00:00.000Z'});assert.equal(Object.values(d.engagement.data).flat().length,1);
  const t=await (await get('/refill-tokens')).json();
  assert.equal(t.report.rows[0].output_tokens,5);assert.equal(t.report.rows[0].freshInput,30);assert.equal(t.report.rows[0].estimatedShare,1);assert.ok(t.report.rows[0].estimate.credits>0);
  assert.equal(t.periods.length,2);assert.equal((await (await get('/refill-tokens?since='+encodeURIComponent(t.periods[1].since))).json()).report.rows[0].output_tokens,1);
  assert.equal((await (await get('/windows')).json()).windows[0].status,'wall-ahead');
  assert.equal((await get('/dashboard',{})).status,403);assert.equal((await get('/missing')).status,404);
  const decode=x=>x.replaceAll('&lt;','<').replaceAll('&gt;','>').replaceAll('&quot;','"').replaceAll('&#x27;',"'").replaceAll('&amp;','&');
  const html=await (await get('/')).text();assert.match(html,/Keeping Claude in Line/);assert.doesNotMatch(html,/127\.0\.0\.1:8767/);
  assert.equal(html.match(/Codex/g).length,2);for(const name of ['value=&quot;codex&quot;&gt;Codex','codex:&#x27;Codex&#x27;'])assert.ok(html.includes(name),name);const plain=decode(html),at=x=>plain.indexOf(x);assert.ok(at('</header>')<at('<div id="claude-top">')&&at('<div id="claude-top">')<at('<section data-steward-section="refills">'));
  const shared=await readFile(new URL('../reports/refill-pattern.html',import.meta.url),'utf8');for(const [from] of wording)assert.ok(shared.includes(from),from);
  assert.equal(d.refills.forecast.usedPercent,40);const asked=await (await get('/dashboard?account=1')).json();assert.deepEqual([asked.accountCheck.supported,asked.accountCheck.requested,asked.accountError],[false,true,undefined]);
  for(const text of ['awaiting update','will reassess your plan','check is needed'])assert.ok(!html.includes(text),text);
  const scripts=[...decode(html).matchAll(/<script(?![^>]*type=)[^>]*>([\s\S]*?)<\/script>/g)];assert.ok(scripts.length>5);
  for(const [,code] of scripts)new Script(code);
  const c=await (await get('/settings')).json();assert.deepEqual(c.value,DEFAULT_SETTINGS);
  const post=(path,body,o=origin)=>fetch(origin+path,{method:'POST',headers:{'sec-fetch-site':'same-origin',origin:o,'content-type':'application/json'},body:JSON.stringify(body)});
  assert.equal((await post('/settings',{expectedRevision:0,value:c.value},'http://evil.example')).status,403);
  assert.equal((await post('/settings',{expectedRevision:0,value:{...c.value,scope:{...c.value.scope,kind:'folders',roots:['/other']}}})).status,200);
  assert.equal((await (await get('/dashboard')).json()).conversation.projects.length,0);assert.equal((await post('/open-chat',{threadId:'a'})).status,409);
  await settle();
 }finally{server.closeAllConnections();await new Promise(r=>server.close(r));}
}));
test('without allowance readings, activity still shows and balances stay unknown',()=>{
 const records={version:1,files:{},sessions:{a:{cwd:'/work/atlas',title:null,updatedAt:'2030-01-02T10:00:00.000Z',createdAt:'2030-01-02T10:00:00.000Z',context:{used:9,limit:null}}},messages:{},responses:{m:{at:'2030-01-02T10:00:00.000Z',model:'claude-opus-5-6',usage:usage(1,0,0,0,1),usd:1,unpricedTokens:0,sessionId:'a',agent:null}}};
 const d=claudeDashboard(records,{},{revision:0,value:DEFAULT_SETTINGS},now);assert.equal(d.threads[0].context,null);assert.equal(d.threads[0].contextTokens,9);assert.equal(d.refills.assessment,null);
 const t=claudeTokenReport(records,{},undefined,now);assert.equal(t.report.rows.length,1);assert.equal(t.period.efficiency.percent,null);assert.deepEqual(claudeWindows({},now),[]);
});
test('projects that share a folder name stay separate',()=>{
 assert.deepEqual([...projectNames(['/work/a/site','/work/b/site','/work/atlas']).values()],['a/site','b/site','atlas']);
});

test('labels a scratch chat by its title without taking another project\'s name',()=>{
 const base='/work/Claude/scratch-workspaces/a/b/',session=(cwd,title)=>({cwd,title,updatedAt:'2026-01-01T00:00:00.000Z'});
 const names=projectLabels({sessions:{1:session(base+'scratch-1','my.atlas'),2:session(base+'scratch-2','site'),3:session(base+'scratch-3',null),4:session('/work/site','Renamed chat'),5:session(base+'scratch-5','my.atlas')}});
 assert.deepEqual(Object.fromEntries([...names].map(([p,n])=>[p.replace(base,''),n])),{'scratch-1':'my.atlas','scratch-2':'site (scratch-2)','scratch-3':'scratch-3','/work/site':'site','scratch-5':'my.atlas (scratch-5)'});
});

test('the refill before a first reset keeps its start, and a reported reset needs no second reading',()=>{
 const now=new Date('2030-01-03T01:00:00Z'),w1='2030-01-08T00:00:00.000Z',reset={event_type:'user-requested-reset',occurred_at:'2030-01-02T23:00:00Z'};
 const s=weeklyState([obs('2030-01-02T00:00:00Z',null,[70,w1]),obs('2030-01-02T22:00:00Z',null,[100,w1]),obs('2030-01-03T00:00:00Z',null,[0,w1])],[reset],now);
 assert.deepEqual(s.events.map(e=>[e.event_type,e.occurred_at,e.interrupted_used_percent]),[['scheduled-refill','2030-01-01T00:00:00.000Z',undefined],['user-requested-reset','2030-01-02T23:00:00.000Z',100]]);
 assert.equal(s.state.included_usage.cycle_status,'confirmed-user-requested-reset');
 assert.deepEqual(weeklyState([obs('2030-01-02T00:00:00Z',null,[70,w1])],[],now).events,[]);
});

test('the demo fills every section from invented data',()=>temp(async dir=>{
 const now=new Date('2030-03-15T18:00:00Z'),{server,origin,settle}=await createClaudeServer({...await writeDemo(dir,now),mailboxDirectory:join(dir,'llm-mailbox'),port:0,now:()=>now});
 try{
  const d=await (await fetch(origin+'/dashboard?account=1',{headers:{'sec-fetch-site':'same-origin'}})).json();
  assert.deepEqual(d.conversation.projects.map(p=>p.name).sort(),['atlas','beacon','comet (cloud)']);assert.equal(d.conversation.projects.find(p=>p.name==='comet (cloud)').myWords,null);
  assert.ok(d.conversation.projects.find(p=>p.name==='atlas').myWords>0);
  assert.equal(d.refills.forecast.status,'runs-out');assert.equal(d.refills.state.included_usage.cycle_status,'confirmed-user-requested-reset');assert.equal(d.refills.events[1].interrupted_used_percent,100);
  assert.ok(d.activityHours.daily);assert.ok(d.threads.some(t=>t.context?.used));assert.equal(d.claudeTop.cloud[0].uncertainRefillDays.length,1);
  await settle();
 }finally{server.closeAllConnections();await new Promise(r=>server.close(r));}
}));
