// Shapes Claude evidence for the shared dashboard. It reuses the shared
// calculations and adds nothing to the page's own contract.
import {join} from 'node:path';
import {localParts,engagementStart,monitoringAssessment,refillPace,planFitStatus} from '../bin/dashboard-data.mjs';
import {refillPeriods} from '../bin/refill-token-report.mjs';
import {selectThreads,resolvedTimeZone} from '../bin/steward-settings.mjs';
import {summarizeClaude,claudeTokenRows,claudeCoverage,projectPath,projectLabels} from './claude-code.mjs';
import {rateSource,rateVersion} from './claude-cost.mjs';
import {claudeForecast} from './claude-forecast.mjs';
import {weekly,weeklyState,windowHistory,wallCheck,contextLimits} from './claude-allowance.mjs';

export function claudeInventory(records){
 const paths=[...new Set(Object.values(records.sessions).filter(s=>s.cwd&&!s.orphan).map(s=>projectPath(s.cwd)))].sort(),names=projectLabels(records);
 return {projects:paths.map(id=>({id,name:names.get(id)})),roots:paths.filter(id=>!id.startsWith('cloud:')).map(id=>({project_id:id,path:id}))};
}
export function inScope(settings){
 const {kind,roots,extraProjectIds}=settings.scope;
 if(kind!=='folders')return ()=>true;
 return id=>extraProjectIds.includes(id)||roots.some(r=>id===r||id.startsWith(r.replace(/\/$/,'')+'/'));
}

export function claudeDashboard(records,{observations=[],events=[],planFit=null},settingsRecord,now=new Date()){
 const settings=settingsRecord.value,timeZone=resolvedTimeZone(settings),include=inScope(settings);
 const summary=summarizeClaude(records,{now,timeZone,include}),limits=contextLimits(observations);
 const inventory=claudeInventory(records);
 const rows=summary.threads.map(t=>({id:t.id,cwd:t.projectId,projectId:t.projectId,title:t.title??'Untitled chat',archived:0,is_pinned:0,updated:Date.parse(t.updatedAt)||0,created:Date.parse(t.createdAt)||0,reading:t.contextReading}));
 const threads=selectThreads(rows,inventory,settings).map(t=>{const limit=limits.get(t.id);
  return {id:t.id,project:t.project,title:t.title,number:t.number,context:limit&&t.reading?{...t.reading,limit}:null,contextTokens:t.reading?.used??null};});
 const {day:today,minute:snapshotMinute}=localParts(now,timeZone),startDay=engagementStart(now,timeZone),data={};
 for(let at=Date.parse(startDay+'T12:00:00Z');at<=Date.parse(today+'T12:00:00Z');at+=86400000)data[new Date(at).toISOString().slice(0,10)]=[];
 for(const e of summary.engagement.events){const {day,minute}=localParts(e.at,timeZone);data[day]?.push(minute);}
 for(const day of Object.values(data))day.sort((a,b)=>a-b);
 const allowance=weeklyState(observations,events,now);
 const refills=allowance?{state:allowance.state,events:allowance.events,assessment:monitoringAssessment(allowance.state,allowance.flat),pace:allowance.history.current.planChanged?{status:'unavailable',resetsAt:allowance.state.included_usage.resets_at}:refillPace(allowance.state,allowance.flat,+now),forecast:claudeForecast(observations,events,now),planFit:planFitStatus(planFit,allowance.state,+now)}
  :{state:{updated_at:null,plan:{type:null},included_usage:{},banked_resets:{available_count:null},derived_from:[]},events:[],assessment:null,pace:{status:'unavailable'},forecast:{status:'unavailable'},planFit:{status:'unavailable',assessment:null}};
 return {provider:'claude',refreshedAt:new Date(now).toISOString(),settings:settingsRecord,timeZone,threads,refills,
  engagement:{data,today,startDay,snapshotMinute,observedAt:new Date(now).toISOString(),unavailableHistories:summary.coverage.unreadable,projects:'Tracked projects',method:summary.engagement.method},
  // Word counts are numbers, or null when a source does not report them.
  conversation:{projects:summary.conversation.projects,observedAt:new Date(now).toISOString(),sizesPending:false},coverage:summary.coverage};
}

export function claudeTokenReport(records,{observations=[],events=[]},since,now=new Date()){
 const until=new Date(now).toISOString(),allowance=weeklyState(observations,events,now);
 let periods=allowance?refillPeriods(allowance.events,allowance.state,until):[];
 const first=Object.values(records.responses).reduce((a,r)=>!a||r.at<a?r.at:a,null);
 if(!periods.length)periods=[{id:'recorded-history',since:first??new Date(+new Date(now)-1).toISOString(),until,current:true,kind:'recorded-history',precision:'no-allowance-reading',efficiency:{percent:null,lowerBound:false,current:true}}];
 // Work before the first known window still belongs somewhere visible.
 else if(first&&first<periods.at(-1).since)periods.push({id:'before-first-reading',since:first,until:periods.at(-1).since,current:false,kind:'scheduled-refill',precision:'no-allowance-reading',efficiency:{percent:null,lowerBound:false,current:false}});
 const period=since?periods.find(p=>p.since===since):periods.find(p=>p.current);
 if(!period)throw new Error('Choose an available refill period.');
 const coverage=claudeCoverage(records);
 const report=p=>({since:p.since,until:p.until,rateSource,rateVersion,coverage:{missing:0,unreadable:coverage.unreadable,invalidLines:coverage.invalidLines,missingBaseline:0},
  // New input includes cache writes: both are read by the model for the first time.
  rows:claudeTokenRows(records,{since:p.since,until:p.current?undefined:p.until}).map(r=>({...r,freshInput:r.freshInput+r.cacheWriteInput,automaticReviewInput:0,automaticReviewCachedInput:0,automaticReviewOutput:0,estimate:{credits:r.estimate.usd,unpricedTokens:r.estimate.unpricedTokens}}))});
 const reports=new Map(periods.map(p=>[p,report(p)]));
 return {periods,period,report:reports.get(period),timeline:periods.map(p=>({...p,through:reports.get(p).until,costs:Object.fromEntries(reports.get(p).rows.map(r=>[r.name,r.estimate.credits]))}))};
}

// Every other window, most urgent first. The weekly view stays the main one.
export function claudeWindows({observations=[],events=[]},now=new Date()){
 const ids=[...new Set(observations.flatMap(o=>(o.windows??[]).map(w=>w.window_id)))].filter(id=>id!==weekly);
 const order=['blocked','wall-ahead','clear','reset-due','unavailable'];
 return ids.map(id=>({id,...wallCheck(windowHistory(observations,id,events,now),+new Date(now))})).sort((a,b)=>order.indexOf(a.status)-order.indexOf(b.status));
}
export const storePaths=base=>({data:join(base,'data/claude'),state:join(base,'state/claude'),archive:join(base,'state/claude/history.json')});
