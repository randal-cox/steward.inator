import {defaultMailboxDirectory} from './swarm-location.mjs';
import {createMailbox} from './swarm-mailbox.mjs';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {randomUUID} from 'node:crypto';
export async function run(args=process.argv.slice(2)){
 const options={},pos=[],allowed=new Set(['dir','id','reply-to','thread','session','note','interval','timeout','max-wakes','minutes','from-project','from-thread','from-provider','from-label','to-project','to-thread','to-provider','to-label','project','provider','label','response']);
 for(let i=0;i<args.length;i++){
  if(args[i].startsWith('--')){const key=args[i].slice(2);if(!allowed.has(key))throw Error('Unknown option --'+key+'.');if(!args[i+1]||args[i+1].startsWith('--'))throw Error('--'+key+' needs a value.');options[key]=args[++i];}
  else pos.push(args[i]);
 }
 const [command,...a]=pos,box=createMailbox(resolve(options.dir||defaultMailboxDirectory()));
 const show=result=>console.log(typeof result==='string'?result:JSON.stringify(result,null,2));
 const number=(key,fallback)=>options[key]===undefined?fallback:Number(options[key]);
 const stdin=async()=>{let text='';for await(const chunk of process.stdin){text+=chunk;if(Buffer.byteLength(text)>16384)throw Error('Message exceeds 16 KiB.');}return text;};
 switch(command){
  case 'register':return show(await box.registerEndpoint({id:a[0],project:options.project,thread:options.thread,provider:options.provider,label:options.label}));
  case 'endpoints':return show(await box.endpoints());
  case 'send':if(options.response&&!['required','none'].includes(options.response))throw Error('Use --response required or --response none.');return show(await box.send({id:options.id||'mail-'+randomUUID(),from:a[0],to:a[1],subject:a[2],body:await stdin(),...(options.response?{needsResponse:options.response==='required'}:{}),in_reply_to:options['reply-to']||'',thread:options.thread||'',fromEndpoint:Object.fromEntries(['project','thread','provider','label'].map(k=>[k,options['from-'+k]])),toEndpoint:Object.fromEntries(['project','thread','provider','label'].map(k=>[k,options['to-'+k]]))}));
  case 'inbox':return show(await box.inbox(a[0]));
  case 'unhandled':return show(await box.unhandled(a[0]));
  case 'receipt':return show(await box.receipt(a[0],a[1],a[2],{session:options.session||'',note:options.note||''}));
  case 'status':return show(await box.status());
  case 'wait':return show(await box.wait(a[0],{everyMs:number('interval',60)*1000,timeoutMs:number('timeout',0)===0?Infinity:number('timeout',0)*1000,maxWakes:number('max-wakes',6)}));
  case 'claim':return show(await box.claim(a[0],a[1],a[2],number('minutes',30)));
  case 'release':return show(await box.release(a[0],a[1],a[2]));
  case 'pause':await box.pause();return show({paused:true});
  case 'resume':await box.pause(false);return show({paused:false});
  case 'export':return show(await box.export());
  default:throw Error('Commands: register, endpoints, send, inbox, unhandled, receipt, status, wait, claim, release, pause, resume, export. Select a folder with --dir.');
 }
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))run().catch(error=>{console.error(error.message);process.exitCode=1;});
