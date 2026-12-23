// Read-only Claude Code history adapter. Returns counts, timestamps, hashes and
// titles in the shapes the shared views use; conversation text never leaves it.
// It reads no account, installs nothing and writes nothing.
//
// Claude semantics that differ from the Codex reader:
// - Usage belongs to one response, not a running total. A response spans several
//   rows that repeat the same usage, so rows are deduplicated by message ID.
// - input_tokens, cache reads and cache writes are separate, not nested.
//   Shared `input_tokens` is their sum; `freshInput` is the uncached part.
// - Subagents have their own files below the parent session. They count toward
//   the parent project's tokens, not toward chats or human activity.
// - Transcripts do not state the context-window size. The shared view divides by
//   `context.limit`, so `context` stays null and `contextReading` holds the tokens.
import {createReadStream} from 'node:fs';
import {readdir} from 'node:fs/promises';
import {createInterface} from 'node:readline';
import {homedir} from 'node:os';
import {basename,join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {messageReading} from '../bin/conversation-volume.mjs';

export const adapterVersion=1;
const count=x=>Number.isFinite(x)&&x>=0?x:0;
const iso=x=>Number.isFinite(Date.parse(x))?new Date(x).toISOString():null;
const textOf=content=>typeof content==='string'?content:(Array.isArray(content)?content:[]).filter(x=>x?.type==='text').map(x=>x.text??'').join('\n');

export function claudeUsage(usage){
 if(!usage||!Number.isFinite(usage.input_tokens)||!Number.isFinite(usage.output_tokens))return null;
 const freshInput=count(usage.input_tokens),cached=count(usage.cache_read_input_tokens),written=count(usage.cache_creation_input_tokens);
 const hour=usage.cache_creation?.ephemeral_1h_input_tokens,thinking=usage.output_tokens_details?.thinking_tokens;
 return {input_tokens:freshInput+cached+written,freshInput,cached_input_tokens:cached,cacheWriteInput:written,
  cacheWrite1hInput:Number.isFinite(hour)?hour:null,output_tokens:count(usage.output_tokens),
  reasoning_output_tokens:Number.isFinite(thinking)?thinking:null};
}

// Returns the typed text, null for rows that are not human, or 'unclassified'
// when an older or command row carries no origin.
export function humanMessage(record){
 const queued=record.type==='attachment'&&record.attachment?.type==='queued_command'?record.attachment:null;
 if(!queued&&record.type!=='user')return null;
 if(record.isSidechain||record.isMeta||queued?.isMeta||record.isCompactSummary)return null;
 const content=queued?queued.prompt:record.message?.content;
 if(Array.isArray(content)&&content.some(x=>x?.type==='tool_result'))return null;
 const origin=(queued??record).origin?.kind;
 if(origin&&origin!=='human')return null;
 const text=textOf(content).replace(/<system-reminder\b[^>]*>[\s\S]*?<\/system-reminder>/g,'').trim();
 if(!text||/^\[Request interrupted/.test(text))return null;
 if(!origin)return {status:'unclassified',at:iso(queued?.timestamp??record.timestamp)};
 return {status:'human',text,at:iso(queued?.timestamp??record.timestamp)};
}

async function histories(root){
 const files=[];
 const walk=async(dir,parent)=>{
  for(const e of (await readdir(dir,{withFileTypes:true})).sort((a,b)=>a.name.localeCompare(b.name))){
   if(e.isDirectory())await walk(join(dir,e.name),parent);
   else if(e.isFile()&&e.name.endsWith('.jsonl'))files.push({path:join(dir,e.name),parent});
  }
 };
 const projects=await readdir(root,{withFileTypes:true}).catch(e=>{if(e.code==='ENOENT')throw new Error('Claude Code data is not available on this computer.');throw e;});
 for(const project of projects.filter(e=>e.isDirectory()).sort((a,b)=>a.name.localeCompare(b.name))){
  const dir=join(root,project.name);
  for(const e of (await readdir(dir,{withFileTypes:true})).sort((a,b)=>a.name.localeCompare(b.name))){
   if(e.isFile()&&e.name.endsWith('.jsonl'))files.push({path:join(dir,e.name),id:e.name.slice(0,-6),folder:project.name});
   // Only subagent histories; sibling folders hold tool results and memory.
   if(e.isDirectory())await walk(join(dir,e.name,'subagents'),e.name).catch(error=>{if(error.code!=='ENOENT')throw error;});
  }
 }
 // Parents first: they supply the project that their subagents belong to.
 return files.sort((a,b)=>!!a.parent-!!b.parent);
}

// Claude names a history folder after the session's working folder. A session can
// start elsewhere and move, or run `cd`, so prefer the path that names the folder.
export const folderName=cwd=>cwd.replace(/[^A-Za-z0-9]/g,'-');

// A Claude worktree belongs to the project it was made from.
export const projectPath=cwd=>cwd.replace(/\/\.claude\/worktrees\/[^/]+(?:\/.*)?$/,'')||cwd;

export async function readClaudeHistory({root=join(process.env.CLAUDE_CONFIG_DIR||join(homedir(),'.claude'),'projects'),since,now=new Date(),timeZone='UTC',signal}={}){
 const until=new Date(now).toISOString(),from=since===undefined?null:iso(since);
 if(since!==undefined&&(!from||from>=until))throw new Error('Invalid time interval');
 const coverage={histories:0,subagentHistories:0,unreadable:0,invalidLines:0,orphanSubagents:0,repeatedUsageRows:0,conflictingUsage:0,missingUsage:0,unclassifiedMessages:0,futureRows:0};
 const sessions=new Map(),responses=new Map(),projects=new Map(),messages=new Set(),events=[];
 const days=new Intl.DateTimeFormat('en-CA',{timeZone,year:'numeric',month:'2-digit',day:'2-digit'});
 const projectFor=cwd=>{
  const id=projectPath(cwd);
  if(!projects.has(id))projects.set(id,{id,name:basename(id)||id,myWords:0,yourWords:0,chatCount:0,unavailableChats:0,days:new Set()});
  return projects.get(id);
 };
 for(const file of await histories(root)){
  signal?.throwIfAborted();
  const main=!file.parent;
  const session={id:file.id,cwd:null,title:null,updatedAt:null,context:null};
  const usage=[],readings=[];let unclassified=0,home=false;
  const input=createReadStream(file.path,{encoding:'utf8',signal});
  let failed=false;
  try{
   for await(const line of createInterface({input,crlfDelay:Infinity})){
    if(!line.trim())continue;
    let r;try{r=JSON.parse(line);}catch{coverage.invalidLines++;continue;}
    if(!r||typeof r!=='object')continue;
    if(typeof r.cwd==='string'&&r.cwd&&!home){
     if(!session.cwd)session.cwd=r.cwd;
     if(main&&folderName(r.cwd)===file.folder){session.cwd=r.cwd;home=true;}
    }
    if(r.type==='custom-title'&&typeof r.customTitle==='string')session.title=r.customTitle;
    const at=iso(r.timestamp);
    if(at&&at>until){coverage.futureRows++;continue;}
    if(r.type==='system'&&r.subtype==='compact_boundary'&&!r.isSidechain)session.context={used:null,limit:null,observedAt:at,status:'compacted'};
    if(r.type==='assistant'&&r.message?.model!=='<synthetic>'){
     const reading=claudeUsage(r.message?.usage);
     if(!reading||!r.message.id||!at)coverage.missingUsage++;
     else{
      usage.push({id:r.message.id,at,model:r.message.model??'unknown',usage:reading});
      if(!r.isSidechain&&reading.input_tokens>0)session.context={used:reading.input_tokens,limit:null,observedAt:at};
     }
     if(main&&!r.isSidechain)readings.push({role:'assistant',text:textOf(r.message?.content),at});
    }
    if(main){
     const human=humanMessage(r);
     if(human?.status==='unclassified')unclassified++;
     if(human?.status==='human'&&human.at&&human.at<=until)readings.push({role:'user',text:human.text,at:human.at});
     if(at&&(human||r.type==='assistant')&&(!session.updatedAt||at>session.updatedAt))session.updatedAt=at;
    }
   }
  }catch(error){if(signal?.aborted)throw error;failed=true;coverage.unreadable++;}
  finally{input.destroy();}
  main?coverage.histories++:coverage.subagentHistories++;
  coverage.unclassifiedMessages+=unclassified;
  const parent=main?null:sessions.get(file.parent);
  if(!main&&!parent)coverage.orphanSubagents++;
  const cwd=parent?.cwd??session.cwd;
  if(!cwd)continue;
  const project=projectFor(cwd);
  if(main){
   sessions.set(file.id,session);project.chatCount++;if(failed)project.unavailableChats++;
   for(const {role,text,at} of readings){
    // The shared counter keeps word counts comparable between providers.
    const m=messageReading({type:'response_item',timestamp:at,payload:{type:'message',role,content:[{type:'text',text}]}});
    // Resumed and forked sessions can repeat earlier history.
    if(!m||messages.has(m.id))continue;
    messages.add(m.id);project[role==='user'?'myWords':'yourWords']+=m.words;
    if(role==='user'){project.days.add(days.format(new Date(m.at)));events.push({id:m.id,at:m.at,projectId:project.id});}
   }
  }
  for(const u of usage){
   const seen=responses.get(u.id);
   if(!seen){responses.set(u.id,{...u,projectId:project.id,threadId:main?file.id:file.parent,subagent:main?null:file.path});continue;}
   coverage.repeatedUsageRows++;
   if(JSON.stringify(seen.usage)!==JSON.stringify(u.usage)){
    coverage.conflictingUsage++;
    // Output only grows while a response streams, so keep the larger reading.
    if(u.usage.output_tokens>seen.usage.output_tokens)seen.usage=u.usage;
   }
  }
 }
 const fields=['input_tokens','freshInput','cached_input_tokens','cacheWriteInput','cacheWrite1hInput','output_tokens','reasoning_output_tokens'];
 const totals=()=>Object.fromEntries(fields.map(k=>[k,0]));
 // One unreported part makes the sum unknown rather than quietly too low.
 const add=(target,usage)=>{for(const k of fields)target[k]=target[k]===null||usage[k]===null?null:target[k]+usage[k];};
 const rows=new Map();
 for(const r of responses.values()){
  if(from&&r.at<from)continue;
  let row=rows.get(r.projectId);
  if(!row)rows.set(r.projectId,row={projectId:r.projectId,name:projects.get(r.projectId).name,...totals(),responses:0,threads:new Set(),subagentThreads:new Set(),byModel:{}});
  add(row,r.usage);add(row.byModel[r.model]??=totals(),r.usage);
  row.responses++;row.threads.add(r.threadId);if(r.subagent)row.subagentThreads.add(r.subagent);
 }
 return {provider:'claude',adapterVersion,observedAt:until,
  scope:'Claude Code histories on this computer. Claude web, other devices and deleted histories are not included.',
  threads:[...sessions.values()].filter(s=>s.cwd).map(s=>({provider:'claude',id:s.id,projectId:projectPath(s.cwd),project:projects.get(projectPath(s.cwd)).name,title:s.title,updatedAt:s.updatedAt,context:s.context?.limit>0?s.context:null,contextReading:s.context})).sort((a,b)=>(b.updatedAt??'').localeCompare(a.updatedAt??'')),
  engagement:{events:events.sort((a,b)=>a.at.localeCompare(b.at)),method:'recorded-human-origin'},
  conversation:{projects:[...projects.values()].map(({days,...p})=>({provider:'claude',...p,activeDays:days.size}))},
  tokens:{since:from,until,rows:[...rows.values()].map(r=>({provider:'claude',...r,threads:r.threads.size,subagentThreads:r.subagentThreads.size,models:Object.keys(r.byModel),total:r.input_tokens+r.output_tokens,estimate:null})).sort((a,b)=>b.output_tokens-a.output_tokens)},
  coverage};
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const args=process.argv.slice(2),value=name=>args.includes(name)?args[args.indexOf(name)+1]:undefined;
 const r=await readClaudeHistory({root:value('--root'),since:value('--since'),signal:AbortSignal.timeout(150000)});
 console.log(JSON.stringify({...r,engagement:{method:r.engagement.method,messages:r.engagement.events.length}},null,2));
}
