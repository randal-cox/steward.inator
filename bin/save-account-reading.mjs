import {readFile,appendFile,writeFile,rename} from 'node:fs/promises';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';

const lines=text=>text.split('\n').filter(x=>x.trim()).map(JSON.parse);
const iso=seconds=>new Date(seconds*1000).toISOString();
const refillTypes=['early-refill','early-refill-confirmation','scheduled-refill','user-requested-reset'];

export function deriveAccountReading({raw,at,state,observations,events,policies,id='usage-'+randomUUID()}) {
  const bucket=raw.rateLimitsByLimitId?.codex ?? raw.rateLimits;
  const window=bucket?.primary,credit=bucket?.credits?.balance,banked=raw.rateLimitResetCredits;
  if(!window||!Number.isFinite(window.usedPercent)||window.usedPercent<0||window.usedPercent>100||!Number.isFinite(window.windowDurationMins)||window.windowDurationMins<=0||!Number.isFinite(window.resetsAt)||!bucket.planType||credit==null||!Number.isFinite(Number(credit))||!Number.isInteger(banked?.availableCount)||banked.availableCount<0)throw new Error('Codex returned an incomplete balance.');
  const previous=observations.at(-1);
  if(previous?.raw_reading?.accountId && raw.accountId!==previous.raw_reading.accountId)throw new Error('Codex is signed into a different account from these records.');
  const conversion=policies.filter(p=>p.event_type==='credit-conversion'&&p.status==='active').at(-1);
  if(!conversion||!(conversion.credits>0)||!(conversion.usd>0))throw new Error('Credit conversion policy is missing.');
  const resetsAt=iso(window.resetsAt),anchor=iso(window.resetsAt-window.windowDurationMins*60);
  const sameTier=state.plan.type===bucket.planType;
  const planLabel=sameTier?state.plan.label:bucket.planType;
  const expirations=banked.credits?.filter(c=>c.expiresAt!=null).map(c=>c.expiresAt)||[];
  const observation={id,observed_at:at,observed_at_precision:'account-read-completed',display_timezone:state.display_timezone||'UTC',source:'codex-app-server',plan_type:bucket.planType,plan_label:planLabel,included_used_percent:window.usedPercent,included_remaining_percent:100-window.usedPercent,window_duration_minutes:window.windowDurationMins,resets_at:resetsAt,purchased_credit_balance:Number(credit),purchased_credit_usd:Number(credit)*conversion.usd/conversion.credits,banked_full_resets:banked.availableCount,banked_reset_expires_at:expirations.length?iso(Math.min(...expirations)):null,evidence_status:'machine-observed',raw_reading:raw};
  const next=structuredClone(state),added=[];
  next.updated_at=at;
  next.plan={...state.plan,type:bucket.planType,label:planLabel};
  next.included_usage={...state.included_usage,used_percent:window.usedPercent,remaining_percent:100-window.usedPercent,window_duration_minutes:window.windowDurationMins,resets_at:resetsAt};
  next.purchased_credits={...state.purchased_credits,balance:observation.purchased_credit_balance,usd:observation.purchased_credit_usd,conversion:{credits:conversion.credits,usd:conversion.usd}};
  next.banked_resets={...state.banked_resets,available_count:banked.availableCount,expires_at:observation.banked_reset_expires_at};
  let note='Live balance check. Active work duration is unknown.';
  if(!sameTier){
    next.plan.baseline_began_at=at;
    next.included_usage={...next.included_usage,cycle_began_at:anchor,cycle_status:'unconfirmed-tier-baseline'};
    delete next.included_usage.pending_cycle_began_at;delete next.included_usage.accepted_resets_at;
    note='Plan changed; a new tier baseline is required.';
  }else if(resetsAt!==state.included_usage.resets_at){
    const priorReset=state.included_usage.accepted_resets_at||state.included_usage.resets_at;
    const existing=events.find(e=>e.status==='apparent'&&e.new_reset_at===resetsAt&&refillTypes.includes(e.event_type));
    if(!existing){
      added.push({id:'allowance-apparent-'+randomUUID(),occurred_at:anchor,occurred_at_precision:'account-reset-anchor',event_type:Date.parse(anchor)>=Date.parse(priorReset)-60000?'scheduled-refill':'early-refill',status:'apparent',source:'single-account-reading',new_reset_at:resetsAt,interrupted_used_percent:previous?.included_used_percent??null,interrupted_used_percent_is_lower_bound:true,observation_ids:[previous?.id,id].filter(Boolean),notes:'Changed reset anchor; prior final consumption is unknown. Awaiting policy confirmation.'});
    }
    next.included_usage.cycle_status='apparent-refill';next.included_usage.pending_cycle_began_at=anchor;next.included_usage.accepted_resets_at=priorReset;
    note='Apparent refill. Accepted baseline retained pending confirmation; no cross-boundary burn is calculated.';
  }else if(state.included_usage.cycle_status?.startsWith('apparent')){
    const pending=events.find(e=>e.status==='apparent'&&e.new_reset_at===resetsAt&&refillTypes.includes(e.event_type));
    const first=pending&&observations.find(o=>pending.observation_ids?.includes(o.id)&&o.resets_at===resetsAt);
    const consistent=previous?.resets_at===resetsAt&&window.usedPercent>=previous.included_used_percent;
    const normalInterval=first&&Date.parse(at)-Date.parse(first.observed_at)>=8*3600000;
    const consumedAfterZero=first?.included_used_percent===0&&window.usedPercent>0;
    if(pending&&consistent&&(normalInterval||consumedAfterZero)){
      added.push({...pending,id:'allowance-confirmed-'+randomUUID(),status:'confirmed',source:consumedAfterZero?'post-zero-consumption':'normal-interval-consistent-account-readings',observation_ids:[first.id,id],notes:'Confirmed under monitoring policy. Interrupted prior cycle remains excluded from completed-week underuse comparisons.'});
      next.included_usage.cycle_began_at=anchor;next.included_usage.cycle_status='confirmed-'+pending.event_type;
      delete next.included_usage.pending_cycle_began_at;delete next.included_usage.accepted_resets_at;
      note='Refill confirmed by consistent account readings under monitoring policy.';
    }else note='Refill remains provisional; repeated short-interval checks do not confirm it.';
  }else if(previous?.resets_at===resetsAt&&window.usedPercent<previous.included_used_percent){
    added.push({id:'allowance-conflict-'+randomUUID(),occurred_at:at,event_type:'source-conflict',status:'apparent',source:'account-reading',observation_ids:[previous.id,id],notes:'Usage decreased without a changed reset anchor. No reset inferred.'});
    next.included_usage.cycle_status='source-conflict';note='Usage decreased with an unchanged reset anchor; needs review.';
  }
  observation.notes=note;
  next.derived_from=[...new Set([id,...added.map(e=>e.id),conversion.id,...(state.derived_from||[])])];
  return {observation,events:added,state:next};
}

