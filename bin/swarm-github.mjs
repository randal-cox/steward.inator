import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {createHash} from 'node:crypto';
const execute=promisify(execFile);
const safeRepository=value=>typeof value==='string'&&/^[\w.-]+\/[\w.-]+$/.test(value);
const hash=value=>createHash('sha256').update(value).digest('hex').slice(0,24);
const plain=value=>String(value??'').trim().replace(/^\*\*|\*\*$/g,'');
function participant(value,source){
 const raw=plain(value),declared=(Array.isArray(source.participants)?source.participants:[]).find(p=>p&&typeof p.contains==='string'&&raw.toLowerCase().includes(p.contains.toLowerCase()));
 if(declared)return {id:declared.id,project:declared.project??null,thread:declared.thread??null,provider:declared.provider??null,label:declared.label??([declared.project,declared.thread].filter(Boolean).join(' · ')||raw),metadataSource:'source-config'};
 const project=/\b([\w.-]+\.inator)\b/i.exec(raw)?.[1]?.toLowerCase()??null,provider=/\bclaude\b/i.test(raw)?'claude':/\bcodex\b/i.test(raw)?'codex':null;
 return {id:project??(raw?raw.toLowerCase().replace(/[^a-z0-9]+/g,'-'):source.repository),project,thread:null,provider,label:project||raw||'Not recorded'};
}
export function parseGithubMessage({text,path,repository,at,url,participants=[]}){
 const headers={};for(const line of text.split(/\r?\n/).slice(0,28)){
  const match=/^\s*(?:\*\*)?([\w -]+)(?:\*\*)?\s*:\s*(?:\*\*)?\s*(.+)$/.exec(line);if(match)headers[match[1].trim().toLowerCase().replace(/ /g,'_')]=plain(match[2]);
 }
 const key=path.split('/').at(-1).replace(/\.md$/i,''),id='github-'+hash(repository+'\0'+path);
 const title=/^#\s+(.+)$/m.exec(text)?.[1]??headers.subject??headers.topic??key;
 const references=headers['in-reply-to']??headers.in_reply_to??headers.reply_to??'';
 return {id,externalId:key,repository,path,source:'github',url:url||`https://github.com/${repository}/blob/HEAD/${path}`,subject:title,body:text,from:participant(headers.from,{repository,participants}).id,to:participant(headers.to,{repository,participants}).id,fromEndpoint:participant(headers.from,{repository,participants}),toEndpoint:participant(headers.to,{repository,participants}),replyReferences:references,replyToIds:[],state:'unknown',createdAt:at??'',timeSource:at?'github-commit':'unrecorded'};
}
export function linkGithubReplies(items){
 return items.map(item=>{
  if(!item.replyReferences)return item;const reference=item.replyReferences.toLowerCase(),matches=[];
  for(const parent of items){
   if(parent.repository!==item.repository||parent.id===item.id)continue;
   const stem=parent.externalId.toLowerCase(),prefix=/^([a-z][a-z0-9-]*-)(\d+)/.exec(stem);
   const token=prefix?prefix[0]:stem;
   if(reference.includes(stem)||new RegExp('\\b'+token.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'\\b').test(reference)){matches.push(parent.id);continue;}
   if(prefix){const range=new RegExp(prefix[1].replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'(\\d+)\\s*(?:through|to|–|—|\\.\\.|-)\\s*(?:'+prefix[1].replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+')?(\\d+)','i').exec(reference);if(range&&Number(prefix[2])>=Number(range[1])&&Number(prefix[2])<=Number(range[2]))matches.push(parent.id);}
  }
  return {...item,replyToIds:matches};
 });
}
export async function githubJson(route,{signal}={}){
 const {stdout}=await execute('gh',['api',route],{timeout:15000,maxBuffer:8*1024*1024,signal});return JSON.parse(stdout);
}
export async function readGithubMailbox(source,cache={},fetchJson=githubJson){
 if(!safeRepository(source.repository)||typeof source.path!=='string'||source.path.split('/').some(p=>p==='..'||p==='.')||source.path.startsWith('/'))throw Error('Invalid GitHub mailbox source.');
 const path=source.path.replace(/\/$/,''),encoded=path.split('/').map(encodeURIComponent).join('/');
 const entries=await fetchJson(`repos/${source.repository}/contents/${encoded}`),files={},messages=[];let partial=false;
 if(!Array.isArray(entries))throw Error('GitHub mailbox is not a folder.');
 for(let index=0;index<entries.length;index+=4){
  const batch=entries.slice(index,index+4).filter(f=>f.type==='file'&&/\.md$/i.test(f.name)&&f.name.toLowerCase()!=='readme.md');
  const results=await Promise.allSettled(batch.map(async entry=>{
   const old=cache[entry.path];if(old?.sha===entry.sha)return [entry.path,{...old,message:{...old.message,...parseGithubMessage({text:old.message.body,path:entry.path,repository:source.repository,at:old.message.createdAt,url:old.message.url||entry.html_url,participants:source.participants}),blobSha:entry.sha}}];
   const fileRoute=entry.path.split('/').map(encodeURIComponent).join('/');
   const [blob,commits]=await Promise.all([fetchJson(`repos/${source.repository}/contents/${fileRoute}`),fetchJson(`repos/${source.repository}/commits?path=${encodeURIComponent(entry.path)}&per_page=1`)]);
   if(blob.sha&&blob.sha!==entry.sha)throw Error('GitHub message changed during reading.');
   if(blob.encoding!=='base64')throw Error('Unsupported GitHub message encoding.');
   const text=Buffer.from(blob.content,'base64').toString('utf8');if(Buffer.byteLength(text)>1048576)throw Error('GitHub message exceeds 1 MiB.');
   return [entry.path,{sha:entry.sha,message:parseGithubMessage({text,path:entry.path,repository:source.repository,at:commits[0]?.commit?.committer?.date,url:commits[0]?.sha?`https://github.com/${source.repository}/blob/${commits[0].sha}/${entry.path}`:entry.html_url,participants:source.participants}),blobSha:entry.sha,commitSha:commits[0]?.sha??null}];
  }));for(const [i,result] of results.entries()){if(result.status==='fulfilled'){const [file,value]=result.value;value.message={...value.message,blobSha:value.sha,commitSha:value.commitSha??value.message.commitSha??null};files[file]=value;messages.push(value.message);}else{partial=true;const old=cache[batch[i].path];if(old){files[batch[i].path]=old;messages.push(old.message);}}}
 }
 return {files,messages:linkGithubReplies(messages),partial};
}

