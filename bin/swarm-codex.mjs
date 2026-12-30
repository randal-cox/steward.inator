import {createReadStream} from 'node:fs';import {stat} from 'node:fs/promises';import {createInterface} from 'node:readline';import {createZstdDecompress} from 'node:zlib';import {createHash} from 'node:crypto';import {basename} from 'node:path';
const id=value=>createHash('sha256').update(value).digest('hex').slice(0,24);
export function nativeMessage(record,thread,endpoints){
 const payload=record?.payload,item=payload?.type==='item_completed'?payload.item:null;
 if(item?.type!=='McpToolCall'||!/(?:^|__)send_message_to_thread$/.test(item.tool??''))return null;
 if(/fail|error|cancel/i.test(item.status??'')||item.result?.isError)return null;
 let args=item.arguments;try{if(typeof args==='string')args=JSON.parse(args);}catch{return null;}
 if(typeof args?.threadId!=='string'||typeof args.prompt!=='string'||!args.prompt.trim()||!Number.isFinite(Date.parse(record.timestamp)))return null;
 const origin=payload.thread_id??thread.id;
 const source=endpoints.get(origin)??{id:origin,project:null,thread:null,provider:'codex'},target=endpoints.get(args.threadId)??{id:args.threadId,provider:'codex',project:null,thread:null};
 return {id:'native-'+id(origin+'\0'+item.id),from:source.id,to:target.id,fromEndpoint:source,toEndpoint:target,subject:args.prompt.trim().split('\n')[0].slice(0,160),body:args.prompt,createdAt:new Date(record.timestamp).toISOString(),timeSource:'codex-tool-event',replyToIds:[],state:'unknown',source:'codex',deliveryState:'sent',nativeCallId:item.id};
}
export async function readNativeMessages(inventory,files={},signal,now=Date.now()){
 const endpoints=new Map(inventory.threads.map(t=>[t.id,{id:t.id,project:inventory.projects.find(p=>p.id===t.projectId)?.name??basename(t.cwd||'Unknown project'),thread:t.title||'Untitled thread',provider:'codex'}]));
 const eligible=inventory.threads.filter(t=>t.rollout_path&&t.updated>=now-90*86400000).sort((a,b)=>b.updated-a.updated),chosen=eligible.slice(0,120);let missing=0,partial=chosen.length<eligible.length;
 for(const t of chosen){
  if(signal?.aborted){partial=true;break;}let path=t.rollout_path;
  try{let info;try{info=await stat(path);}catch(e){if(e.code!=='ENOENT')throw e;path+='.zst';info=await stat(path);}
   if(files[path]?.size===info.size&&files[path]?.mtimeMs===info.mtimeMs)continue;
   const messages=[],input=createReadStream(path,{signal}),stream=path.endsWith('.zst')?input.pipe(createZstdDecompress()):input;if(stream!==input)input.on('error',e=>stream.destroy(e));
   try{for await(const line of createInterface({input:stream,crlfDelay:Infinity})){if(!line.includes('send_message_to_thread')||!line.includes('McpToolCall'))continue;let record;try{record=JSON.parse(line);}catch{continue;}const m=nativeMessage(record,t,endpoints);if(m)messages.push(m);}}
   finally{stream.destroy();input.destroy();}
   files[path]={size:info.size,mtimeMs:info.mtimeMs,messages};
  }catch{missing++;partial=true;}
 }
 return {files,messages:[...new Map(Object.values(files).flatMap(f=>f.messages??[]).map(m=>[m.id,m])).values()],partial,missing,scanned:chosen.length,total:eligible.length};
}

// Native sends have no reply-to key. A later reverse-route message is weaker
// evidence than an explicit reply link; retain that distinction in the view.
export function nativeResponses(messages){
 const routes=new Map();for(const m of messages){const key=m.from+'\0'+m.to;if(!routes.has(key))routes.set(key,[]);routes.get(key).push(m);}
 for(const group of routes.values())group.sort((a,b)=>a.createdAt.localeCompare(b.createdAt));
 return messages.map(m=>{const later=routes.get(m.to+'\0'+m.from)?.find(r=>r.createdAt>m.createdAt);return later?{...m,responded:true,responseEvidence:'later-reverse-message',responseIds:[later.id],state:['handled','closed','waiting-on-human','rate-limited'].includes(m.state)?m.state:'response-observed'}:m;});
}
