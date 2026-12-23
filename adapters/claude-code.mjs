// Read-only Claude Code history adapter. Returns counts, timestamps, hashes and
// titles in the shapes the shared views use; conversation text never leaves it.
// It reads no account and installs nothing. Only createClaudeArchive writes, and
// only to the path it is given.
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
import {readdir,readFile,writeFile,rename,mkdir,stat} from 'node:fs/promises';
import {createInterface} from 'node:readline';
import {homedir} from 'node:os';
import {dirname,join,relative,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {messageReading} from '../bin/conversation-volume.mjs';
import {responseCost,rateSource,rateVersion} from './claude-cost.mjs';

export const adapterVersion=1;
const recordVersion=1;
// Raise when a scan learns something new, so unchanged histories are read again.
const scanVersion=2;
export const defaultRoot=()=>join(process.env.CLAUDE_CONFIG_DIR||join(homedir(),'.claude'),'projects');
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

const emptyRecords=()=>({version:recordVersion,files:{},sessions:{},responses:{},messages:{}});

async function scan(file,until,signal){
 const main=!file.parent,counts={invalidLines:0,futureRows:0,missingUsage:0,repeatedUsageRows:0,conflictingUsage:0,unclassifiedMessages:0,unreadable:0};
 const session={cwd:null,title:null,updatedAt:null,createdAt:null,context:null},responses=new Map(),messages=[];
 let home=false,scheduled=false,typed=false;
 const input=createReadStream(file.path,{encoding:'utf8',signal});
 const message=(role,text,at)=>{
  // The shared counter keeps word counts comparable between providers.
  const m=messageReading({type:'response_item',timestamp:at,payload:{type:'message',role,content:[{type:'text',text}]}});
  if(m)messages.push(m);
 };
 try{
  for await(const line of createInterface({input,crlfDelay:Infinity})){
   if(!line.trim())continue;
   let r;try{r=JSON.parse(line);}catch{counts.invalidLines++;continue;}
   if(!r||typeof r!=='object')continue;
   if(typeof r.cwd==='string'&&r.cwd&&!home){
    if(!session.cwd)session.cwd=r.cwd;
    if(main&&folderName(r.cwd)===file.folder){session.cwd=r.cwd;home=true;}
   }
   if(r.type==='custom-title'&&typeof r.customTitle==='string')session.title=r.customTitle;
   const at=iso(r.timestamp);
   if(at&&at>until){counts.futureRows++;continue;}
   if(r.type==='system'&&r.subtype==='compact_boundary'&&!r.isSidechain)session.context={used:null,limit:null,observedAt:at,status:'compacted'};
   if(r.type==='assistant'&&r.message?.model!=='<synthetic>'){
    const usage=claudeUsage(r.message?.usage),id=r.message?.id;
    if(!usage||!id||!at)counts.missingUsage++;
    else{
     const model=r.message.model??'unknown',seen=responses.get(id),reading={at,model,usage,...responseCost(model,usage,r.message.usage)};
     if(!seen)responses.set(id,reading);
     else{
      counts.repeatedUsageRows++;
      if(JSON.stringify(seen.usage)!==JSON.stringify(usage)){
       counts.conflictingUsage++;
       // Output only grows while a response streams, so keep the larger reading.
       if(usage.output_tokens>seen.usage.output_tokens)responses.set(id,{...reading,at:seen.at});
      }
     }
     if(!r.isSidechain&&usage.input_tokens>0)session.context={used:usage.input_tokens,limit:null,observedAt:at};
    }
    if(main&&!r.isSidechain)message('assistant',textOf(r.message?.content),at);
   }
   if(main){
    const human=humanMessage(r);
    if(r.type==='user'&&r.origin?.subkind==='scheduled-trigger')scheduled=true;
    if(human)typed=true;
    if(human?.status==='unclassified')counts.unclassifiedMessages++;
    if(human?.status==='human'&&human.at&&human.at<=until)message('user',human.text,human.at);
    if(at&&(human||r.type==='assistant')){
     if(!session.updatedAt||at>session.updatedAt)session.updatedAt=at;
     if(!session.createdAt||at<session.createdAt)session.createdAt=at;
    }
   }
  }
 }catch(error){if(signal?.aborted)throw error;counts.unreadable=1;}
 finally{input.destroy();}
 // A scheduled run that nobody typed in costs tokens but is not one of the user's chats.
 if(scheduled&&!typed)session.automated=true;
 return {session,responses,messages,counts};
}

// Adds new and changed histories to `records`. Entries are never removed, so
// totals survive Claude Code deleting an old transcript.
export async function collectClaudeRecords({root=defaultRoot(),now=new Date(),signal,records=emptyRecords()}={}){
 if(records.version!==recordVersion)throw new Error('Saved Claude history uses an unsupported format.');
 const until=new Date(now).toISOString(),present=new Set();let changed=false;
 for(const file of await histories(root)){
  signal?.throwIfAborted();
  const key=relative(root,file.path);present.add(key);
  const info=await stat(file.path).catch(e=>{if(e.code==='ENOENT')return null;throw e;});
  if(!info)continue;
  const known=records.files[key];
  if(known&&known.scan===scanVersion&&!known.counts.unreadable&&known.size===info.size&&known.mtimeMs===info.mtimeMs)continue;
  const {session,responses,messages,counts}=await scan(file,until,signal);
  changed=true;
  const sessionId=file.parent??file.id;
  records.files[key]={scan:scanVersion,size:info.size,mtimeMs:info.mtimeMs,sessionId,subagent:!!file.parent,counts};
  if(!file.parent){
   const saved=records.sessions[sessionId];
   records.sessions[sessionId]={...session,cwd:session.cwd??saved?.cwd??null,title:session.title??saved?.title??null};
  }else if(!records.sessions[sessionId]&&session.cwd)records.sessions[sessionId]={cwd:session.cwd,title:null,updatedAt:null,createdAt:null,context:null,orphan:true};
  for(const [id,r] of responses){
   const saved=records.responses[id];
   // Resumed and forked sessions repeat earlier responses; the first keeps them.
   if(saved&&saved.usage.output_tokens>=r.usage.output_tokens)continue;
   records.responses[id]={...r,sessionId:saved?.sessionId??sessionId,agent:saved?saved.agent:file.parent?key:null};
  }
  for(const m of messages)records.messages[m.id]??={at:m.at,role:m.role,words:m.words,sessionId};
 }
 for(const [key,file] of Object.entries(records.files)){const gone=!present.has(key);if(!!file.gone!==gone){file.gone=gone;changed=true;}}
 return {records,changed};
}

const fields=['input_tokens','freshInput','cached_input_tokens','cacheWriteInput','cacheWrite1hInput','output_tokens','reasoning_output_tokens'];
const totals=()=>Object.fromEntries(fields.map(k=>[k,0]));
// One unreported part makes the sum unknown rather than quietly too low.
const add=(target,usage)=>{for(const k of fields)target[k]=target[k]===null||usage[k]===null?null:target[k]+usage[k];};

// Projects are identified by path. Folders that share a name get enough of their
// parent path to stay distinct wherever a view shows or groups by name.
export function projectNames(paths){
 const parts=new Map([...new Set(paths)].map(p=>[p,p.split('/').filter(Boolean)])),names=new Map();
 for(const [path,own] of parts){
  let n=1;const label=x=>x.slice(-n).join('/');
  while(n<own.length&&[...parts].some(([other,x])=>other!==path&&label(x)===label(own)))n++;
  names.set(path,label(own)||path);
 }
 return names;
}
// The Claude app gives a chat started without a project its own scratch folder,
// whose name means nothing to a reader. Label it with the chat's title instead.
// The path stays the project's identity, and a title never takes another
// project's name.
const scratchFolder=/\/Claude\/scratch-workspaces\//;
export function projectLabels(records){
 const sessions=Object.values(records.sessions).filter(s=>s.cwd&&!s.orphan).sort((a,b)=>(b.updatedAt??'').localeCompare(a.updatedAt??''));
 const paths=[...new Set(sessions.map(s=>projectPath(s.cwd)))].sort(),names=projectNames(paths),used=new Set(paths.filter(p=>!scratchFolder.test(p)).map(p=>names.get(p)));
 for(const path of paths.filter(p=>scratchFolder.test(p))){
  const title=sessions.find(s=>projectPath(s.cwd)===path&&!s.automated&&s.title?.trim())?.title.trim();if(!title)continue;
  const name=used.has(title)?`${title} (${names.get(path)})`:title;
  used.add(name);names.set(path,name);
 }
 for(const path of paths.filter(p=>p.startsWith('cloud:')))names.set(path,path.slice(6)+' (cloud)');
 return names;
}

export function claudeCoverage(records){
 const coverage={histories:0,subagentHistories:0,deletedHistories:0,orphanSubagents:0,unreadable:0,invalidLines:0,repeatedUsageRows:0,conflictingUsage:0,missingUsage:0,unclassifiedMessages:0,futureRows:0};
 for(const f of Object.values(records.files)){
  coverage[f.subagent?'subagentHistories':'histories']++;if(f.gone)coverage.deletedHistories++;
  if(f.subagent&&records.sessions[f.sessionId]?.orphan)coverage.orphanSubagents++;
  for(const [k,v] of Object.entries(f.counts))coverage[k]+=v;
 }
 return coverage;
}

export function claudeTokenRows(records,{since,until,include=()=>true}={}){
 const rows=new Map(),names=projectLabels(records);
 for(const r of Object.values(records.responses)){
  if(since&&r.at<since||until&&r.at>=until)continue;
  const cwd=records.sessions[r.sessionId]?.cwd;if(!cwd)continue;
  const projectId=projectPath(cwd);if(!include(projectId))continue;
  let row=rows.get(projectId);
  if(!row)rows.set(projectId,row={provider:'claude',projectId,name:names.get(projectId),...totals(),responses:0,threads:new Set(),subagentThreads:new Set(),byModel:{},estimate:{usd:0,unpricedTokens:0}});
  add(row,r.usage);add(row.byModel[r.model]??=totals(),r.usage);
  row.estimate.usd+=r.usd;row.estimate.unpricedTokens+=r.unpricedTokens;
  row.responses+=r.count??1;row.threads.add(r.sessionId);if(r.agent)row.subagentThreads.add(r.agent);
 }
 const all=[...rows.values()].reduce((n,r)=>n+r.estimate.usd,0);
 return [...rows.values()].map(r=>({...r,threads:r.threads.size,subagentThreads:r.subagentThreads.size,models:Object.keys(r.byModel),total:r.input_tokens+r.output_tokens,estimatedShare:all?r.estimate.usd/all:null})).sort((a,b)=>b.estimate.usd-a.estimate.usd||b.output_tokens-a.output_tokens);
}

export function summarizeClaude(records,{since,now=new Date(),timeZone='UTC',include=()=>true}={}){
 const until=new Date(now).toISOString(),projects=new Map(),events=[];
 const days=new Intl.DateTimeFormat('en-CA',{timeZone,year:'numeric',month:'2-digit',day:'2-digit'});
 const names=projectLabels(records);
 const unreadable=new Set(Object.values(records.files).filter(f=>!f.subagent&&f.counts.unreadable).map(f=>f.sessionId));
 const sessions=Object.entries(records.sessions).filter(([,s])=>s.cwd&&!s.orphan&&include(projectPath(s.cwd))).map(([id,s])=>({id,...s,projectId:projectPath(s.cwd)}));
 for(const s of sessions){
  if(!projects.has(s.projectId))projects.set(s.projectId,{provider:'claude',id:s.projectId,name:names.get(s.projectId),myWords:0,yourWords:0,chatCount:0,unavailableChats:0,wordsUnknown:false,days:new Set()});
  const p=projects.get(s.projectId);if(!s.automated)p.chatCount++;if(s.cloud)p.wordsUnknown=true;if(unreadable.has(s.id))p.unavailableChats++;
 }
 for(const [id,m] of Object.entries(records.messages)){
  const cwd=records.sessions[m.sessionId]?.cwd,p=cwd&&projects.get(projectPath(cwd));if(!p)continue;
  p[m.role==='user'?'myWords':'yourWords']+=m.words;
  if(m.role==='user'&&m.at){p.days.add(days.format(new Date(m.at)));events.push({id,at:m.at,projectId:p.id});}
 }
 return {provider:'claude',adapterVersion,observedAt:until,
  scope:'Claude Code histories on this computer. Claude web and other devices are not included.',
  threads:sessions.filter(s=>!s.automated).map(s=>({provider:'claude',id:s.id,projectId:s.projectId,project:projects.get(s.projectId).name,title:s.title,updatedAt:s.updatedAt,createdAt:s.createdAt,context:s.context?.limit>0?s.context:null,contextReading:s.context})).sort((a,b)=>(b.updatedAt??'').localeCompare(a.updatedAt??'')),
  engagement:{events:events.sort((a,b)=>a.at.localeCompare(b.at)),method:'recorded-human-origin'},
  conversation:{projects:[...projects.values()].map(({days,wordsUnknown,...p})=>({...p,...(wordsUnknown?{myWords:null,yourWords:null}:{}),activeDays:days.size}))},
  tokens:{since:since??null,until,rateSource,rateVersion,rows:claudeTokenRows(records,{since,include})},
  coverage:claudeCoverage(records)};
}

export async function readClaudeHistory({root=defaultRoot(),since,now=new Date(),timeZone='UTC',signal}={}){
 const from=since===undefined?undefined:iso(since);
 if(since!==undefined&&(!from||from>=new Date(now).toISOString()))throw new Error('Invalid time interval');
 const {records}=await collectClaudeRecords({root,now,signal});
 return summarizeClaude(records,{since:from,now,timeZone});
}

// The saved history holds counts, times, hashes, folder paths and titles only.
export function createClaudeArchive(path,options={}){
 let records=null,queue=Promise.resolve();
 return function refresh(extra={}){
  const work=queue.catch(()=>{}).then(async()=>{
   records??=await readFile(path,'utf8').then(JSON.parse).catch(e=>{if(e.code==='ENOENT')return emptyRecords();throw e;});
   const result=await collectClaudeRecords({...options,...extra,records});
   if(result.changed){
    await mkdir(dirname(path),{recursive:true});const temp=path+'.'+process.pid+'.tmp';
    await writeFile(temp,JSON.stringify(records)+'\n',{mode:0o600});await rename(temp,path);
   }
   return records;
  });
  queue=work;return work;
 };
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const args=process.argv.slice(2),value=name=>args.includes(name)?args[args.indexOf(name)+1]:undefined;
 const r=await readClaudeHistory({root:value('--root')??defaultRoot(),since:value('--since'),signal:AbortSignal.timeout(150000)});
 console.log(JSON.stringify({...r,engagement:{method:r.engagement.method,messages:r.engagement.events.length}},null,2));
}
