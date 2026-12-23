// Estimates one person's hours across Codex and Claude. Each occupied 15-minute
// interval counts once, so provider totals are never added together. Without both
// providers there is no combined total: missing history is not zero hours.

const bins=minutes=>new Set((minutes??[]).map(m=>Math.floor(m/15)));
const usable=e=>e&&typeof e.today==='string'&&e.data&&typeof e.data==='object';
const dayBefore=(day,n)=>new Date(Date.parse(day+'T12:00:00Z')-n*86400000).toISOString().slice(0,10);

export function combineHours(codex,claude){
 const a=codex?.engagement,b=claude?.engagement;
 if(!usable(b))return {status:'unavailable',missing:'claude'};
 if(!usable(a))return {status:'unavailable',missing:'codex'};
 // Minutes are local to each view, so different zones or dates cannot be matched.
 if(codex.timeZone!==claude.timeZone||a.today!==b.today)return {status:'unavailable',missing:'matching-days'};
 const total=days=>{const n={codex:0,claude:0,both:0,combined:0};
  for(const day of days){const x=bins(a.data[day]),y=bins(b.data[day]);n.codex+=x.size;n.claude+=y.size;n.both+=[...x].filter(v=>y.has(v)).length;n.combined+=new Set([...x,...y]).size;}
  return Object.fromEntries(Object.entries(n).map(([k,v])=>[k,v/4]));};
 const week=Array.from({length:7},(_,i)=>dayBefore(b.today,7-i));
 if(week.some(d=>!(d in a.data)||!(d in b.data)))return {status:'unavailable',missing:'matching-days'};
 return {status:'ok',today:total([b.today]),week:{from:week[0],to:week[6],...total(week)},incomplete:(a.unavailableHistories??0)+(b.unavailableHistories??0)>0};
}

// One provider's own estimate, for a view that has no agreed source for the other.
export function providerHours(view){
 const {data,today}=view.engagement,size=day=>bins(data[day]).size/4;
 return {today:size(today),week:Array.from({length:7},(_,i)=>size(dayBefore(today,i+1))).reduce((a,b)=>a+b,0)};
}
