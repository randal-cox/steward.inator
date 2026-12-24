import {readFile,stat} from 'node:fs/promises';
import {join} from 'node:path';
import {localParts,engagementStart} from './dashboard-data.mjs';
import {activitySnapshot} from './provider-activity.mjs';

// Read the Claude adapter's derived archive, not its source conversations.
// A peer-published activity snapshot takes precedence over this compatibility reader.
export async function readClaudeActivitySource({base,directory,timeZone,now=new Date()}) {
  const config=await readFile(join(directory,'sources.json'),'utf8').then(JSON.parse).catch(e=>{if(e.code==='ENOENT')return {};throw e;});
  const archive=config.claude?.archive??join(base,'state/claude/history.json');
  const cloud=config.claude?.cloudReports??join(base,'data/claude/cloud-usage.jsonl');
  let records,info;
  try{info=await stat(archive);if(!info.isFile()||info.size>64*1024*1024)throw Error('Invalid activity archive');records=JSON.parse(await readFile(archive,'utf8'));}
  catch(e){if(e.code==='ENOENT')return null;throw e;}
  if(records.version!==1||!records.messages||typeof records.messages!=='object')throw Error('Unsupported Claude activity archive');
  const times=Object.values(records.messages).filter(m=>m.role==='user').map(m=>m.at);
  let reported=false,observed=info.mtimeMs;
  try{
    const ci=await stat(cloud);if(!ci.isFile()||ci.size>16*1024*1024)throw Error('Invalid cloud activity archive');
    for(const line of (await readFile(cloud,'utf8')).split('\n').filter(x=>x.trim())){
      const r=JSON.parse(line);
      if(r.provider!=='claude'||r.evidence_status!=='reported'||!Array.isArray(r.human_intervals))continue;
      if(records.sessions?.[r.session_id])continue;
      // Union snapshots: a later partial report must not erase an earlier occupied bin.
      times.push(...r.human_intervals);reported=true;
    }
    observed=Math.max(observed,ci.mtimeMs);
  }catch(e){if(e.code!=='ENOENT')throw e;}
  const today=localParts(now,timeZone).day,cutoff=engagementStart(now,timeZone),data={};
  for(const at of new Set(times))if(Number.isFinite(Date.parse(at))&&Date.parse(at)<=+now){const {day,minute}=localParts(at,timeZone);if(day>=cutoff&&day<=today)(data[day]??=[]).push(minute);}
  const from=Object.keys(data).sort()[0];if(!from)return null;
  for(let n=Date.parse(from+'T12:00:00Z');n<=Date.parse(today+'T12:00:00Z');n+=86400000)data[new Date(n).toISOString().slice(0,10)]??=[];
  return activitySnapshot({provider:'claude',timeZone,engagement:{data,today,observedAt:new Date(Math.min(+now,observed)).toISOString()},coverage:{scope:reported?'local-and-reported-cloud':'local-archive',incomplete:true}});
}
