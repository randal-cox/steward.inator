import {refillAvailability} from './refill-availability.mjs';
export function dashboardAlerts(snapshot,now=Date.now(),availability=refillAvailability){
 const result=[],refills=snapshot?.refills,state=refills?.state,usage=state?.included_usage;
 const fresh=Number.isFinite(Date.parse(state?.updated_at))&&now-Date.parse(state.updated_at)<=86400000&&Date.parse(state.updated_at)<=now+60000;
 if(fresh){
  const capacity=availability(usage,state.updated_at,now);
  if(usage?.remaining_percent===0)result.push({view:'refills',tone:'danger',text:'No included allowance left'});
  else if(capacity.status==='critical')result.push({view:'refills',tone:'danger',text:capacity.remainingPercent+'% left · '+Math.round(capacity.percent)+'% availability'});
  else if(capacity.status==='limited')result.push({view:'refills',tone:'caution',text:capacity.remainingPercent+'% left · '+Math.round(capacity.percent)+'% availability'});
 }
 const items=snapshot?.swarm?.items??[],waiting=items.filter(m=>m.state==='waiting-on-human'||m.to==='human'&&!m.responded&&m.state!=='handled').sort((a,b)=>b.createdAt.localeCompare(a.createdAt));
 if(waiting.length)result.push({view:'swarm',tone:'caution',text:waiting.length+' waiting for you · '+waiting[0].subject,messageId:waiting[0].id,waiting:true});
 const awaiting=items.filter(m=>m.needsResponse!==false&&!m.responded&&!m.resolved&&m.state!=='handled'&&m.state!=='waiting-on-human'&&Date.parse(m.createdAt)>=now-14*86400000);
 if(awaiting.length>=10)result.push({view:'swarm',tone:'caution',text:awaiting.length+' recent messages without a recorded response'});
 return result;
}
