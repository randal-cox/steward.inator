import {readFile,mkdir,writeFile,rename} from 'node:fs/promises';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {tokenReport} from './token-usage.mjs';
import {priceReport,rateVersion} from './token-cost.mjs';
export function refillPeriods(events,state,now=new Date().toISOString()){
 const starts=new Map();
 for(const e of events){
  if(!e.status?.startsWith('confirmed')||!['early-refill','early-refill-confirmation','scheduled-refill','user-requested-reset'].includes(e.event_type)||!Number.isFinite(Date.parse(e.occurred_at)))continue;
  starts.set(new Date(e.occurred_at).toISOString(),{id:e.id,since:new Date(e.occurred_at).toISOString(),kind:e.event_type,precision:e.occurred_at_precision,endedPrevious:e});
 }
 if(!state.included_usage.cycle_began_at)return [];
 const current=new Date(state.included_usage.cycle_began_at).toISOString();
 if(!starts.has(current))starts.set(current,{id:'accepted-current',since:current,kind:state.included_usage.cycle_status,precision:'accepted-anchor'});
 const ordered=[...starts.values()].filter(p=>p.since<=current&&p.since<now).sort((a,b)=>a.since.localeCompare(b.since));
 return ordered.map((p,i)=>{
  const currentPeriod=p.since===current,next=ordered[i+1]?.endedPrevious;
  const pending=state.included_usage.cycle_status?.startsWith('apparent');
  const percent=currentPeriod?(pending?null:state.included_usage.used_percent):next?.interrupted_used_percent;
  const efficiency={percent:Number.isFinite(percent)?percent:null,lowerBound:!currentPeriod&&next?.interrupted_used_percent_is_lower_bound===true,current:currentPeriod,asOf:currentPeriod?state.updated_at:ordered[i+1]?.since,evidenceId:currentPeriod?state.derived_from?.[0]:next?.id};
  const {endedPrevious,...period}=p;
  return {...period,until:ordered[i+1]?.since??now,current:currentPeriod,efficiency};
 }).reverse();
}
export async function loadRefillPeriods(base,now=new Date().toISOString()){
 const [ledger,state]=await Promise.all([readFile(join(base,'data/allowance-events.jsonl'),'utf8'),readFile(join(base,'state/current.json'),'utf8').then(JSON.parse)]);
 return refillPeriods(ledger.trim().split('\n').filter(Boolean).map(JSON.parse),state,now);
}
export function reportFile(base,period){
 const key=period.since.replaceAll(/[^0-9]/g,'')+'-'+period.until.replaceAll(/[^0-9]/g,'');
 return join(base,'output/refill-tokens',period.current?'current.json':key+'.json');
}
async function cached(base,period,{fresh=false,now=new Date().toISOString()}={}){
 try{
  const saved=JSON.parse(await readFile(reportFile(base,period),'utf8'));
  if(saved.since!==period.since||saved.rateVersion!==rateVersion||(!period.current&&saved.until!==period.until))return null;
  if(fresh&&period.current&&Date.parse(now)-Date.parse(saved.until)>=300000)return null;
  return saved;
 }catch{return null;}
}
async function save(base,period,report){
 const file=reportFile(base,period),tmp=file+'.'+randomUUID()+'.tmp';
 await mkdir(join(base,'output/refill-tokens'),{recursive:true});
 await writeFile(tmp,JSON.stringify(report)+'\n');await rename(tmp,file);
}
export async function precomputeRefillReports(base,{read=tokenReport,now=new Date().toISOString()}={}){
 const periods=await loadRefillPeriods(base,now),missing=[];
 for(const p of periods)if(!await cached(base,p,{fresh:true,now}))missing.push(p);
 if(!missing.length)return {computed:0,total:periods.length};
 // One history scan distributes counter deltas into all missing refill intervals.
 const reports=await read({periods:missing});
 for(let i=0;i<reports.length;i++)await save(base,missing[i],priceReport(reports[i]));
 return {computed:reports.length,total:periods.length};
}
export function createRefillTokenReader(base,{read=tokenReport,now=()=>new Date().toISOString()}={}){
 const pending=new Map();let queue=Promise.resolve();
 return async function(selected){
  const periods=await loadRefillPeriods(base,now());
  const period=selected?periods.find(p=>p.since===selected):periods.find(p=>p.current);
  if(!period)throw new Error('Choose an available refill period.');
  let report=await cached(base,period);
  if(!report){
   const key=reportFile(base,period)+period.since;
   if(!pending.has(key)){
    const task=queue.catch(()=>{}).then(async()=>{
     const result=priceReport(await read({since:period.since,until:period.until}));
     await save(base,period,result);return result;
    });
    pending.set(key,task);queue=task;task.finally(()=>pending.delete(key)).catch(()=>{});
   }
   report=await pending.get(key);
  }
  const timeline=await Promise.all(periods.map(async p=>{
   const snapshot=p.since===period.since?report:await cached(base,p);
   return {...p,through:snapshot?.until??null,costs:snapshot?Object.fromEntries(snapshot.rows.map(r=>[r.name,r.estimate.credits])):null};
  }));
  return {periods,period,report,timeline};
 };
}
