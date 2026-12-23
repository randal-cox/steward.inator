// Serves Claude evidence in the existing Steward dashboard, on its own port.
// Loopback only. It reads no account, sends no messages and installs nothing.
import {createServer} from 'node:http';
import {readFile,mkdir,copyFile} from 'node:fs/promises';
import {homedir} from 'node:os';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {DEFAULT_SETTINGS,createSettingsStore,validateSettings,resolvedTimeZone} from '../bin/steward-settings.mjs';
import {createProjectMetricsReader} from '../bin/project-metrics.mjs';
import {combineHours,readCodexDashboard} from './combined-hours.mjs';
import {readCloudReports,withCloudReports,cloudCoverage} from './claude-cloud.mjs';
import {readProjectIcons} from '../bin/project-icons.mjs';
import {exportDashboardPdf} from '../bin/dashboard-pdf.mjs';
import {createClaudeArchive} from './claude-code.mjs';
import {readAllowance} from './claude-allowance.mjs';
import {claudeDashboard,claudeTokenReport,claudeInventory,claudeWindows,storePaths} from './claude-dashboard.mjs';
import {rateSource} from './claude-cost.mjs';

// One line above the shared page: the short limit and the person's hours. Coverage
// notes stay behind Details. A limit turns loud only when it would stop work.
export const scopeNote='Cloud chats count only after they report their totals.';
const strip=`<style>#claude-top{display:flex;flex-wrap:wrap;gap:0 16px;align-items:baseline;margin:0 0 8px;font:13px system-ui;color:light-dark(#666,#aaa)}#claude-top p{margin:0}#claude-top details[open]{flex-basis:100%}#claude-top summary{cursor:pointer}#claude-loud p{margin:0 0 8px;padding:8px 12px;border-radius:6px;font:600 15px system-ui;background:#fac775;color:#412402}#claude-loud p.blocked{background:#a32d2d;color:#fff}</style>
<div id="claude-loud" role="status"></div><div id="claude-top"><p id="claude-windows"></p><p id="combined-hours"></p><details><summary>Details</summary><p id="combined-split"></p><p id="claude-scope">${scopeNote}</p></details></div><script>
(()=>{const $=id=>document.getElementById(id),time=s=>new Date(s).toLocaleTimeString(undefined,{hour:'numeric',minute:'2-digit'}),day=s=>new Date(s).toLocaleDateString(undefined,{month:'short',day:'numeric'});
const set=(id,text)=>{if($(id).textContent!==text)$(id).textContent=text;},name=w=>w.label.replace(/ limit$/i,'')+' limit';
const loud=w=>w.status==='blocked'?name(w)+' reached. Work can resume at '+time(w.resetsAt)+'.':name(w)+' may run out around '+time(w.wallAt)+', before it resets at '+time(w.resetsAt)+'.';
async function update(){try{const r=await fetch('/windows');if(!r.ok)return;const body=await r.json(),rows=body.windows.filter(w=>w.status!=='unavailable'),alarms=rows.filter(w=>w.status==='blocked'||w.status==='wall-ahead');
 const text=alarms.map(loud).join();if($('claude-loud').dataset.text!==text){$('claude-loud').dataset.text=text;$('claude-loud').replaceChildren(...alarms.map(w=>{const p=document.createElement('p');p.className=w.status;p.textContent='⚠ '+loud(w);return p;}));}
 set('claude-windows',rows.filter(w=>!alarms.includes(w)).map(w=>name(w)+': '+(w.status==='reset-due'?'reset '+time(w.resetsAt):w.usedPercent+'% used')).join(' · '));
 set('claude-scope',[...(body.cloud??[]).map(c=>c.project+' (cloud): updated '+day(c.observedAt)+', '+time(c.observedAt)+(c.incomplete?', from '+day(c.historyFrom):'')+'.'),'${scopeNote}'].join(' '));}catch{}}
const hours=n=>n.toLocaleString(undefined,{maximumFractionDigits:2});
async function updateHours(){let h={};try{const r=await fetch('/combined-hours');if(r.ok)h=await r.json();}catch{}
 const ok=h.status==='ok';set('combined-hours',ok?'Hours: '+hours(h.today.combined)+' today · '+(h.incomplete?'≥ ':'')+hours(h.week.combined)+' past 7 days':'');
 set('combined-split',ok?'Past 7 days: Codex '+hours(h.week.codex)+' h, Claude '+hours(h.week.claude)+' h, both at once '+hours(h.week.both)+' h.':h.missing==='codex'?'Hours need the Codex dashboard to be running.':'Hours are unavailable.');}
updateHours();setInterval(updateHours,900000);update();setInterval(update,60000);})();
</script>`;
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
  .replace('<body>',()=>'<body>'+strip);
}

export async function createClaudeServer({base=resolve(fileURLToPath(new URL('..',import.meta.url))),root,port=8768,now=()=>new Date(),codexOrigin='http://127.0.0.1:8767'}={}){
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
    json(200,{...snapshot,projectIcons:await readProjectIcons(inventory)});return;
   }
   if(url.pathname==='/combined-hours'){
    const [codex,records]=await Promise.all([readCodexDashboard(codexOrigin),refresh()]);
    json(200,combineHours(codex,claudeDashboard(records,await evidence(),await settings.read(),now())));return;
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
