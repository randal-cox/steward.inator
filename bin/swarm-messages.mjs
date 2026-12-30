const routeMatches=(expected,actual)=>{
 if(expected?.id!==actual?.id)return false;
 for(const key of ['project','thread'])if(expected?.[key]&&expected[key]!==actual?.[key])return false;
 return true;
};
export function correlateMessages(messages){
 const byId=new Map(),replies=new Map(),key=m=>m.id+'\0'+(m.toEndpoint?.id??m.to);
 for(const m of messages){if(!byId.has(m.id))byId.set(m.id,[]);byId.get(m.id).push(m);}
 for(const child of messages)for(const id of child.replyToIds??[]){
  for(const parent of byId.get(id)??[]){if(parent.id===child.id)continue;
  const from=child.fromEndpoint??{id:child.from},to=child.toEndpoint??{id:child.to};
  const source=parent.fromEndpoint??{id:parent.from},target=parent.toEndpoint??{id:parent.to};
  if(!routeMatches(source,to)||!(parent.broadcast&&target.id==='all'?from.id!==source.id:routeMatches(target,from)))continue;
  const recipientKey=key(parent);if(!replies.has(recipientKey))replies.set(recipientKey,[]);replies.get(recipientKey).push(child.id);
  }
 }
 return messages.map(m=>{
  const replyIds=replies.get(key(m))??[],receiptState=m.receiptState??(['read','handled','waiting-on-human','rate-limited'].includes(m.state)?m.state:null);
  const state=m.resolved?'closed':['handled','waiting-on-human','rate-limited'].includes(receiptState)?receiptState:replyIds.length?'replied':m.discussionCount>0?'discussion':m.responseExpectedRecorded?(m.needsResponse?'needs-reply':'no-response-needed'):receiptState??'unknown';
  return {...m,receiptState,state,responded:replyIds.length>0,replyIds};
 });
}
export function endpointFromHeaders(message,prefix){
 const value={id:message[prefix]};
 for(const key of ['project','thread','provider','label'])value[key]=message[prefix+'_'+key]||null;
 return value;
}
