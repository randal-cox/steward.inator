import {createReadStream} from 'node:fs';
import {readFile,stat,writeFile,rename} from 'node:fs/promises';
import {createInterface} from 'node:readline';
import {createZstdDecompress} from 'node:zlib';
import {createHash} from 'node:crypto';
import {basename} from 'node:path';

// Only hashes, roles and counts are cached or returned; never conversation text.
const version=3;
const automatic=/^\s*(?:# AGENTS\.md instructions|<(?:heartbeat|environment_context|permissions|codex_delegation|turn_aborted|subagent_notification|in-app-browser-context|codex_internal_context|external_[\w-]+)\b)/;
const segmenter=new Intl.Segmenter('en',{granularity:'word'});
export function messageReading(record) {
  const p=record.payload;
  if(record.type!=='response_item'||p?.type!=='message'||!['user','assistant'].includes(p.role))return null;
  if(p.role==='assistant'&&p.channel&&!['final','commentary'].includes(p.channel))return null;
  let text=(p.content??[]).filter(x=>['input_text','output_text','text'].includes(x.type)).map(x=>x.text??'').join('\n');
  if(p.role==='user') {
    if(automatic.test(text))return null;
    const reply=text.match(/^\s*<send_user_message_question_reply>\s*([\s\S]*?)\s*<\/send_user_message_question_reply>\s*$/);
    if(reply){try{text=JSON.parse(reply[1]).map(x=>typeof x.answer==='string'?x.answer:'').join('\n');}catch{return null;}}
    text=text.replace(/<(external_[\w-]+|environment_context|permissions|in-app-browser-context|codex_internal_context)\b[^>]*>[\s\S]*?<\/\1>/g,'');
  }
  const words=Array.from(segmenter.segment(text)).filter(x=>x.isWordLike).length;
  if(!words)return null;
  return {at:Number.isFinite(Date.parse(record.timestamp))?new Date(record.timestamp).toISOString():null,id:createHash('sha256').update(record.timestamp+'\0'+p.role+'\0'+text).digest('hex'),role:p.role,words};
}

export async function createConversationReader(cachePath) {
  let files={};
  try {const c=JSON.parse(await readFile(cachePath,'utf8'));if(c.version===version)files=c.files??{};}catch(e){if(e.code!=='ENOENT'&&!(e instanceof SyntaxError))throw e;}
  return async function readConversationVolume(threads,inventory,signal,timeZone='UTC') {
    const groups=new Map();let dirty=false;
    const dayFormat=new Intl.DateTimeFormat('en-CA',{timeZone,year:'numeric',month:'2-digit',day:'2-digit'});
    for(const thread of threads) {
      signal?.throwIfAborted();
      const key=thread.projectId??thread.cwd;
      if(!groups.has(key))groups.set(key,{id:key,name:inventory.projects.find(p=>p.id===thread.projectId)?.name??basename(thread.cwd),myWords:0,yourWords:0,chatCount:0,unavailableChats:0,seen:new Set(),days:new Set()});
      const group=groups.get(key);group.chatCount++;
      let path=thread.rollout_path;
      try {
        let fingerprint;
        try {fingerprint=await stat(path);}catch(e){if(e.code!=='ENOENT')throw e;path+='.zst';fingerprint=await stat(path);}
        let cached=files[path];
        if(cached?.size!==fingerprint.size||cached?.mtimeMs!==fingerprint.mtimeMs||!Array.isArray(cached.messages)) {
          const messages=[],legacy=[];
          const input=createReadStream(path,{signal});
          const content=path.endsWith('.zst')?input.pipe(createZstdDecompress()):input;
          if(content!==input)input.on('error',e=>content.destroy(e));
          const lines=createInterface({input:content,crlfDelay:Infinity});
          try {
            for await(const line of lines) {
              if(!line.includes('"response_item"')&&!line.includes('"user_message"')&&!line.includes('"agent_message"'))continue;
              let record;try{record=JSON.parse(line);}catch{continue;}
              const reading=messageReading(record);if(reading)messages.push(reading);
              if(record.type==='event_msg'&&['user_message','agent_message'].includes(record.payload?.type)) {
                const role=record.payload.type==='user_message'?'user':'assistant';
                const fallback=messageReading({type:'response_item',timestamp:record.timestamp,payload:{type:'message',role,content:[{type:'text',text:record.payload.message??''}]}});
                if(fallback)legacy.push(fallback);
              }
            }
          }finally{lines.close();content.destroy();input.destroy();}
          for(const role of ['user','assistant'])if(!messages.some(m=>m.role===role))messages.push(...legacy.filter(m=>m.role===role));
          cached={size:fingerprint.size,mtimeMs:fingerprint.mtimeMs,messages};files[path]=cached;dirty=true;
        }
        for(const m of cached.messages) {
          if(group.seen.has(m.id))continue;
          if(m.role==='user'&&m.at)group.days.add(dayFormat.format(new Date(m.at)));
          group.seen.add(m.id);group[m.role==='user'?'myWords':'yourWords']+=m.words;
        }
      }catch(error){if(signal?.aborted)throw error;group.unavailableChats++;}
    }
    if(dirty){await writeFile(cachePath+'.tmp',JSON.stringify({version,files})+'\n',{mode:0o600});await rename(cachePath+'.tmp',cachePath);}
    return {projects:[...groups.values()].map(({seen,days,...g})=>({...g,activeDays:days.size})),observedAt:new Date().toISOString()};
  };
}

export function projectHistories(scoped,inventory) {
  const keys=new Set(scoped.map(t=>t.projectId??t.cwd));
  return inventory.threads.filter(t=>keys.has(t.projectId??t.cwd));
}
