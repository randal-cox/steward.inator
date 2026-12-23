// Serves Claude evidence in the existing Steward dashboard, on its own port.
// Loopback only. It reads no account, sends no messages and installs nothing.
import {createServer} from 'node:http';
import {readFile,mkdir,copyFile} from 'node:fs/promises';
import {homedir} from 'node:os';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {DEFAULT_SETTINGS,createSettingsStore,validateSettings,resolvedTimeZone} from '../bin/steward-settings.mjs';
import {createProjectMetricsReader} from '../bin/project-metrics.mjs';
import {runOutForecast} from './claude-forecast.mjs';
import {providerHours} from './combined-hours.mjs';
import {readCloudReports,withCloudReports,cloudCoverage} from './claude-cloud.mjs';
import {readProjectIcons} from '../bin/project-icons.mjs';
import {exportDashboardPdf} from '../bin/dashboard-pdf.mjs';
import {createClaudeArchive} from './claude-code.mjs';
import {readAllowance} from './claude-allowance.mjs';
import {claudeDashboard,claudeTokenReport,claudeInventory,claudeWindows,storePaths} from './claude-dashboard.mjs';
import {rateSource} from './claude-cost.mjs';

// One line below the masthead: the short limit and hours. Coverage notes stay
// behind Details. A limit turns loud only when it would stop work. The page lives
// in an escaped, sandboxed frame, so this is escaped and fed by its own refresh.
const line=`<style>#claude-top{display:flex;flex-wrap:wrap;gap:0 16px;align-items:baseline;margin:0 0 12px;font-size:13px;color:var(--muted-foreground)}#claude-top p{margin:0}#claude-top details[open]{flex-basis:100%}#claude-top summary{cursor:pointer}#claude-top .claude-loud{flex-basis:100%;margin:0 0 8px;padding:8px 12px;border-radius:6px;font-size:15px;font-weight:600;background:#fac775;color:#412402}#claude-top .claude-loud.blocked{background:#a32d2d;color:#fff}</style>
<div id="claude-top"><p id="claude-loud" role="status" hidden></p><p id="claude-windows"></p><p id="claude-hours"></p><details><summary>Details</summary><p id="claude-scope"></p></details></div><script>
(()=>{const $=id=>document.getElementById(id),zone=()=>({timeZone:window.stewardTimeZone?.()}),time=s=>new Date(s).toLocaleTimeString(undefined,{hour:'numeric',minute:'2-digit',...zone()}),day=s=>new Date(s).toLocaleDateString(undefined,{month:'short',day:'numeric',...zone()});
const set=(id,text)=>{if($(id).textContent!==text)$(id).textContent=text;},name=w=>w.label.replace(/ limit$/i,'')+' limit',hours=n=>n.toLocaleString(undefined,{maximumFractionDigits:2});
const when=s=>{let d=new Date(s),h=d.toLocaleTimeString(undefined,{hour:'numeric',...zone()});
 if(d.toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit',...zone()})==='00:00'){h='midnight';d=new Date(+d-60000);}return h+' '+d.toLocaleDateString(undefined,{weekday:'short',...zone()});},rate=n=>n.toFixed(1)+'%';
const card=document.createElement('article');card.className='monitoring-card';card.id='run-out-card';card.hidden=true;
const forecast=f=>{if(!card.isConnected)document.querySelector('.refill-status-cards')?.append(card);card.hidden=!f||f.status==='unavailable';if(card.hidden)return;const open=card.querySelector('details')?.open??false,g=f.goal,make=(tag,text,cls)=>{const e=document.createElement(tag);e.textContent=text;if(cls)e.className=cls;return e;};
 card.dataset.verdict=f.status==='used-up'||g?.status==='on-pace'?'good-fit':g?'review':'';
 const title=f.status==='used-up'?'Used up':f.status==='lasts'?'Lasts until the refill':'Runs out around '+when(f.runsOutAt);
 const parts=[make('h2',title)];if(g)parts.push(make('p',{'on-pace':'On pace for ',close:'Close: only a busy pace makes ',behind:'Behind pace for '}[g.status]+when(g.at),'monitoring-summary'));
 if(f.percentPerHour){const d=make('details','','monitoring-details');d.open=open;d.append(make('summary','Details'),make('p','Using '+rate(f.percentPerHour)+' an hour'+(g?'; '+rate(g.neededPercentPerHour)+' needed.':'.')));
  if(f.recentRunsOutAt)d.append(make('p','At the last few hours’ pace: '+when(f.recentRunsOutAt)+'.'));parts.push(d);}
 card.replaceChildren(...parts);};
const loud=w=>'⚠ '+(w.status==='blocked'?name(w)+' reached. Work can resume at '+time(w.resetsAt)+'.':name(w)+' may run out around '+time(w.wallAt)+', before it resets at '+time(w.resetsAt)+'.');
window.addEventListener('steward:thread-health-result',event=>{const top=event.detail?.claudeTop;if(!top)return;
 forecast(top.forecast);
 const rows=top.windows.filter(w=>w.status!=='unavailable'),alarms=rows.filter(w=>w.status==='blocked'||w.status==='wall-ahead'),box=$('claude-loud');
 set('claude-loud',alarms.map(loud).join(' '));box.hidden=!alarms.length;box.className='claude-loud'+(alarms.some(w=>w.status==='blocked')?' blocked':'');
 set('claude-windows',rows.filter(w=>!alarms.includes(w)).map(w=>name(w)+': '+(w.status==='reset-due'?'reset '+time(w.resetsAt):w.usedPercent+'% used')).join(' · '));
 set('claude-hours','Claude hours: '+hours(top.hours.today)+' today · '+hours(top.hours.week)+' past 7 days');
 set('claude-scope',[...top.cloud.map(c=>c.project+' (cloud): updated '+day(c.observedAt)+', '+time(c.observedAt)+(c.incomplete?', from '+day(c.historyFrom):'')+'.'),'Cloud chats count only after they report their totals.'].join(' '));
});})();
</script>`;
const escaped=text=>text.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#x27;');
const belowMasthead='&lt;details data-steward-section=&quot;refills&quot;&gt;';
// Replacement text containing $ must come from a function, or $& is expanded.
export function claudePage(html,origin){
 return html.replaceAll('http://127.0.0.1:8767',origin).replaceAll('127.0.0.1:8767',new URL(origin).host)
  .replaceAll('Chat actions require Codex.','Opening chats is not available for Claude yet.')
  .replaceAll('Codex','Claude').replaceAll('Credit equivalent',()=>'API price (US$)').replaceAll('credit equivalent','API price in US dollars')
  .replaceAll(' credits&#x27;',()=>' US$&#x27;').replaceAll('https://help.openai.com/en/articles/12642688-chatgpt-rate-card-for-plus-pro-and-business',rateSource)
  .replaceAll('Excludes Skydive time and free safety reviews.','API list prices, not what a subscription charges.').replaceAll('Fresh input','New input')
  // Say what the reader can rely on, not what Steward still has to do. These land
  // inside single-quoted page scripts, so they must not contain an apostrophe.
  .replaceAll('Plan assessment awaiting update','No plan advice yet').replaceAll('The next monitoring check will reassess your plan.','Steward cannot yet judge whether your Claude plan fits your use.').replaceAll('No current plan assessment is available.','Plan advice for Claude has not been built.')
  .replaceAll('Availability awaiting update','No recent usage reading').replaceAll('A new account check is needed.','Your remaining allowance is unknown until the next reading.')
  // An unknown word count is a dash; keep those rows after the known ones.
  .replace(':a[sort]-b[sort])',':(Number.isFinite(a[sort])?a[sort]:-1)-(Number.isFinite(b[sort])?b[sort]:-1))')
  .replace(belowMasthead,()=>escaped(line)+belowMasthead);
}