export async function readGithubIssues(source,cache={},fetchJson=githubJson){
 if(!safeRepository(source.repository)||typeof source.label!=='string'||!source.label)throw Error('Invalid GitHub issue mailbox.');
 const issues=await fetchJson(`repos/${source.repository}/issues?labels=${encodeURIComponent(source.label)}&state=all&per_page=100`),files={},messages=[];let partial=issues.length>=100;
 const project=source.project??source.repository.split('/').at(-1);
 for(const issue of issues.filter(i=>!i.pull_request)){
  const key=String(issue.number),previous=cache[key];
  if(previous?.schema===2&&previous?.updatedAt===issue.updated_at&&previous?.state===issue.state){files[key]=previous;messages.push(...previous.messages);continue;}
  try{
   const comments=issue.comments?await fetchJson(`repos/${source.repository}/issues/${issue.number}/comments?per_page=100`):[];
   if(comments.length>=100)partial=true;
   const conversationId='github-issue-'+hash(source.repository+'#'+issue.number),conversationLabel=project+' #'+issue.number+' · '+source.label;
   const entries=[{...issue,body:issue.body??'',isRoot:true},...comments];
   const converted=entries.map(entry=>{
    const message=parseGithubMessage({text:entry.body??'',path:'issues/'+issue.number+'/'+entry.id+'.md',repository:source.repository,at:entry.created_at??entry.updated_at,url:entry.html_url,participants:source.participants});
    if(!/^\s*(?:\*\*)?From(?:\*\*)?\s*:/im.test(entry.body??''))message.fromEndpoint={id:'github-author-'+hash(source.repository+'#'+entry.id),project:null,thread:null,provider:null,label:'Author not recorded'};
    if(!/^\s*(?:\*\*)?To(?:\*\*)?\s*:/im.test(entry.body??''))message.toEndpoint={id:conversationId,project,thread:'#'+issue.number,provider:null,label:conversationLabel};
    return {...message,id:'github-post-'+hash(source.repository+'#'+entry.id),from:message.fromEndpoint.id,to:message.toEndpoint.id,subject:entry.isRoot?issue.title:'Re: '+issue.title,conversationId,conversationLabel,projects:[project,source.peerProject??source.label,...(source.extraProjects??[])],versionAt:issue.updated_at,resolved:issue.state==='closed',state:issue.state==='closed'?'closed':'unknown',resolutionEvidence:issue.state==='closed'?'github-issue-closed':null,discussionCount:entry.isRoot?comments.length:0,needsResponse:entry.isRoot&&issue.state==='open'&&comments.length===0};
   });
   files[key]={schema:2,updatedAt:issue.updated_at,state:issue.state,messages:converted};messages.push(...converted);
  }catch{partial=true;if(previous){files[key]=previous;messages.push(...previous.messages);}}
 }
 return {files,messages,partial};
}
