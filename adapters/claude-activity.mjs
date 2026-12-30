// Shares Claude's active 15-minute intervals with Codex through the common
// exchange, and sums hours for the line below the masthead.
const dayBefore=(day,n)=>new Date(Date.parse(day+'T12:00:00Z')-n*86400000).toISOString().slice(0,10);

// Days before the first saved activity are unknown, so they are left out, not empty.
export function publishedActivity(engagement){
 const first=Object.keys(engagement.data).filter(d=>engagement.data[d].length).sort()[0];
 return {...engagement,data:Object.fromEntries(Object.entries(engagement.data).filter(([d])=>first&&d>=first))};
}

// Cloud chats count only once they report, so this history is never known complete.
export async function exchangeClaudeActivity(exchange,view,{cloud=false}={}){
 return exchange(publishedActivity(view.engagement),view.timeZone,{scope:cloud?'local-and-reported-cloud':'local-archive',incomplete:true});
}

// The week needs both providers on all seven full days; otherwise Claude alone.
// Today stays null until the other provider has also refreshed today.
export function hoursSummary(view){
 const {data,today}=view.engagement,week=Array.from({length:7},(_,i)=>dayBefore(today,i+1)),pair=view.activityHours;
 const sum=f=>week.reduce((n,d)=>n+f(d),0),own=d=>new Set((data[d]??[]).map(m=>Math.floor(m/15))).size/4,both=d=>pair.daily[d]?.combined;
 if(pair?.daily&&!pair.stale&&week.every(d=>Number.isFinite(both(d))))return {scope:'combined',today:both(today)??null,week:sum(both)};
 return {scope:'claude',today:own(today),week:sum(own)};
}
