// Adds cloud chats to the Claude view. They leave no history on this computer, so
// each one totals its own usage and reports counts and times, never message text.
//
// Reports are append-only and cumulative. Reports for one chat are merged: each day
// and model keeps the largest value of every counter, and activity is never dropped, so a later
// partial report cannot erase history. Only a report recorded with --replace, for
// the same chat, sets the earlier ones aside.
// Limits that readers must be able to see:
// - Usage is daily (UTC), so a day that spans a refill cannot be split exactly.
// - Activity is one entry per active 15 minutes, not one per message.
// - Word counts are not reported and stay unknown.
import {createHash} from 'node:crypto';
import {readFile,mkdir,appendFile} from 'node:fs/promises';
import {join,resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {responseCost,modelKey} from './claude-cost.mjs';

export const cloudPrefix='cloud:';
const file='cloud-usage.jsonl',counts=['responses','output_tokens','input_tokens','cache_read_input_tokens','cache_write_5m_tokens','cache_write_1h_tokens'];
const time=(x,name)=>{const n=Date.parse(x);if(typeof x!=='string'||!Number.isFinite(n))throw new Error('Invalid '+name+'.');return new Date(n).toISOString();};
const whole=(x,name)=>{if(!Number.isSafeInteger(x)||x<0)throw new Error('Invalid '+name+'.');return x;};
const label=(x,name)=>{if(typeof x!=='string'||!/^[\w .@:[\]-]{1,80}$/.test(x.trim()))throw new Error('Invalid '+name+'.');return x.trim();};

// Rejects a doubtful report whole: a partly read one would look like a low total.
export function normalizeCloudReport(input,{observedAt,beganAt=null,replaces=false,now=new Date()}={}){
 const first=time(input?.first_timestamp,'first_timestamp'),last=time(input.last_timestamp,'last_timestamp'),observed=time(observedAt??input.last_timestamp,'observation time');
 if(first>last||last>new Date(+new Date(now)+300000).toISOString())throw new Error('The report covers an impossible period.');
 const day=x=>x.slice(0,10),seen=new Set();
 if(!Array.isArray(input.usage)||!Array.isArray(input.human_intervals))throw new Error('The report has no usage or activity.');
 const usage=input.usage.map(r=>{
  const date=time(r?.date+'T00:00:00Z','usage date').slice(0,10),model=label(r.model,'model'),key=date+' '+model;
  if(date!==r.date||date<day(first)||date>day(last)||seen.has(key))throw new Error('Usage has a repeated or out-of-range day.');
  seen.add(key);return {date,model,...Object.fromEntries(counts.map(k=>[k,whole(r[k],k)]))};
 });
 const intervals=[...new Set(input.human_intervals.map(x=>time(x,'activity time')))].sort();
 if(intervals.some(x=>Date.parse(x)%900000||Date.parse(x)+900000<=Date.parse(first)||x>last))throw new Error('Activity is out of range or not on a 15-minute boundary.');
 const report={provider:'claude',source:'cloud-chat-self-report',evidence_status:'reported',observed_at:observed,session_id:label(input.session_id,'session_id'),project:label(input.project,'project'),
  began_at:beganAt?time(beganAt,'start time'):null,first_timestamp:first,last_timestamp:last,files:{main:whole(input.files?.main,'files'),subagent:whole(input.files?.subagent,'files')},
  usage,human_intervals:intervals,human_messages:whole(input.human_messages,'human_messages'),...(replaces?{replaces_earlier:true}:{})};
 if(report.human_messages<intervals.length)throw new Error('Activity has more intervals than messages.');
 return {id:'claude-cloud-'+createHash('sha256').update(JSON.stringify(report)).digest('hex').slice(0,16),...report};
}

export async function readCloudReports(dir){
 const text=await readFile(join(dir,file),'utf8').catch(e=>{if(e.code==='ENOENT')return '';throw e;}),chats=new Map();
 const saved=text.split('\n').filter(x=>x.trim()).map(x=>JSON.parse(x)).sort((a,b)=>a.observed_at.localeCompare(b.observed_at));
 for(const r of saved){const earlier=chats.get(r.session_id);chats.set(r.session_id,earlier&&!r.replaces_earlier?mergeReports(earlier,r):{...r,derived_from:[r.id]});}
 return [...chats.values()];
}
function mergeReports(a,b){
 const usage=new Map();for(const u of [...a.usage,...b.usage]){const key=u.date+' '+u.model,old=usage.get(key);usage.set(key,old?{...u,...Object.fromEntries(counts.map(k=>[k,Math.max(old[k],u[k])]))}:u);}
 const intervals=[...new Set([...a.human_intervals,...b.human_intervals])].sort(),pick=(x,y,f)=>f(x,y)?x:y;
 return {...b,began_at:b.began_at??a.began_at,first_timestamp:pick(a.first_timestamp,b.first_timestamp,(x,y)=>x<y),last_timestamp:pick(a.last_timestamp,b.last_timestamp,(x,y)=>x>y),
  usage:[...usage.values()].sort((x,y)=>(x.date+x.model).localeCompare(y.date+y.model)),human_intervals:intervals,human_messages:Math.max(a.human_messages,b.human_messages,intervals.length),derived_from:[...a.derived_from,b.id]};
}
export async function recordCloudReport(dir,report){
 const path=join(dir,file),text=await readFile(path,'utf8').catch(e=>{if(e.code==='ENOENT')return '';throw e;});
 if(text.includes('"id":"'+report.id+'"'))return false;
 await mkdir(dirname(path),{recursive:true});await appendFile(path,JSON.stringify(report)+'\n',{mode:0o600});return true;
}

// Returns a copy, so reported totals never enter this computer's saved history.
export function withCloudReports(records,reports){
 const out={...records,sessions:{...records.sessions},responses:{...records.responses},messages:{...records.messages}};
 for(const r of reports){
  if(records.sessions[r.session_id])continue; // Copied here: its own history is better evidence.
  const sessionId=cloudPrefix+r.session_id;
  out.sessions[sessionId]={cwd:cloudPrefix+r.project,title:r.project,updatedAt:r.last_timestamp,createdAt:r.first_timestamp,context:null,cloud:true};
  for(const u of r.usage){
   const written=u.cache_write_5m_tokens+u.cache_write_1h_tokens,noon=u.date+'T12:00:00.000Z';
   const usage={input_tokens:u.input_tokens+u.cache_read_input_tokens+written,freshInput:u.input_tokens,cached_input_tokens:u.cache_read_input_tokens,cacheWriteInput:written,cacheWrite1hInput:u.cache_write_1h_tokens,output_tokens:u.output_tokens,reasoning_output_tokens:null};
   // Haiku 5.5's price depends on each request's size, which a daily total hides.
   const cost=modelKey(u.model)==='claude-haiku-5-5'?{usd:0,unpricedTokens:usage.input_tokens+usage.output_tokens}:responseCost(u.model,usage);
   const at=noon>r.last_timestamp?r.last_timestamp:noon<r.first_timestamp?r.first_timestamp:noon;
   out.responses[sessionId+':'+u.date+':'+u.model]={at,model:u.model,usage,...cost,sessionId,agent:null,count:u.responses,granularity:'utc-day'};
  }
  for(const at of r.human_intervals)out.messages[sessionId+':'+at]={at,role:'user',words:0,sessionId};
 }
 return out;
}
// A refill inside a reported day leaves that day's split between periods unknown.
const splitDays=(r,refills)=>[...new Set(refills.filter(at=>at>r.first_timestamp&&at<r.last_timestamp&&at.slice(11)!=='00:00:00.000Z'&&r.usage.some(u=>u.date===at.slice(0,10))).map(at=>at.slice(0,10)))].sort();
export const cloudCoverage=(reports,refills=[])=>reports.map(r=>({source:'cloud-chat-self-report',evidenceStatus:'reported',sessionId:r.session_id,project:r.project,observedAt:r.observed_at,historyFrom:r.first_timestamp,historyUntil:r.last_timestamp,usageGranularity:'utc-day',activityGranularity:'15-minutes',uncertainRefillDays:splitDays(r,refills),incomplete:!r.began_at||r.first_timestamp.slice(0,10)>r.began_at.slice(0,10)}));

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const args=process.argv.slice(2),value=n=>args.includes(n)?args[args.indexOf(n)+1]:undefined;
 if(args[0]!=='record')throw new Error('Usage: claude-cloud.mjs record [--at UTC] [--began UTC] [--replace] [--dir folder] < report.json');
 let text='';for await(const c of process.stdin)text+=c;
 const report=normalizeCloudReport(JSON.parse(text),{observedAt:value('--at'),beganAt:value('--began'),replaces:args.includes('--replace')});
 const added=await recordCloudReport(value('--dir')??fileURLToPath(new URL('../data/claude',import.meta.url)),report);
 console.log((added?'Saved ':'Already saved ')+report.id);
}