export async function saveAccountReading(base,raw,at=new Date().toISOString()) {
  const read=async name=>readFile(join(base,name),'utf8');
  const [stateText,observationsText,eventsText,policiesText]=await Promise.all(['state/current.json','data/usage-observations.jsonl','data/allowance-events.jsonl','data/policy-events.jsonl'].map(read));
  const state=JSON.parse(stateText);
  if(Date.parse(state.updated_at)>Date.parse(at))return {superseded:true};
  const result=deriveAccountReading({raw,at,state,observations:lines(observationsText),events:lines(eventsText),policies:lines(policiesText)});
  await appendFile(join(base,'data/usage-observations.jsonl'),JSON.stringify(result.observation)+'\n',{flush:true});
  for(const event of result.events)await appendFile(join(base,'data/allowance-events.jsonl'),JSON.stringify(event)+'\n',{flush:true});
  const destination=join(base,'state/current.json'),temporary=destination+'.'+randomUUID()+'.tmp';
  await writeFile(temporary,JSON.stringify(result.state,null,2)+'\n');await rename(temporary,destination);
  const persisted=JSON.parse(await read('state/current.json'));
  if(persisted.updated_at!==at||!persisted.derived_from.includes(result.observation.id))throw new Error('Balance was read but could not be saved.');
  return {observationId:result.observation.id};
}
