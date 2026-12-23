import {readdir,readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
const args=process.argv.slice(2),index=args.indexOf('--to');
const recipient=index<0?'all':args[index+1];
if(!['codex','claude','human','all'].includes(recipient))throw Error('Use --to codex, claude, human or all.');
const dirIndex=args.indexOf('--dir');
const folder=dirIndex<0?process.env.STEWARD_MAILBOX_DIR:args[dirIndex+1];
if(dirIndex>=0&&!folder)throw Error('--dir needs a shared mailbox path.');
const dir=folder?pathToFileURL(resolve(folder,'messages')+'/'):new URL('../llm-mailbox/messages/',import.meta.url);
const entries=await readdir(dir,{withFileTypes:true}).catch(error=>{if(error.code==='ENOENT'){console.log('No local mailbox at '+dir.pathname);return [];}throw error;});const messages=[];
for(const file of entries.filter(e=>e.isFile()&&e.name.endsWith('.md'))){
 const text=await readFile(new URL(file.name,dir),'utf8'),header=text.match(/^---\r?\n([\s\S]*?)\r?\n---/);
 if(!header)throw Error('Missing mailbox header: '+file.name);
 const fields=Object.fromEntries(header[1].split(/\r?\n/).filter(Boolean).map(line=>{const i=line.indexOf(':');if(i<0)throw Error('Invalid mailbox header: '+file.name);return [line.slice(0,i).trim(),line.slice(i+1).trim()];}));
 if(!fields.id||!fields.from||!fields.to||!fields.subject||!Number.isFinite(Date.parse(fields.created_at)))throw Error('Incomplete mailbox header: '+file.name);
 if(recipient==='all'||fields.to===recipient||fields.to==='all')messages.push({...fields,file:file.name});
}
messages.sort((a,b)=>a.created_at.localeCompare(b.created_at)||a.file.localeCompare(b.file));
for(const m of messages)console.log(`${m.created_at}  ${m.from} → ${m.to}  ${m.subject}\n  ${new URL(m.file,dir).pathname}${m.in_reply_to?'\n  replies to '+m.in_reply_to:''}`);
if(!messages.length)console.log('No messages for '+recipient+'.');
