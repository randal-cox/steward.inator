// Claude's weekly run-out estimate, using the shared forecast for one accepted
// allowance window, plus an optional goal to use the allowance up by a chosen time.
import {allowanceForecast} from '../bin/allowance-forecast.mjs';
import {windowHistory,weekly} from './claude-allowance.mjs';

export function claudeForecast(observations,events=[],now=new Date()){
 const c=windowHistory(observations,weekly,events,now).current;if(!c)return {status:'unavailable'};
 // The provider can wobble by one whole percent; the shared rule rejects any drop.
 const readings=[];for(const r of c.readings)if(r.used>=(readings.at(-1)?.usedPercent??0))readings.push({at:new Date(r.at).toISOString(),usedPercent:r.used});
 // A window opens at zero, except when a reset was only noticed at its first reading,
 // or when the plan changed: the earlier use was measured against another allowance.
 return allowanceForecast({readings,cycleBeganAt:new Date(c.began).toISOString(),resetsAt:new Date(c.last.reset).toISOString(),baselineKnown:!c.planChanged&&c.began<c.readings[0].at,now,maxAgeHours:6});
}

// A goal set before a reset was for the allowance that reset replaced.
export function useUpGoal(observations,events=[],now=new Date()){
 const c=windowHistory(observations,weekly,events,now).current,f=claudeForecast(observations,events,now),at=+new Date(now);
 if(!c||!['runs-out','lasts'].includes(f.status))return null;
 const goal=events.filter(e=>e.event_type==='use-up-goal'&&Date.parse(e.goal_at)>at&&Date.parse(e.goal_at)<=c.last.reset&&Date.parse(e.recorded_at)>=c.began).at(-1);if(!goal)return null;
 const due=Date.parse(goal.goal_at),by=x=>x?.runsOutAt!=null&&Date.parse(x.runsOutAt)<=due;
 return {at:new Date(due).toISOString(),neededPercentPerHour:(100-f.usedPercent)/((due-Date.parse(f.observedAt))/3600000),status:by(f)?'on-pace':by(f.recent)?'close':'behind'};
}
