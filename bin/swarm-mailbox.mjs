import {correlateMessages,endpointFromHeaders} from './swarm-messages.mjs';
import {readdir,readFile,mkdir,writeFile,appendFile,link,unlink,lstat,rename} from 'node:fs/promises';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';

const identifier=/^[A-Za-z0-9][A-Za-z0-9_.-]{0,159}$/;
const states=new Set(['read','handled','waiting-on-human','rate-limited']);
const valid=id=>typeof id==='string'&&identifier.test(id)&&id!=='.'&&id!=='..';
const requireId=id=>{if(!valid(id))throw Error('Use a name containing letters, numbers, dots, underscores or hyphens.');return id;};
const need=(ok,message)=>{if(!ok)throw Error(message);};
const absent=(error,value)=>{if(error.code==='ENOENT')return value;throw error;};
const names=async path=>(await readdir(path,{withFileTypes:true}).catch(e=>absent(e,[]))).filter(e=>e.isFile());
async function readSmall(path,max=2097152){const info=await lstat(path);need(info.isFile()&&info.size<=max,'Unsupported or oversized mailbox file.');return readFile(path,'utf8');}
async function publish(path,text){
 await mkdir(join(path,'..'),{recursive:true,mode:0o700});
 const temp=path+'.'+randomUUID()+'.tmp';await writeFile(temp,text,{mode:0o600,flag:'wx'});
 try{await link(temp,path);return true;}catch(e){if(e.code==='EEXIST')return false;throw e;}finally{await unlink(temp);}
}
function filenameTime(name){
 const m=/^(\d{4}-\d{2}-\d{2})(?:T(\d{2})(\d{2})(\d{2})?Z)?/.exec(name);
 if(!m)return null;
 const value=`${m[1]}T${m[2]??'00'}:${m[3]??'00'}:${m[4]??'00'}Z`;
 return Number.isFinite(Date.parse(value))?new Date(value).toISOString():null;
}
function parseMessage(text,file,modified){
 const match=/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)([\s\S]*)$/.exec(text);need(match,'Missing message header.');
 const fields={};for(const line of match[1].split(/\r?\n/).filter(Boolean)){
  const split=line.indexOf(':');need(split>0,'Invalid message header.');const key=line.slice(0,split).trim();
  need(!Object.hasOwn(fields,key),'Repeated message header.');fields[key]=line.slice(split+1).trim();
 }
 need(valid(fields.id)&&valid(fields.from)&&valid(fields.to),'Incomplete message header.');
 if(fields.needs_response!==undefined)need(['true','false'].includes(fields.needs_response),'Use needs_response: true or false.');
 const explicit=Number.isFinite(Date.parse(fields.created_at)),fallback=filenameTime(file);
 return {...fields,subject:fields.subject||fields.id,created_at:explicit?new Date(fields.created_at).toISOString():fallback??modified,timeSource:explicit?'recorded':fallback?'filename':'file-modified',body:match[2].trim(),file};
}
export function createMailbox(directory,{now=()=>new Date()}={}){
 const at=(...parts)=>join(directory,...parts),iso=()=>now().toISOString();
 async function messages(){
  const items=[],issues=[];const seen=new Set();
  for(const file of (await names(at('messages'))).filter(e=>e.name.endsWith('.md')).sort((a,b)=>a.name.localeCompare(b.name))){
   try{const path=at('messages',file.name),info=await lstat(path),m=parseMessage(await readSmall(path),file.name,info.mtime.toISOString());
    if(seen.has(m.id))throw Error('Repeated message ID.');seen.add(m.id);items.push(m);
   }catch(error){issues.push({file:file.name,error:error.message});}
  }
  items.sort((a,b)=>a.created_at.localeCompare(b.created_at)||a.id.localeCompare(b.id));return {items,issues};
 }
 async function events(agent){
  requireId(agent);const text=await readSmall(at('receipts',agent+'.jsonl'),4194304).catch(e=>absent(e,'')),items=[];
  for(const line of text.split('\n').filter(Boolean)){try{const r=JSON.parse(line);if(valid(r.id)&&states.has(r.state)&&Number.isFinite(Date.parse(r.at)))items.push(r);}catch{ /* A partial final append cannot hide earlier receipts. */ }}
  return items;
 }
 const latest=async agent=>new Map((await events(agent)).map(r=>[r.id,r]));
 const addressed=(m,agent)=>m.to===agent||m.to==='all'&&m.from!==agent;
 const paused=()=>lstat(at('PAUSED')).then(()=>true,e=>absent(e,false));
 async function wakeRecords(agent){
  const items=[];
  for(const f of (await names(at('wakes',requireId(agent)))).filter(e=>/^\d{12}\.json$/.test(e.name))){
   try{const r=JSON.parse(await readSmall(at('wakes',agent,f.name)));if(!Number.isFinite(Date.parse(r.at))||!Array.isArray(r.ids))throw Error('Invalid wake record.');const cancelled=await lstat(at('wakes',agent,f.name+'.cancelled')).then(()=>true,e=>absent(e,false));items.push({...r,sequence:Number(f.name.slice(0,-5)),cancelled});}catch{const info=await lstat(at('wakes',agent,f.name));items.push({at:info.mtime.toISOString(),ids:[],sequence:Number(f.name.slice(0,-5)),invalid:true});}
  }
  return items;
 }
 async function claimEntries(name){
  const dir=at('claims',requireId(name)),entries=[];
  for(const f of (await names(dir)).filter(e=>/^\d{12}\.json$/.test(e.name))){const record=JSON.parse(await readSmall(join(dir,f.name)));need(valid(record.agent)&&valid(record.session)&&valid(record.token)&&record.name===name&&Number.isFinite(Date.parse(record.until)),'Invalid claim record.');entries.push({...record,sequence:Number(f.name.slice(0,-5))});}
  return entries.sort((a,b)=>a.sequence-b.sequence);
 }
 async function currentClaim(name){
  const last=(await claimEntries(name)).at(-1);if(!last)return null;
  const released=await lstat(at('claims',name,last.token+'.released')).then(()=>true,e=>absent(e,false));
  return {...last,released,expired:Date.parse(last.until)<=+now()};
 }
 const api={
  messages,paused,
  async endpoints(){const entries=[];for(const f of (await names(at('endpoints'))).filter(e=>e.name.endsWith('.json'))){try{const record=JSON.parse(await readSmall(at('endpoints',f.name)));if(valid(record.id))entries.push(record);}catch{}}return entries;},
  async registerEndpoint(profile){requireId(profile.id);for(const key of ['project','thread','provider','label'])if(profile[key]!=null)need(typeof profile[key]==='string'&&profile[key].length<=300&&!/[\r\n]/.test(profile[key]),'Use one-line endpoint details.');need(profile.id==='human'||profile.project&&profile.thread,'Name the project and thread.');const record={id:profile.id,project:profile.project||null,thread:profile.thread||null,provider:profile.provider||null,label:profile.label||null,updatedAt:iso()};await mkdir(at('endpoints'),{recursive:true,mode:0o700});const path=at('endpoints',profile.id+'.json'),temp=path+'.'+randomUUID()+'.tmp';await writeFile(temp,JSON.stringify(record)+'\n',{mode:0o600});await rename(temp,path);return record;},
  async send(input){
   const {id,from,to,subject,body,in_reply_to='',thread='',needsResponse=!in_reply_to,fromEndpoint:declaredFrom={},toEndpoint:declaredTo={}}=input;
   need(typeof needsResponse==='boolean','Response expectation must be true or false.');
   const catalog=await api.endpoints(),fromEndpoint={...catalog.find(p=>p.id===from),...Object.fromEntries(Object.entries(declaredFrom).filter(([,v])=>v!=null))},toEndpoint={...catalog.find(p=>p.id===to),...Object.fromEntries(Object.entries(declaredTo).filter(([,v])=>v!=null))};
   const metadata={};for(const [prefix,endpoint] of [['from',fromEndpoint],['to',toEndpoint]])for(const key of ['project','thread','provider','label']){const value=endpoint[key];if(value!=null&&value!==''){need(typeof value==='string'&&value.length<=300&&!/[\r\n]/.test(value),'Use one-line endpoint metadata.');metadata[prefix+'_'+key]=value;}}
   [id,from,to].forEach(requireId);need(from!==to&&from!=='all','Choose different sender and recipient.');
   need(typeof subject==='string'&&subject.trim()&&subject.length<=240&&!/[\r\n]/.test(subject),'Use a one-line subject.');
   need(typeof body==='string'&&Buffer.byteLength(body)<=16384,'Message exceeds 16 KiB.');
   if(in_reply_to)requireId(in_reply_to);if(thread)requireId(thread);
   const existing=await messages();const parent=in_reply_to?existing.items.find(m=>m.id===in_reply_to):null;
   need(!in_reply_to||parent,'Unknown parent message.');
   if(parent)need(addressed(parent,from)&&to===parent.from,'Reply to a message addressed to you.');
   const threadId=thread||parent?.thread||parent?.id||id;
   const same=m=>(m.needs_response===undefined||m.needs_response===String(needsResponse))&&m.from===from&&m.to===to&&m.subject===subject&&(m.in_reply_to??'')===in_reply_to&&(m.thread??m.id)===threadId&&m.body===body.trim()&&Object.entries(metadata).every(([k,v])=>m[k]===v)&&['from','to'].every(prefix=>['project','thread','provider','label'].every(key=>(m[prefix+'_'+key]||'')===(metadata[prefix+'_'+key]||'')));
   const old=existing.items.find(m=>m.id===id);if(old){need(same(old),'This ID already holds a different message.');return {id,added:false};}
   const path=at('messages',id+'.md'),text=`---\nprotocol_version: 1\nneeds_response: ${needsResponse}\nid: ${id}\nfrom: ${from}\nto: ${to}\ncreated_at: ${iso()}\nkind: ${parent?'reply':'message'}\nin_reply_to: ${in_reply_to}\nthread: ${threadId}\n${Object.entries(metadata).map(([k,v])=>k+': '+v+'\n').join('')}subject: ${subject}\n---\n\n${body.trim()}\n`;
   const added=await publish(path,text);
   if(!added){const info=await lstat(path);need(same(parseMessage(await readSmall(path),id+'.md',info.mtime.toISOString())),'This ID already holds a different message.');}
   return {id,added};
  },
  async inbox(agent){const mine=await latest(agent),view=await api.status(),answered=new Set(view.items.filter(m=>m.to===agent&&m.responded).map(m=>m.id));return (await messages()).items.filter(m=>addressed(m,agent)&&!mine.has(m.id)&&!answered.has(m.id)&&m.imported!=='true');},
  async unhandled(agent){requireId(agent);return (await api.status()).items.filter(m=>m.to===agent&&m.state!=='handled');},
  async receipt(agent,id,state,{note='',session=''}={}){
   [agent,id].forEach(requireId);need(agent!=='all'&&states.has(state),'Choose a recipient and a valid receipt state.');
   if(session)requireId(session);need(typeof note==='string'&&note.length<=1000,'Receipt note exceeds 1000 characters.');
   const message=(await messages()).items.find(m=>m.id===id);need(message&&addressed(message,agent),'Only the recipient can acknowledge this message.');
   const old=(await latest(agent)).get(id);if(old?.state===state&&old.note===note&&old.session===session)return {added:false};
   need(old?.state!=='handled'||state==='handled','A handled message cannot return to an earlier state.');
   await mkdir(at('receipts'),{recursive:true,mode:0o700});await appendFile(at('receipts',agent+'.jsonl'),JSON.stringify({id,state,at:iso(),session,note})+'\n',{mode:0o600});return {added:true};
  },
  async wait(agent,{everyMs=60000,maxWakes=6,timeoutMs=Infinity,signal}={}){
   requireId(agent);need(agent!=='all','Choose a recipient.');
   need(Number.isInteger(everyMs)&&everyMs>=1&&Number.isInteger(maxWakes)&&maxWakes>=0&&maxWakes<=100&&(Number.isFinite(timeoutMs)||timeoutMs===Infinity)&&timeoutMs>=0,'Invalid watcher settings.');
   const began=Date.now();let held='timeout';
   for(;;){
    signal?.throwIfAborted();const unread=await api.inbox(agent);
    if(unread.length){
     if(await paused())held='paused';
     else{
      const wakes=await wakeRecords(agent),clock=+now(),recent=wakes.filter(w=>!w.cancelled&&clock-Date.parse(w.at)<3600000).length;
      if(recent>=maxWakes)held='wake-limit';
      else{
       const next=Math.max(0,...wakes.map(w=>w.sequence))+1;
       const path=at('wakes',agent,String(next).padStart(12,'0')+'.json');
       if(await publish(path,JSON.stringify({at:iso(),ids:unread.map(m=>m.id)})+'\n')){
        // A pause created during reservation still prevents notification.
        if(await paused()){await publish(path+'.cancelled',iso()+'\n');return {reason:'paused',ids:unread.map(m=>m.id)};}
        return {reason:'mail',ids:unread.map(m=>m.id)};
       }
       continue;
      }
     }
    }
    if(Date.now()-began>=timeoutMs)return {reason:held,ids:unread.map(m=>m.id)};
    await new Promise((done,reject)=>{const timer=setTimeout(finish,Math.min(everyMs,Math.max(1,timeoutMs-(Date.now()-began))));function finish(){signal?.removeEventListener('abort',abort);done();}function abort(){clearTimeout(timer);signal?.removeEventListener('abort',abort);reject(signal.reason);}signal?.addEventListener('abort',abort,{once:true});if(signal?.aborted)abort();});
   }
  },
  async claim(agent,session,name,minutes=30){
   [agent,session,name].forEach(requireId);need(Number.isFinite(minutes)&&minutes>0&&minutes<=1440,'Claim duration must be 1–1440 minutes.');
   for(;;){const held=await currentClaim(name);if(held&&!held.released)return {ok:held.agent===agent&&held.session===session,held};
    const sequence=(held?.sequence??0)+1,record={agent,session,name,token:randomUUID(),at:iso(),until:new Date(+now()+minutes*60000).toISOString()};
    if(await publish(at('claims',name,String(sequence).padStart(12,'0')+'.json'),JSON.stringify(record)+'\n'))return {ok:true,held:{...record,sequence,released:false,expired:false}};
   }
  },
  async release(agent,session,name){
   [agent,session,name].forEach(requireId);const held=await currentClaim(name);need(held&&!held.released,'No active claim.');
   need(agent==='human'||held.agent===agent&&held.session===session,'Only the holder session or a human can release this claim.');
   return {released:await publish(at('claims',name,held.token+'.released'),JSON.stringify({agent,session,at:iso()})+'\n')};
  },
  async claims(){const dirs=await readdir(at('claims'),{withFileTypes:true}).catch(e=>absent(e,[]));return (await Promise.all(dirs.filter(e=>e.isDirectory()&&valid(e.name)).map(e=>currentClaim(e.name)))).filter(c=>c&&!c.released);},
  async pause(on=true){if(on)await publish(at('PAUSED'),iso()+'\n');else await unlink(at('PAUSED')).catch(e=>absent(e));},
  async status(){
   const {items,issues}=await messages(),catalog=await api.endpoints(),route=(m,side)=>{const known=catalog.find(p=>p.id===m[side])??{},recorded=endpointFromHeaders(m,side);return {...known,...Object.fromEntries(Object.entries(recorded).filter(([,v])=>v!=null&&v!=='')),id:m[side]};},receiptAgents=(await names(at('receipts'))).filter(e=>e.name.endsWith('.jsonl')).map(e=>e.name.slice(0,-6)).filter(valid),agents=[...new Set([...items.filter(m=>m.imported!=='true').flatMap(m=>[m.from,m.to]),...catalog.map(p=>p.id),...receiptAgents].filter(a=>a!=='all'))];
   const by=new Map(await Promise.all(agents.map(async a=>[a,await latest(a)]))),wakes=new Map();
   for(const agent of agents)for(const w of await wakeRecords(agent))if(!w.cancelled)for(const id of w.ids){const key=agent+'\0'+id;wakes.set(key,(wakes.get(key)??0)+1);}
   const rows=items.flatMap(m=>(m.to==='all'?(agents.some(a=>a!==m.from)?agents.filter(a=>a!==m.from):['all']):[m.to]).map(recipient=>({id:m.id,from:m.from,to:recipient,fromEndpoint:route(m,'from'),toEndpoint:{...route(m,'to'),id:recipient},broadcast:m.to==='all',subject:m.subject,body:m.body,thread:m.thread||m.in_reply_to||m.id,replyToIds:m.in_reply_to?[m.in_reply_to]:[],createdAt:m.imported==='true'?(m.source_created_at||''):m.created_at,timeSource:m.imported==='true'?'source':m.timeSource,state:by.get(recipient)?.get(m.id)?.state??'unknown',receiptState:by.get(recipient)?.get(m.id)?.state??null,source:m.source_type||'mailbox',url:m.source_url||null,sourceKey:m.source_key||null,sourceVersionAt:m.source_version_at||'',importedAt:m.imported_at||'',resolved:m.source_resolved==='true',conversationId:m.source_conversation_id||null,conversationLabel:m.source_conversation_label||null,projects:(()=>{try{return JSON.parse(m.source_projects||'[]');}catch{return [];}})(),responseExpectedRecorded:m.protocol_version==='1'||m.imported!=='true'&&['true','false'].includes(m.needs_response),needsResponse:m.needs_response==='false'?false:m.needs_response==='true'?true:m.protocol_version==='1'?m.kind!=='reply':m.kind==='request'||recipient==='human'||by.get(recipient)?.get(m.id)?.state==='waiting-on-human',discussionCount:Number(m.source_discussion_count)||0,wakeAttempts:wakes.get(recipient+'\0'+m.id)??0})));
   const originals=new Map(items.map(m=>[m.id,m]));for(const row of rows){const original=originals.get(row.id);if(original?.reply_to_ids)try{row.replyToIds=JSON.parse(original.reply_to_ids);}catch{}}
   const current=new Map();for(const row of rows)if(row.sourceKey){const key=row.sourceKey+'\0'+row.to,old=current.get(key);if(!old||row.sourceVersionAt>old.sourceVersionAt||row.sourceVersionAt===old.sourceVersionAt&&row.importedAt>old.importedAt)current.set(key,row);}
   const aliases=new Map(rows.filter(r=>r.sourceKey).map(r=>[r.id,current.get(r.sourceKey+'\0'+r.to)?.id??r.id]));
   const visible=rows.filter(r=>!r.sourceKey||current.get(r.sourceKey+'\0'+r.to)===r).map(r=>({...r,replyToIds:r.replyToIds.map(id=>aliases.get(id)??id)}));
   return {items:correlateMessages(visible),issues,claims:await api.claims(),paused:await paused()};
  },
  async export(){const {items,issues}=await messages();return items.map(m=>`## ${m.subject}\n\n${m.from} → ${m.to} · ${m.created_at}${m.in_reply_to?' · reply to '+m.in_reply_to:''}\n\n${m.body}\n`).join('\n')+(issues.length?'\nSkipped files: '+issues.map(i=>i.file).join(', ')+'\n':'');}
 };
 return api;
}
