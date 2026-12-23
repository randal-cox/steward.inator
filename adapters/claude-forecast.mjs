// Estimates when the weekly allowance runs out. A straight line is enough: the
// readings are whole percents and hourly, so a curve would fit rounding noise.
// The main estimate uses up to a full day, because pace differs overnight. The last
// few hours are a second opinion, not the headline.
import {windowHistory,weekly} from './claude-allowance.mjs';
const hour=3600000,iso=n=>new Date(n).toISOString();

export function runOutForecast(observations,events=[],now=new Date()){
 const at=+new Date(now),c=windowHistory(observations,weekly,events,now).current;if(!c)return {status:'unavailable'};
 const last=c.last;if(at>=last.reset||at-last.at>6*hour)return {status:'unavailable'};
 if(last.used>=100)return {status:'used-up',observedAt:iso(last.at),resetsAt:iso(last.reset)};
 // A window opens at zero, except when a reset was only noticed at its first reading.
 const points=[...(c.began<c.readings[0].at?[{at:c.began,used:0}]:[]),...c.readings].filter(p=>p.at<last.at);
 const rate=p=>p&&last.used>p.used?(last.used-p.used)/((last.at-p.at)/hour):0,end=r=>r>0?last.at+(100-last.used)/r*hour:Infinity;
 const start=points.filter(p=>last.at-p.at>=24*hour).at(-1)??points.find(p=>last.at-p.at>=3*hour);if(!start)return {status:'unavailable'};
 const recent=points.find(p=>last.at-p.at<=6*hour&&last.at-p.at>=hour),pace=rate(start),runsOut=end(pace),recentOut=recent?end(rate(recent)):null;
 const out=n=>n===null?null:n<last.reset?iso(Math.round(n/60000)*60000):null;
 const result={status:runsOut<last.reset?'runs-out':'lasts',observedAt:iso(last.at),resetsAt:iso(last.reset),usedPercent:last.used,percentPerHour:pace,runsOutAt:out(runsOut),recentPercentPerHour:recent?rate(recent):null,recentRunsOutAt:out(recentOut),goal:null};
 // A goal set before a reset was for the allowance that reset replaced.
 const goal=events.filter(e=>e.event_type==='use-up-goal'&&Date.parse(e.goal_at)>at&&Date.parse(e.goal_at)<=last.reset&&Date.parse(e.recorded_at)>=c.began).at(-1);
 if(goal){const due=Date.parse(goal.goal_at);result.goal={at:iso(due),neededPercentPerHour:(100-last.used)/((due-last.at)/hour),status:runsOut<=due?'on-pace':recentOut!==null&&recentOut<=due?'close':'behind'};}
 return result;
}