export async function createClaudeServer({base=resolve(fileURLToPath(new URL('..',import.meta.url))),root,port=8768,now=()=>new Date()}={}){
 const host='127.0.0.1',paths=storePaths(base);
 await mkdir(paths.state,{recursive:true});
 const archive=createClaudeArchive(paths.archive,root?{root}:{}),reports=()=>readCloudReports(paths.data),refresh=async()=>withCloudReports(await archive({now:now()}),await reports()),settings=createSettingsStore(join(paths.state,'settings.json'),structuredClone(DEFAULT_SETTINGS));
 const metrics=await createProjectMetricsReader(join(paths.state,'project-metrics-cache.json'));
 const evidence=async()=>({...await readAllowance(paths.data),planFit:await readFile(join(paths.state,'plan-fit.json'),'utf8').then(JSON.parse).catch(()=>null)});
 const configuration=async()=>{const record=await settings.read(),i=claudeInventory(await refresh());
  return {...record,sections:[{id:'threads',name:'Claude Code projects',projectIds:i.projects.map(p=>p.id)}],projects:i.projects.map(p=>({...p,roots:p.id.startsWith('cloud:')?[]:[p.id]})),timeZone:resolvedTimeZone(record.value),capabilities:{codexTheme:false,directMessaging:false,compact:false}};};
 const body=async(req,limit)=>{let text='';for await(const chunk of req){text+=chunk;if(Buffer.byteLength(text)>limit)throw Object.assign(Error('Request is too large.'),{status:413});}return text;};
 let origin,exporting=false;
 const server=createServer(async(req,res)=>{
  const json=(status,value)=>res.writeHead(status,{'Content-Type':'application/json'}).end(JSON.stringify(value));
  res.setHeader('Cache-Control','no-store');
  if(!['GET','POST'].includes(req.method)||req.headers.host!==new URL(origin).host){res.writeHead(403).end();return;}
  try{
   const url=new URL(req.url,origin),page=url.pathname==='/'||url.pathname==='/refill-pattern.html',saved=url.pathname.startsWith('/exports/');
   if(!page&&!saved&&req.headers['sec-fetch-site']!=='same-origin'){res.writeHead(403).end();return;}
   if(req.method==='POST'){
    if(req.headers.origin!==origin||req.headers['content-type']!=='application/json'&&url.pathname!=='/settings'){res.writeHead(403).end();return;}
    if(url.pathname==='/settings'){
     try{const incoming=JSON.parse(await body(req,16000));await settings.save({...incoming,value:validateSettings(incoming.value)});}
     catch(error){json(error.status??409,{error:error.message});return;}
     json(200,await configuration());return;
    }
    if(url.pathname==='/export-pdf'){
     if(exporting){json(409,{error:'A PDF is already being exported.'});return;}
     exporting=true;
     try{
      const dir=join(base,'output/pdf'),{filename}=await exportDashboardPdf(JSON.parse(await body(req,9*1024*1024)).html,dir);
      let savedTo='Steward output/pdf';
      try{await copyFile(join(dir,filename),join(homedir(),'Downloads',filename));savedTo='Downloads';}catch(error){console.error('PDF copy failed:',error.message);}
      json(200,{filename,url:'/exports/'+filename,savedTo});
     }catch(error){console.error('PDF export failed:',error.message);json(500,{error:'Could not export the PDF. Try again.'});}
     finally{exporting=false;}
     return;
    }
    if(url.pathname==='/open-chat'){json(409,{error:'Opening Claude chats from Steward is not available yet. Open the chat in Claude and paste the instructions.'});return;}
    res.writeHead(404).end();return;
   }
   if(page){res.setHeader('Content-Type','text/html; charset=utf-8');res.end(claudePage(await readFile(new URL('../reports/refill-pattern.html',import.meta.url),'utf8'),origin));return;}
   if(saved){
    const name=url.pathname.slice(9);if(!/^Steward-dashboard-[\dTZ.-]+\.pdf$/.test(name)){res.writeHead(404).end();return;}
    const bytes=await readFile(join(base,'output/pdf',name)).catch(()=>null);if(!bytes){res.writeHead(404).end();return;}
    res.writeHead(200,{'Content-Type':'application/pdf','Content-Disposition':'attachment; filename="'+name+'"'}).end(bytes);return;
   }
   if(url.pathname==='/settings'){json(200,await configuration());return;}
   if(url.pathname==='/windows'){json(200,{windows:claudeWindows(await evidence(),now()),cloud:cloudCoverage(await reports())});return;}
   if(url.pathname==='/dashboard'||url.pathname==='/thread-health'){
    const records=await refresh(),snapshot=claudeDashboard(records,await evidence(),await settings.read(),now()),inventory=claudeInventory(records);
    await metrics(snapshot.conversation,[],inventory);
    json(200,{...snapshot,claudeTop:{forecast:await evidence().then(e=>runOutForecast(e.observations,e.events,now())),windows:claudeWindows(await evidence(),now()),hours:providerHours(snapshot),cloud:cloudCoverage(await reports())},projectIcons:await readProjectIcons(inventory)});return;
   }
   if(url.pathname==='/refill-tokens'){json(200,claudeTokenReport(await refresh(),await evidence(),url.searchParams.get('since')||undefined,now()));return;}
   res.writeHead(404).end();
  }catch(error){console.error('Steward request failed:',req.url,error.message);if(!res.headersSent)json(503,{error:'Local Claude data is unavailable.'});else res.end();}
 });
 await new Promise((done,fail)=>server.once('error',fail).listen(port,host,done));
 origin=`http://${host}:${server.address().port}`;
 return {server,origin,settle:()=>metrics.settle()};
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const port=Number(process.env.STEWARD_CLAUDE_PORT||8768);
 if(!Number.isInteger(port)||port<1024||port>65535)throw Error('Choose a port from 1024 to 65535.');
 console.log('Steward for Claude: '+(await createClaudeServer({port})).origin);
}
