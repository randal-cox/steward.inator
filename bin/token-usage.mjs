import {readCodexInventory} from './steward-settings.mjs';
import {DatabaseSync} from 'node:sqlite';
import {createReadStream} from 'node:fs';
import {readFile,readdir,stat,mkdir,writeFile} from 'node:fs/promises';
import {createInterface} from 'node:readline';
import {createZstdDecompress} from 'node:zlib';
import {createHash} from 'node:crypto';
import {homedir} from 'node:os';
import {join,basename,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
const fields=['input_tokens','cached_input_tokens','output_tokens','reasoning_output_tokens'];
export function usageDelta(previous,current,last){
 if(!current||!fields.every(k=>Number.isFinite(current[k]??0)))return null;
 const reset=previous&&fields.some(k=>(current[k]??0)<(previous[k]??0));
 const source=reset?last:current;
 if(!source)return null;
 return {reset:!!reset,...Object.fromEntries(fields.map(k=>[k,Math.max(0,(source[k]??0)-(reset?0:(previous?.[k]??0)))]))};
}
const empty=()=>({input_tokens:0,cached_input_tokens:0,output_tokens:0,reasoning_output_tokens:0,usageUpdates:0,computerUseInput:0,computerUseOutput:0,automaticReviewInput:0,automaticReviewOutput:0,automaticReviewCachedInput:0});
export async function tokenReport({periods,since,until=new Date().toISOString(),signal=AbortSignal.timeout(150000),codexDir=process.env.CODEX_HOME||join(homedir(),'.codex')}={}){
 const base=new URL('../',import.meta.url);
 if(periods){if(!periods.length)return [];since=periods.map(p=>p.since).sort()[0];until=periods.map(p=>p.until).sort().at(-1);}
 since??=JSON.parse(await readFile(new URL('state/current.json',base),'utf8')).included_usage.cycle_began_at;
 if(!Number.isFinite(Date.parse(since))||!Number.isFinite(Date.parse(until))||Date.parse(since)>=Date.parse(until))throw new Error('Invalid time interval');
 const names=(await readdir(codexDir)).filter(n=>/^state_\d+\.sqlite$/.test(n)).sort((a,b)=>+b.match(/\d+/)[0]-+a.match(/\d+/)[0]);
 const db=new DatabaseSync(join(codexDir,names[0]),{readOnly:true});
 let threads,projects;
 try{threads=db.prepare('SELECT id,rollout_path,cwd,source,project_id,updated_at,updated_at_ms FROM threads').all();projects=db.prepare('SELECT id,name FROM projects').all();}finally{db.close();}
 const inventory=await readCodexInventory(codexDir);
 const buckets=(periods??[{since,until}]).map(p=>({...p,groups:new Map()}));
 const seen=new Set(),coverage={indexedThreads:threads.length,scanned:0,missing:0,unreadable:0,invalidLines:0,counterResets:0,deduplicated:0,missingBaseline:0};
 for(const t of threads){
  signal.throwIfAborted();
  if((t.updated_at_ms??t.updated_at*1000)<Date.parse(since))continue;
  const projectId=t.project_id??inventory.threads.find(x=>x.id===t.id)?.projectId??inventory.roots.filter(r=>t.cwd===r.path||t.cwd?.startsWith(r.path+'/')).sort((a,b)=>b.path.length-a.path.length)[0]?.project_id;
  const name=projects.find(p=>p.id===projectId)?.name??basename(t.cwd||'Unassigned');
  let path=t.rollout_path;
  try{await stat(path);}catch{path+='.zst';try{await stat(path);}catch{coverage.missing++;continue;}}
  const input=createReadStream(path);let stream=path.endsWith('.zst')?input.pipe(createZstdDecompress()):input;input.on('error',e=>stream.destroy(e));
  let previous=null,model='unknown',computer=false,ownSession=true,turnContext=false;
  try{
   for await(const line of createInterface({input:stream,crlfDelay:Infinity})){
    signal.throwIfAborted();
    // Never parse message prose, prompts, tool arguments, screenshots or reasoning.
    if(!line.includes('"token_count"')&&!line.includes('"turn_context"')&&!line.includes('"session_meta"')&&!line.includes('"McpToolCall"'))continue;
    let r;try{r=JSON.parse(line);}catch{coverage.invalidLines++;continue;}
    const p=r.payload;
    if(r.type==='session_meta'){ownSession=p?.id===t.id;continue;}
    if(r.type==='turn_context'){model=p?.model??'unknown';computer=false;turnContext=true;continue;}
    if(r.type==='event_msg'&&p?.item?.type==='McpToolCall'){
     const i=p.item;if(/cua|computer|skydive/i.test(i.server+' '+i.tool))computer=true;
     continue;
    }
    if(p?.type!=='token_count'||!p.info?.total_token_usage)continue;
    const current=p.info.total_token_usage,delta=usageDelta(previous,current,p.info.last_token_usage);
    const hadPrevious=!!previous;previous=current;
    if(!ownSession||!delta||r.timestamp<since||r.timestamp>=until)continue;
    const bucket=buckets.find(b=>r.timestamp>=b.since&&r.timestamp<b.until);if(!bucket)continue;
    // A cumulative total without an earlier reading can include unknown prior history.
    if(!hadPrevious&&!turnContext){coverage.missingBaseline++;continue;}
    const key=createHash('sha256').update(r.timestamp+'\0'+JSON.stringify(current)).digest('hex');
    if(seen.has(key)){coverage.deduplicated++;continue;}seen.add(key);
    if(!fields.some(k=>delta[k]))continue;
    if(delta.reset)coverage.counterResets++;
    let group=bucket.groups.get(name);if(!group){group={name,...empty(),threads:new Set(),subagentThreads:new Set(),models:new Set(),byModel:{}};bucket.groups.set(name,group);}
    for(const k of fields)group[k]+=delta[k];group.usageUpdates++;
    group.threads.add(t.id);if(t.source?.includes('subagent'))group.subagentThreads.add(t.id);group.models.add(model);
    if(!t.source?.includes('guardian')){const bucket=group.byModel[model]??=empty();for(const k of fields)bucket[k]+=delta[k];}
    if(t.source?.includes('guardian')){group.automaticReviewInput+=delta.input_tokens;group.automaticReviewOutput+=delta.output_tokens;group.automaticReviewCachedInput+=delta.cached_input_tokens;}
    if(computer){group.computerUseInput+=delta.input_tokens;group.computerUseOutput+=delta.output_tokens;}
   }
   coverage.scanned++;
  }catch(error){if(signal.aborted)throw error;coverage.unreadable++;}finally{stream.destroy();input.destroy();}
 }
 const reports=buckets.map(({since,until,groups})=>{
 const rows=[...groups.values()].filter(g=>g.usageUpdates).map(g=>({...g,threads:g.threads.size,subagentThreads:g.subagentThreads.size,models:[...g.models],freshInput:g.input_tokens-g.cached_input_tokens,total:g.input_tokens+g.output_tokens,nonAutomaticReviewTotal:g.input_tokens+g.output_tokens-g.automaticReviewInput-g.automaticReviewOutput})).sort((a,b)=>b.nonAutomaticReviewTotal-a.nonAutomaticReviewTotal);
 return {since,until,coverage,method:'Local cumulative token-counter deltas across all indexed chats and subagents; copied snapshots deduplicated. Project or working-folder grouping. Input includes cached input; reasoning is a subset of output. Computer-use figures are tokens after an observed computer-control tool within its turn, not isolated tool charges. Token volume is not provider allowance cost; external usage absent from local histories is not covered.',rows};
 });
 return periods?reports:reports[0];
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const args=process.argv.slice(2);const report=await tokenReport({since:args.includes('--since')?args[args.indexOf('--since')+1]:undefined});
 await mkdir(new URL('../output/',import.meta.url),{recursive:true});
 await writeFile(new URL('../output/token-usage.json',import.meta.url),JSON.stringify(report,null,2)+'\n');
 const columns=['Rank','Topic','Input','Cached input','Fresh input','Output','Reasoning (in output)','Chats incl. agents','Automatic review input','Automatic review output','Input plus output excluding automatic reviews'];
 const csv=[columns,...report.rows.map((r,i)=>[i+1,r.name,r.input_tokens,r.cached_input_tokens,r.freshInput,r.output_tokens,r.reasoning_output_tokens,r.threads,r.automaticReviewInput,r.automaticReviewOutput,r.nonAutomaticReviewTotal])].map(row=>row.map(v=>'"'+String(v).replaceAll('"','""')+'"').join(',')).join('\n');
 await writeFile(new URL('../output/token-usage.csv',import.meta.url),csv+'\n');
 console.log(JSON.stringify({since:report.since,until:report.until,coverage:report.coverage,top:report.rows.slice(0,12)},null,2));
}
