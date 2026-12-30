const hour=3600000;
const iso=n=>Number.isFinite(n)?new Date(n).toISOString():null;

// Provider-neutral wall-clock forecast. Callers supply only one accepted cycle.
export function allowanceForecast({readings=[],cycleBeganAt,resetsAt,baselineKnown=false,now=new Date(),maxAgeHours=24}={}) {
  const at=+new Date(now),began=Date.parse(cycleBeganAt),reset=Date.parse(resetsAt);
  const unknown={status:'unavailable'};
  if(!Number.isFinite(at)||!Number.isFinite(began)||!Number.isFinite(reset)||began>=reset||at>=reset)return unknown;
  const points=readings.map(r=>({at:Date.parse(r.at),used:r.usedPercent})).filter(r=>Number.isFinite(r.at)&&r.at>=began&&r.at<=at&&r.at<reset&&Number.isFinite(r.used)&&r.used>=0&&r.used<=100).sort((a,b)=>a.at-b.at);
  if(!points.length)return unknown;
  // Even a stable reset timestamp cannot make a backwards counter comparable.
  for(let i=1;i<points.length;i++)if(points[i].used<points[i-1].used)return unknown;
  const last=points.at(-1);
  if(at-last.at>maxAgeHours*hour)return unknown;
  const base={observedAt:iso(last.at),resetsAt:iso(reset),usedPercent:last.used};
  if(last.used===100)return {...base,status:'used-up'};
  if(baselineKnown&&points[0].at>began)points.unshift({at:began,used:0});
  const prior=points.filter(p=>p.at<last.at);
  const start=prior.filter(p=>last.at-p.at>=24*hour).at(-1)??prior.find(p=>last.at-p.at>=3*hour);
  if(!start)return {...unknown,...base,reason:at-began<3*hour?'short-interval':'insufficient-history'};
  const recent=prior.find(p=>last.at-p.at<=6*hour&&last.at-p.at>=hour);
  const measure=p=>{
    const intervalHours=(last.at-p.at)/hour,burnPoints=last.used-p.used,percentPerHour=burnPoints/intervalHours;
    const exhaust=percentPerHour>0?last.at+(100-last.used)/percentPerHour*hour:Infinity;
    return {from:iso(p.at),until:iso(last.at),intervalHours,burnPoints,percentPerHour,runsOutAt:exhaust<reset?iso(Math.round(exhaust/60000)*60000):null};
  };
  const main=measure(start);
  return {...base,status:main.runsOutAt?'runs-out':'lasts',...main,recent:recent?measure(recent):null};
}

export function codexForecast(state,observations,now=new Date()) {
  const cycle=state?.included_usage;
  if(!cycle?.cycle_status?.startsWith('confirmed'))return {status:'unavailable'};
  return allowanceForecast({cycleBeganAt:cycle.cycle_began_at,resetsAt:cycle.resets_at,baselineKnown:true,now,
    readings:observations.filter(r=>r.plan_type===state.plan.type&&r.resets_at===cycle.resets_at&&r.window_duration_minutes===cycle.window_duration_minutes)
      .map(r=>({at:r.observed_at,usedPercent:r.included_used_percent}))});
}
