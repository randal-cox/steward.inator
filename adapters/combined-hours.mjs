// Estimates one person's hours across Codex and Claude. Each occupied 15-minute
// interval counts once, so provider totals are never added together. Without both
// providers there is no combined total: missing history is not zero hours.
import {request} from 'node:http';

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

// Asks the Codex service as an ordinary local client. Its same-origin check is an
// access boundary, so a refusal means unavailable; never imitate its own page.
export const readCodexDashboard=(origin,timeout=60000)=>new Promise(done=>{
 const url=new URL('/dashboard',origin);if(url.hostname!=='127.0.0.1'){done(null);return;}
 const req=request(url,{signal:AbortSignal.timeout(timeout)},res=>{
  let text='';res.setEncoding('utf8');
  res.on('data',c=>{text+=c;if(text.length>32*1024*1024)req.destroy();}).on('error',()=>done(null)).on('close',()=>done(null))
   .on('end',()=>{try{const d=res.statusCode===200?JSON.parse(text):null;done(d&&{timeZone:d.timeZone,engagement:d.engagement});}catch{done(null);}});
 });
 req.on('error',()=>done(null));req.end();
});
