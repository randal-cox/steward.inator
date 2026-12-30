import {activitySnapshot,combineActivity} from './provider-activity.mjs';
import {allowanceForecast} from './allowance-forecast.mjs';
// Deterministic synthetic activity relative to a supplied clock. No account reads.
import {DEFAULT_SETTINGS} from './steward-settings.mjs';
export function demoData(now=new Date()){
 const at=now.toISOString(),day=86400000;
 const iso=n=>new Date(now.getTime()+n*day).toISOString();
 const projects=['Atlas','Orchard','Signal'];
 const settings={revision:1,value:structuredClone(DEFAULT_SETTINGS)};
 const state={schema_version:1,updated_at:at,display_timezone:'UTC',plan:{type:'demo',label:'Synthetic weekly plan',baseline_began_at:iso(-60)},included_usage:{used_percent:72,remaining_percent:28,window_duration_minutes:10080,resets_at:iso(4),cycle_status:'confirmed-scheduled-refill',cycle_began_at:iso(-3)},purchased_credits:{balance:0,usd:0},banked_resets:{available_count:1},derived_from:['demo-observation']};
 const starts=[-31,-24,-21,-14,-7,-3];
 const events=starts.map((n,i)=>({id:'demo-refill-'+i,occurred_at:iso(n),event_type:i===2?'user-requested-reset':i===5?'early-refill':'scheduled-refill',status:'confirmed',interrupted_used_percent:[null,82,100,45,91,62][i],interrupted_used_percent_is_lower_bound:i===3,occurred_at_precision:'synthetic',new_reset_at:iso(n+7)}));
 const assessment={observationId:'demo-observation',observedAt:at,remainingPercent:28,credits:0,creditUsd:0,bankedResets:1,resetsAt:iso(4)};
 const fit={schema_version:1,assessment_id:'demo-assessment',assessed_at:at,based_on_observation_at:at,plan_type:'demo',plan_label:'Synthetic weekly plan',verdict:'review',headline:'Review capacity',summary:'Synthetic example: usage is front-loaded.',recommendation:'Compare upcoming work with remaining capacity.',confidence:'illustrative',rationale:['This example contains synthetic evidence only.'],derived_from:['demo-observation']};
 const engagement={data:{},today:at.slice(0,10),snapshotMinute:now.getUTCHours()*60+now.getUTCMinutes(),observedAt:at,unavailableHistories:0};
 for(let n=-42;n<=0;n++){const date=iso(n).slice(0,10);const weekend=[0,6].includes(new Date(date+'T12:00:00Z').getUTCDay());engagement.data[date]=Array.from({length:weekend?9:20+(n+42)%9},(_,i)=>540+i*13).filter(min=>n<0||min<=engagement.snapshotMinute);}
 const conversation={projects:projects.map((name,i)=>({id:'demo-project-'+i,name,myWords:12000/(i+1)|0,yourWords:32000/(i+1)|0,chatCount:3-i,folderBytes:12000000/(i+1),folderStatus:'complete',sourceBytes:2000000/(i+1),sourceStatus:'complete',activeDays:30-i*6,unavailableChats:0,folderMeasuredAt:at,sourceMeasuredAt:at})),sizesPending:false};
 const periods=starts.map((n,i)=>({id:events[i].id,since:iso(n),until:i+1<starts.length?iso(starts[i+1]):at,current:i===starts.length-1,kind:events[i].event_type,efficiency:{percent:i+1<starts.length?events[i+1].interrupted_used_percent:72,lowerBound:i+1<starts.length?events[i+1].interrupted_used_percent_is_lower_bound:false,current:i===starts.length-1}})).reverse();
 const reports=periods.map((p,j)=>({since:p.since,until:p.until,rateVersion:'synthetic',coverage:{missing:0,unreadable:0,invalidLines:0,missingBaseline:0},rows:projects.map((name,i)=>({name,estimate:{credits:(i+1)*(j+2)*120,unpricedTokens:0},freshInput:100000*(i+1),automaticReviewInput:0,automaticReviewCachedInput:0,cached_input_tokens:2000000,output_tokens:50000,automaticReviewOutput:0})).sort((a,b)=>b.estimate.credits-a.estimate.credits)}));
 for(const r of reports){const total=r.rows.reduce((n,p)=>n+p.estimate.credits,0);r.rows.forEach(p=>p.estimatedShare=p.estimate.credits/total);}
 const timeline=periods.map((p,i)=>({...p,through:reports[i].until,costs:Object.fromEntries(reports[i].rows.map(r=>[r.name,r.estimate.credits]))}));
 const snapshot={refreshedAt:at,settings,timeZone:'UTC',threads:projects.map((project,i)=>({id:['11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222','33333333-3333-4333-8333-333333333333'][i],project,title:'thread '+(i+1),number:i+1,context:{used:[85000,72000,32000][i],limit:100000}})),refills:{state,events,assessment,pace:{status:'unavailable'},planFit:{status:'current',assessment:fit}},engagement,conversation};
 const other={...engagement,data:Object.fromEntries(Object.entries(engagement.data).map(([d,minutes])=>[d,minutes.filter((_,i)=>i%2===0).map(n=>Math.min(1439,n+60))]))};
 snapshot.activityHours=combineActivity(activitySnapshot({provider:'codex',timeZone:'UTC',engagement}),activitySnapshot({provider:'claude',timeZone:'UTC',engagement:other}),now);
 snapshot.swarm={status:"ready",paused:false,issues:[],claims:[],items:[{id:"demo-mail-one",from:"planner",to:"reviewer",subject:"Review the chart",createdAt:iso(-.1),state:"read",wakeAttempts:1},{id:"demo-mail-two",from:"reviewer",to:"planner",subject:"Choose the next task",createdAt:iso(-.05),state:"waiting-on-human",wakeAttempts:1}]};
 snapshot.refills.forecast=allowanceForecast({readings:[{at:iso(-1),usedPercent:50},{at,usedPercent:72}],cycleBeganAt:iso(-3),resetsAt:iso(4),now});
 return {snapshot,configuration:{...settings,sections:[{id:'threads',name:'Projects',projectIds:projects.map((_,i)=>'demo-project-'+i)}],projects:projects.map((name,i)=>({id:'demo-project-'+i,name,roots:[]})),timeZone:'UTC',capabilities:{directMessaging:false,compact:false,codexTheme:false}},tokens:since=>{const period=periods.find(p=>p.since===since)||periods[0],index=periods.indexOf(period);return {periods,period,report:reports[index],timeline};}};
}
