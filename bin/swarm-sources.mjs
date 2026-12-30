import {archiveMessages} from './swarm-archive.mjs';
import {readFile,writeFile,rename,mkdir} from 'node:fs/promises';import {dirname,join} from 'node:path';import {randomUUID} from 'node:crypto';
import {readSwarmSnapshot} from './swarm-snapshot.mjs';import {readGithubMailbox,readGithubIssues,githubJson} from './swarm-github.mjs';import {readNativeMessages,nativeResponses} from './swarm-codex.mjs';import {correlateMessages} from './swarm-messages.mjs';
const json=async(path,fallback)=>readFile(path,'utf8').then(JSON.parse,e=>{if(e.code==='ENOENT')return fallback;throw e;});
export function createSwarmReader({directory,cachePath,inventory,fetchJson=githubJson,now=()=>new Date()}={}){
 let cache={},loaded=false,pending;
 async function collect(force){
  const local=await readSwarmSnapshot(directory);let config;
  try{config=await json(join(directory,'sources.json'),{});}catch{return {...local,issues:[...local.issues,{error:'Invalid message-source configuration.'}]};}
  if(!loaded){try{cache=await json(cachePath,{});}catch{cache={};}loaded=true;}
  if(!config||typeof config!=='object'||Array.isArray(config))return {...local,issues:[...local.issues,{error:'Invalid message-source configuration.'}]};
  if(config.github!==undefined&&!Array.isArray(config.github))return {...local,issues:[...local.issues,{error:'Invalid GitHub source list.'}]};
  const localItems=local.items.map(m=>{const enrich=(side)=>{const current=m[side+'Endpoint']??{id:m[side]},declared=config.localEndpoints?.[current.id];return declared?{...declared,...Object.fromEntries(Object.entries(current).filter(([,v])=>v!=null&&v!=='')),id:current.id,metadataSource:'source-config'}:current;};return {...m,fromEndpoint:enrich('from'),toEndpoint:enrich('to')};});
  let items=[...localItems];const sources=[{kind:'mailbox',label:'Local messages',status:local.status,count:local.items.filter(m=>m.source==='mailbox').length}],at=now().toISOString();let dirty=false;
  await Promise.all((config.github??[]).map(async source=>{
   if(!source||typeof source!=='object'||typeof source.repository!=='string'){sources.push({kind:'github',label:'GitHub messages',status:'unavailable'});return;}
   const key=source.repository+'/'+(source.kind==='issues'?'issues:'+source.label:source.path),old=cache[key]??{};let status='ready';
   if(force||!old.checkedAt||+now()-Date.parse(old.checkedAt)>300000){
    try{const signal=AbortSignal.timeout(20000),result=await (source.kind==='issues'?readGithubIssues:readGithubMailbox)(source,old.files??{},route=>fetchJson(route,{signal}));cache[key]={...result,checkedAt:at};dirty=true;}
    catch{status='unavailable';}
   }
   items.push(...(cache[key]?.messages??[]));sources.push({kind:'github',label:source.repository+'/'+(source.kind==='issues'?'issues:'+source.label:source.path),status:status==='ready'&&cache[key]?.partial?'partial':status,checkedAt:cache[key]?.checkedAt??null,count:cache[key]?.messages?.length??null});
  }));
  if(config.codex===true&&inventory){
   try{const inv=await inventory(),result=await readNativeMessages(inv,cache.native?.files??{},AbortSignal.timeout(10000),+now());cache.native={...result,checkedAt:at};dirty=true;items.push(...result.messages);sources.push({kind:'codex',label:'Codex thread messages (experimental)',status:result.partial?'partial':'experimental',count:result.messages.length,checkedAt:at});}
   catch{items.push(...(cache.native?.messages??[]));sources.push({kind:'codex',label:'Codex thread messages',status:'unavailable',count:cache.native?.messages?.length??null});}
  }
  if(dirty&&cachePath){try{await mkdir(dirname(cachePath),{recursive:true});const temp=cachePath+'.'+randomUUID()+'.tmp';await writeFile(temp,JSON.stringify(cache)+'\n',{mode:0o600});await rename(temp,cachePath);}catch{sources.push({kind:'cache',label:'Message cache',status:'unavailable'});}}
  const external=items.filter(m=>m.source!=='mailbox'&&!m.sourceKey);
  if(external.length){try{await archiveMessages(directory,external,now());const updated=await readSwarmSnapshot(directory);items=updated.items.map(m=>{const existing=localItems.find(x=>x.id===m.id);return existing&&!m.sourceKey?existing:m;});}catch{sources.push({kind:'archive',label:'Local message archive',status:'unavailable'});}}
  const nativeById=new Map(nativeResponses(items.filter(m=>m.source==='codex')).map(m=>[m.id,m]));
  return {...local,status:items.length||local.status==='ready'||config.github?.length||config.codex?'ready':local.status,items:correlateMessages(items).map(m=>m.source==='codex'?(nativeById.get(m.id)??m):m),sources};
 }
 return function read({force=false}={}){return pending??=(collect(force).finally(()=>{pending=null;}));};
}
