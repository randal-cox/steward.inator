import {mkdir,writeFile,link,unlink,lstat} from 'node:fs/promises';import {join} from 'node:path';import {createHash,randomUUID} from 'node:crypto';
const digest=value=>createHash('sha256').update(value).digest('hex').slice(0,28);
const identifier=value=>typeof value==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.-]{0,159}$/.test(value);
const safeId=value=>identifier(value)?value:'endpoint-'+digest(String(value));
const line=value=>String(value??'').replace(/[\r\n]/g,' ').slice(0,500);
export async function archiveMessages(directory,messages,now=new Date()){
 if(!messages.length)return {added:0};
 const ids=new Map(messages.map(m=>[m.id,'import-'+digest(JSON.stringify([m.source,m.id,m.body,m.createdAt,m.resolved??false,m.versionAt,m.subject,m.replyToIds,m.projects,m.needsResponse,m.discussionCount,...['fromEndpoint','toEndpoint'].map(k=>['id','project','thread','provider','label'].map(f=>m[k]?.[f]??null))]))]));
 const path=join(directory,'messages');await mkdir(path,{recursive:true,mode:0o700});let added=0;
 for(let offset=0;offset<messages.length;offset+=12)await Promise.all(messages.slice(offset,offset+12).map(async m=>{
  const fields={id:ids.get(m.id),from:safeId(m.fromEndpoint?.id??m.from),to:safeId(m.toEndpoint?.id??m.to),subject:line(m.subject),created_at:Number.isFinite(Date.parse(m.createdAt))?m.createdAt:'',imported:'true',imported_at:now.toISOString(),source_key:m.source+':'+m.id,source_type:m.source,source_url:m.url??'',source_created_at:m.createdAt??'',source_version_at:m.versionAt??m.createdAt??'',source_resolved:String(m.resolved===true),needs_response:String(m.needsResponse===true),source_discussion_count:String(m.discussionCount??0),source_conversation_id:m.conversationId??'',source_conversation_label:m.conversationLabel??'',source_projects:JSON.stringify(m.projects??[]),reply_to_ids:JSON.stringify((m.replyToIds??[]).map(id=>ids.get(id)??id)),source_blob:m.blobSha??'',source_commit:m.commitSha??''};
  for(const side of ['from','to'])for(const key of ['project','thread','provider','label'])if(m[side+'Endpoint']?.[key])fields[side+'_'+key]=line(m[side+'Endpoint'][key]);
  const text='---\n'+Object.entries(fields).map(([k,v])=>k+': '+(['reply_to_ids','source_projects'].includes(k)?v:line(v))).join('\n')+'\n---\n\n'+String(m.body??'')+'\n',file=join(path,fields.id+'.md'),temp=file+'.'+randomUUID()+'.tmp';
  if(await lstat(file).then(info=>info.isFile(),error=>{if(error.code==='ENOENT')return false;throw error;}))return;
  await writeFile(temp,text,{mode:0o600,flag:'wx'});try{await link(temp,file);added++;}catch(e){if(e.code!=='EEXIST')throw e;}finally{await unlink(temp);}
 }));
 return {added};
}
