// Claude allowance windows from saved readings. This file never contacts an
// account: a Claude session supplies the payload of its read-only usage tool.
//   node adapters/claude-allowance.mjs record [--session <chat id>] < payload.json
import {readFile,appendFile,mkdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {dirname,join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

export const weekly='weekly_all_models',short='five_hour';
const minutes=60000,tolerance=2*minutes;
const iso=x=>Number.isFinite(Date.parse(x))?new Date(x).toISOString():null;
const percent=x=>Number.isFinite(x)&&x>=0&&x<=100?x:null;
const windowId=label=>/^5-hour/i.test(label)?short:label.toLowerCase().replace(/\blimit\b/g,'').replace(/[^a-z0-9]+/g,'_').replace(/^_|_$/g,'');
const duration=label=>/^5-hour/i.test(label)?300:/^weekly/i.test(label)?10080:null;

export function normalizeUsage(payload,{at=new Date().toISOString(),session=null}={}){
 const observedAt=iso(at),plan=payload?.plan;
 if(!plan||!observedAt)throw new TypeError('Expected a usage payload and observation time.');
 const readable=plan.status==='ok'&&Array.isArray(plan.windows);
 const c=payload.context,hasContext=session&&c?.status==='ok'&&c.contextWindow>0;
 const record={observed_at:observedAt,provider:'claude',source:'claude-desktop-usage-tool',evidence_status:readable?'machine-observed':'unreadable',plan_type:readable&&typeof plan.plan==='string'?plan.plan.toLowerCase():null,
  windows:readable?plan.windows.map(w=>({window_id:windowId(String(w.label)),label:String(w.label),duration_minutes:duration(String(w.label)),used_percent:percent(w.percentUsed),resets_at:iso(w.resetsAt)})):[],
  extra_usage_enabled:typeof plan.extraUsage?.enabled==='boolean'?plan.extraUsage.enabled:null,
  context:hasContext?{session_id:session,used_tokens:Number.isFinite(c.tokensUsed)?c.tokensUsed:null,limit_tokens:c.contextWindow}:null};
 return {id:'claude-obs-'+createHash('sha256').update(JSON.stringify(record)).digest('hex').slice(0,16),...record};
}

const lines=path=>readFile(path,'utf8').then(s=>s.split('\n').filter(x=>x.trim()).map(x=>JSON.parse(x))).catch(e=>{if(e.code==='ENOENT')return [];throw e;});
export const readAllowance=async dir=>({observations:await lines(join(dir,'usage-observations.jsonl')),events:await lines(join(dir,'allowance-events.jsonl'))});
export async function recordObservation(dir,observation){
 const path=join(dir,'usage-observations.jsonl');
 if((await lines(path)).some(o=>o.id===observation.id))return false;
 await mkdir(dirname(path),{recursive:true});await appendFile(path,JSON.stringify(observation)+'\n',{mode:0o600});return true;
}

// Reads one window's history into cycles. A changed reset time or a drop in use
// starts a cycle; a second consistent reading confirms it. Percentages from two
// plans are not comparable, so a plan change starts a new run of readings inside
// the cycle. It is never a refill by itself, and only one plan's readings confirm.
export function windowHistory(observations,id,userEvents=[],now=new Date()){
 const readings=observations.flatMap(o=>{const w=o.windows?.find(w=>w.window_id===id);
  return w&&w.used_percent!==null&&w.resets_at&&Date.parse(o.observed_at)<=+new Date(now)+minutes?[{id:o.id,at:Date.parse(o.observed_at),plan:o.plan_type,used:w.used_percent,reset:Date.parse(w.resets_at),label:w.label??id,duration:w.duration_minutes??(id===short?300:/^weekly/.test(id)?10080:null)}]:[];
 }).sort((a,b)=>a.at-b.at);
 const cycles=[];
 const settled=c=>c.runs.some(run=>run.length>1)||c.kind==='user-requested-reset';
 for(const r of readings){
  const cycle=cycles.at(-1),last=cycle?.readings.at(-1),planChanged=!!last&&last.plan!==r.plan;
  if(last&&Math.abs(r.reset-last.reset)<=tolerance&&r.used>=last.used-1&&!planChanged){cycle.readings.push(r);cycle.runs.at(-1).push(r);continue;}
  const scheduled=last&&last.reset<=r.at,redeemed=last&&!scheduled&&userEvents.find(e=>e.event_type==='user-requested-reset'&&Date.parse(e.occurred_at)>=last.at&&Date.parse(e.occurred_at)<=r.at);
  if(planChanged&&!scheduled&&!redeemed&&Math.abs(r.reset-last.reset)<=tolerance){cycle.readings.push(r);cycle.runs.push([r]);continue;}
  const kind=!last?'provider-window':scheduled?'scheduled-refill':redeemed?'user-requested-reset':planChanged?'plan-change':'early-refill';
  const sameReset=last&&Math.abs(r.reset-last.reset)<=tolerance;
  const occurred=!last?null:scheduled?last.reset:redeemed?Date.parse(redeemed.occurred_at):r.at;
  cycles.push({kind,occurred,began:sameReset?occurred:r.duration?r.reset-r.duration*minutes:occurred??r.at,previous:last??null,readings:[r],runs:[[r]]});
 }
 const events=cycles.filter(c=>c.previous).map(c=>({id:'derived-'+id+'-'+c.readings[0].id,occurred_at:new Date(c.began===c.occurred||c.kind!=='scheduled-refill'?c.occurred:c.began).toISOString(),event_type:c.kind,status:settled(c)?'confirmed':'apparent',
  interrupted_used_percent:c.previous.used,interrupted_used_percent_is_lower_bound:c.previous.used<100,occurred_at_precision:c.kind==='early-refill'?'between-readings':c.kind==='user-requested-reset'?'user-reported':'provider-reset-time',new_reset_at:new Date(c.readings[0].reset).toISOString(),derived_from:[c.previous.id,c.readings[0].id]}));
 const current=cycles.at(-1);
 return {readings,events,first:cycles[0]??null,current:current?{...current,readings:current.runs.at(-1),planChanged:current.runs.length>1||current.kind==='plan-change',confirmed:settled(current),last:current.readings.at(-1)}:null};
}

// Quiet unless this window would stop work before it resets.
export function wallCheck(history,now=Date.now()){
 const c=history.current;if(!c)return {status:'unavailable'};
 const r=c.last,at=+new Date(now),base={label:r.label,usedPercent:r.used,resetsAt:new Date(r.reset).toISOString(),observedAt:new Date(r.at).toISOString()};
 if(at>=r.reset)return {...base,status:'reset-due'};
 if(r.used>=100)return {...base,status:'blocked',wallAt:base.observedAt};
 const span=30*minutes,earlier=c.readings.filter(x=>x.at<r.at),recent=earlier.filter(x=>r.at-x.at<=span*2)[0]??earlier.at(-1);
 // Under five minutes, whole-percent rounding swamps the rate.
 const rates=[!c.planChanged&&r.at-c.began>=15*minutes?r.used/(r.at-c.began):0,recent&&r.at-recent.at>=5*minutes?(r.used-recent.used)/(r.at-recent.at):0];
 const rate=Math.max(...rates),wall=rate>0?r.at+(100-r.used)/rate:Infinity;
 return r.used>=50&&wall<r.reset?{...base,status:'wall-ahead',wallAt:new Date(wall).toISOString()}:{...base,status:'clear'};
}

// The weekly window in the shape the shared refill views already read.
export function weeklyState(observations,userEvents,now=new Date()){
 const h=windowHistory(observations,weekly,userEvents,now);if(!h.current)return null;
 const {last,confirmed,kind,began}=h.current;
 const flat=h.readings.map(r=>({id:r.id,observed_at:new Date(r.at).toISOString(),plan_type:r.plan,included_used_percent:r.used,included_remaining_percent:100-r.used,window_duration_minutes:10080,resets_at:new Date(r.reset).toISOString(),purchased_credit_balance:null,purchased_credit_usd:null,banked_full_resets:null}));
 // The charts draw a finished cycle only if they know when it began.
 const start=h.first.readings[0],opening=h.events.length?[{id:'derived-'+weekly+'-start-'+start.id,occurred_at:new Date(h.first.began).toISOString(),event_type:'scheduled-refill',status:'confirmed',occurred_at_precision:'provider-reset-time',new_reset_at:new Date(start.reset).toISOString(),derived_from:[start.id]}]:[];
 return {history:h,flat,events:[...opening,...h.events],state:{schema_version:1,provider:'claude',updated_at:new Date(last.at).toISOString(),plan:{type:last.plan,label:last.plan?'Claude '+last.plan[0].toUpperCase()+last.plan.slice(1):'Claude'},
  included_usage:{used_percent:last.used,remaining_percent:100-last.used,window_duration_minutes:10080,resets_at:new Date(last.reset).toISOString(),cycle_status:(confirmed?'confirmed-':'apparent-')+kind,cycle_began_at:new Date(began).toISOString()},
  purchased_credits:{balance:null,usd:null},banked_resets:{available_count:null},derived_from:[last.id]}};
}

export function contextLimits(observations){
 const limits=new Map();
 for(const o of [...observations].sort((a,b)=>a.observed_at.localeCompare(b.observed_at)))if(o.context?.limit_tokens>0)limits.set(o.context.session_id,o.context.limit_tokens);
 return limits;
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const args=process.argv.slice(2),value=name=>args.includes(name)?args[args.indexOf(name)+1]:undefined;
 if(args[0]!=='record')throw Error('Use: record [--session <chat id>] [--dir <folder>] [--at <UTC time>] < payload.json');
 let text='';for await(const chunk of process.stdin){text+=chunk;if(text.length>1048576)throw Error('Payload exceeds 1 MiB.');}
 const dir=value('--dir')??fileURLToPath(new URL('../data/claude/',import.meta.url));
 const observation=normalizeUsage(JSON.parse(text),{at:value('--at'),session:value('--session')??null});
 console.log((await recordObservation(dir,observation)?'Saved ':'Already saved ')+observation.id);
}
