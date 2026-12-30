import {createMailbox} from '../bin/swarm-mailbox.mjs';
// Runs the Claude dashboard on invented data, so the page can be checked without
// any account, conversation or saved reading:  node adapters/claude-demo.mjs
// Everything lives in a temporary folder that is removed on exit.
import {mkdtemp,mkdir,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';import {join,resolve} from 'node:path';import {fileURLToPath} from 'node:url';
import {createActivityExchange} from '../bin/provider-activity.mjs';
import {normalizeUsage,recordObservation} from './claude-allowance.mjs';
import {normalizeCloudReport,recordCloudReport} from './claude-cloud.mjs';
import {createClaudeServer} from './claude-server.mjs';

const hour=3600000,day=24*hour,words=n=>Array.from({length:n},(_,i)=>['plan','the','next','chart','with','care'][i%6]).join(' ');
export async function writeDemo(dir,now=new Date()){
 const base=join(dir,'base'),root=join(dir,'projects'),data=join(base,'data/claude'),activityDirectory=join(dir,'activity'),at=n=>new Date(+now-n).toISOString();
 for(const path of [data,root])await mkdir(path,{recursive:true});
 // Two local projects: weekday-like sessions over five weeks.
 for(const [p,name] of ['atlas','beacon'].entries()){
  const rows=[],sessionId='demo-'+name,cwd='/work/'+name;
  for(let d=35;d>=0;d--){
   if((d+p)%7>4)continue;
   for(let n=0;n<4+((d*3+p)%5);n++){
    const t=d*day+(2+n*.4+p)*hour,id=[name,d,n].join('-');
    rows.push({type:'user',uuid:'u-'+id,timestamp:at(t),sessionId,cwd,origin:{kind:'human'},message:{role:'user',content:words(6+(n*7)%20)}});
    rows.push({type:'assistant',uuid:'a-'+id,timestamp:at(t-60000),sessionId,cwd,requestId:'r-'+id,message:{id:'m-'+id,role:'assistant',model:'claude-opus-5-6',content:[{type:'text',text:words(60)}],usage:{input_tokens:900,cache_read_input_tokens:150000+n*9000,cache_creation_input_tokens:12000,cache_creation:{ephemeral_1h_input_tokens:12000},output_tokens:2500}}});
   }
  }
  const folder=join(root,'-work-'+name);await mkdir(folder,{recursive:true});await writeFile(join(folder,sessionId+'.jsonl'),rows.map(r=>JSON.stringify(r)).join('\n')+'\n');
 }
 // One week ended by a reset at 100%, then a week in progress.
 const reset=+now-2.5*day,end=reset+5*day,read=(t,week,five,session)=>recordObservation(data,normalizeUsage({plan:{status:'ok',plan:'Team',windows:[{label:'5-hour limit',percentUsed:five,resetsAt:new Date(t+3*hour).toISOString()},{label:'Weekly · all models',percentUsed:week,resetsAt:new Date(end).toISOString()}]},context:{status:'ok',tokensUsed:310000,contextWindow:400000}},{at:new Date(t).toISOString(),session}));
 for(const [t,w,f] of [[reset-24*hour,40,30],[reset-6*hour,82,55],[reset-.2*hour,100,60],[reset+.2*hour,0,2],[+now-24*hour,30,20],[+now-4*hour,48,30],[+now-.2*hour,55,41]])await read(t,w,f,'demo-atlas');
 await writeFile(join(data,'allowance-events.jsonl'),JSON.stringify({id:'demo-reset',provider:'claude',event_type:'user-requested-reset',status:'user-reported',occurred_at:new Date(reset).toISOString(),recorded_at:new Date(reset).toISOString()})+'\n');
 // A cloud chat reports daily totals and no word counts.
 const slot=n=>new Date(Math.floor((+now-n)/900000)*900000).toISOString(),dates=[4,3,2].map(d=>at(d*day).slice(0,10));
 await recordCloudReport(data,normalizeCloudReport({session_id:'demo-cloud',project:'comet',first_timestamp:slot(4*day),last_timestamp:at(2*day),files:{main:1,subagent:0},usage:dates.map(date=>({date,model:'claude-opus-5-6',responses:20,output_tokens:40000,input_tokens:9000,cache_read_input_tokens:4000000,cache_write_5m_tokens:0,cache_write_1h_tokens:200000})),human_intervals:[slot(4*day),slot(3*day),slot(2*day+hour)],human_messages:9},{now}));
 // Codex has older history and a day Claude does not.
 const bins={};for(let d=70;d>=0;d--)bins[at(d*day).slice(0,10)]=d%7>4?[]:[600,615,630,840,855].slice(0,2+d%4);
 await createActivityExchange({directory:activityDirectory,provider:'codex',now:()=>now})({today:at(0).slice(0,10),observedAt:at(hour),data:bins},Intl.DateTimeFormat().resolvedOptions().timeZone);
 const mailboxDirectory=join(base,'llm-mailbox'),mail=createMailbox(mailboxDirectory,{now:()=>now});
 await mail.send({id:'demo-review',from:'planner',to:'reviewer',subject:'Review the chart',body:'Invented coordination message.'});
 await mail.receipt('reviewer','demo-review','waiting-on-human');
 return {base,root,activityDirectory,mailboxDirectory};
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const dir=await mkdtemp(join(tmpdir(),'steward-claude-demo-')),{origin}=await createClaudeServer({...await writeDemo(dir),port:Number(process.env.STEWARD_CLAUDE_PORT||8769)});
 for(const signal of ['SIGINT','SIGTERM'])process.once(signal,async()=>{await rm(dir,{recursive:true,force:true});process.exit(0);});
 console.log('Steward for Claude, invented data: '+origin);
}
