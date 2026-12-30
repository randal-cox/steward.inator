(() => {
 const root=document.getElementById('steward-refill-pattern'),section=root.querySelector('[data-steward-section="swarm"]');
 const summary=section.querySelector('.steward-summary-metrics'),status=section.querySelector('#swarm-status'),rows=section.querySelector('#swarm-rows'),table=section.querySelector('.conversation-table-scroll');
 const projectFilter=section.querySelector('#swarm-project-filter'),threadFilter=section.querySelector('#swarm-thread-filter'),stateFilter=section.querySelector('#swarm-state-filter'),ageFilter=section.querySelector('#swarm-age-filter'),search=section.querySelector('#swarm-search');
 const states={'needs-reply':'Needs reply','no-response-needed':'No follow-up needed',stored:'Status unknown',unknown:'Status unknown',replied:'Replied','response-observed':'Later response',read:'Read',handled:'Handled',discussion:'Discussion',closed:'Closed on GitHub','waiting-on-human':'Waiting for you','rate-limited':'Rate limited'};
 const cell=(value,className)=>{const td=document.createElement('td');td.textContent=value;if(className)td.className=className;return td;};
 const dateParts=value=>{const d=new Date(value);if(!Number.isFinite(+d))return ['Unknown',''];const parts=new Intl.DateTimeFormat('en-CA',{timeZone:window.stewardTimeZone?.(),year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).formatToParts(d),get=k=>parts.find(p=>p.type===k)?.value;return [get('year')+'-'+get('month')+'-'+get('day'),get('hour')+':'+get('minute')+':'+get('second')];};
 const stacked=(top,bottom,cls='')=>{const td=document.createElement('td');td.className=cls;const a=document.createElement('span'),b=document.createElement('span');a.textContent=top;b.textContent=bottom;a.className='swarm-line-main';b.className='swarm-line-sub';td.append(a,b);return td;};
 const peerCell=p=>{const td=stacked(p.project||p.label||'Not recorded',p.thread||'', 'swarm-peer');if(['codex','claude'].includes(p.provider)){td.dataset.provider=p.provider;td.title=[p.provider==='codex'?'Codex':'Claude',p.project,p.thread].filter(Boolean).join(' · ');}return td;};
 const endpoint=(m,side)=>m[side+'Endpoint']??{id:m[side]};
 const label=p=>p.label||[p.project,p.thread].filter(Boolean).join(' · ')||p.id;
 let snapshot=null,surface,restore=true,directMessages=false,messagesPending=false,projectOrder='recent',threadOrder='recent';
 const orderNames={recent:'Recent',volume:'Volume',alpha:'A–Z'},orderKeys=Object.keys(orderNames),projectOrderButton=section.querySelector('#swarm-project-order'),threadOrderButton=section.querySelector('#swarm-thread-order');
 const compare=(a,b)=>a.localeCompare(b,undefined,{numeric:true,sensitivity:'base'});
 const sorted=(entries,stats,order)=>entries.sort((a,b)=>(order==='alpha'?0:(stats.get(b[0])?.[order]??0)-(stats.get(a[0])?.[order]??0))||compare(a[1],b[1]));
 function note(stats,key,m){const old=stats.get(key)??{recent:0,volume:0};stats.set(key,{recent:Math.max(old.recent,Date.parse(m.createdAt)||0),volume:old.volume+1});}
 function orderLabel(button,label,order){button.lastElementChild.textContent=orderNames[order];button.setAttribute('aria-label',label+' order: '+orderNames[order]);button.title='Sort by '+orderNames[orderKeys[(orderKeys.indexOf(order)+1)%3]];}
 const saved=root.stewardPreferences?.read('swarmFiltersV2');
 if(saved){projectOrder=orderKeys.includes(saved.projectOrder)?saved.projectOrder:'recent';threadOrder=orderKeys.includes(saved.threadOrder)?saved.threadOrder:'recent';projectFilter.value=saved.project||'';stateFilter.value=['pending','unknown','waiting','responded','discussion','finished','all'].includes(saved.state)?saved.state:'all';ageFilter.value=['0','1','7','14','30'].includes(saved.age)?saved.age:'14';search.value=saved.search||'';}
 function save(){root.stewardPreferences?.write('swarmFiltersV2',{projectOrder,threadOrder,project:projectFilter.value,thread:threadFilter.value,state:stateFilter.value,age:ageFilter.value,search:search.value});}
 function options(select,values,first,savedValue){const selected=savedValue??select.value,next=[['',first],...values],same=select.options.length===next.length&&next.every(([v,t],i)=>select.options[i].value===v&&select.options[i].text===t);if(!same&&document.activeElement!==select)select.replaceChildren(...next.map(([value,text])=>new Option(text,value)));if(values.some(([v])=>v===selected))select.value=selected;}
 function openMessage(message,button){
  const content=document.createElement('div');content.className='swarm-message-content';
  const add=m=>{const article=document.createElement('article'),heading=document.createElement('h3');heading.textContent=m.subject;const info=document.createElement('p');info.className='text-small text-muted';info.textContent=label(endpoint(m,'from'))+' → '+label(endpoint(m,'to'))+' · '+(states[m.state]??m.state)+' · '+(Number.isFinite(Date.parse(m.createdAt))?dateParts(m.createdAt).join(' '):'Date unknown');const body=document.createElement('div');body.className='swarm-message-body';body.textContent=m.body||'Message text is not available.';article.append(heading,info,body);if(m.responseEvidence==='later-reverse-message'){const note=document.createElement('p');note.className='text-small text-muted';note.textContent='A later message went back to the sender; no explicit reply link was recorded.';article.append(note);}
   if(/^https:\/\/github\.com\//.test(m.url||'')){const link=document.createElement('a');link.href=m.url;link.textContent='View on GitHub';link.target='_blank';link.rel='noopener noreferrer';article.append(link);}content.append(article);};
  add(message);const replies=snapshot.items.filter(m=>m.id!==message.id&&(message.conversationId?m.conversationId===message.conversationId:message.source==='mailbox'&&message.thread?m.source==='mailbox'&&m.thread===message.thread:[...(message.replyIds??[]),...(message.responseIds??[])].includes(m.id))).sort((a,b)=>a.createdAt.localeCompare(b.createdAt));for(const reply of replies)add(reply);
  if(!surface){surface=root.commons.createDialogSurface({title:'Message',resizable:true,className:'steward-message-dialog',bodyContent:content,controllerOptions:{onClose:()=>window.dispatchEvent(new CustomEvent('steward:dialog-state',{detail:{open:false}}))}});surface.backdrop.classList.add('steward-settings-backdrop');const close=document.createElement('button');close.type='button';close.className='btn steward-dialog-close';close.dataset.dialogClose='';close.setAttribute('aria-label','Close message');close.textContent='×';surface.heading.append(close);}else surface.body.replaceChildren(content);
  window.dispatchEvent(new CustomEvent('steward:dialog-state',{detail:{open:true}}));surface.open(button);surface.body.scrollTop=0;
 }
 function render(next){
  if(next)snapshot=next;if(!snapshot)return;
  rows.replaceChildren();const claims=section.querySelector('#swarm-claims');claims.replaceChildren();section.querySelector('#swarm-claims-section').hidden=true;
  if(snapshot.status!=='ready'){summary.textContent='';table.hidden=true;status.textContent=snapshot.status==='unavailable'?'Could not read messages.':'No message sources connected.';return;}
  const items=snapshot.items,pending=items.filter(m=>!m.responded&&!m.resolved&&m.state!=='handled'),waiting=items.filter(m=>!m.resolved&&m.state!=='handled'&&(m.state==='waiting-on-human'||m.to==='human'&&!m.responded));
  const sourceList=section.querySelector('#swarm-sources');sourceList.replaceChildren();for(const source of snapshot.sources??[]){const li=document.createElement('li');li.textContent=source.label+(Number.isFinite(source.count)?' · '+source.count+' messages':'')+(['unavailable','partial','experimental'].includes(source.status)?' · '+source.status:'');sourceList.append(li);}section.querySelector('#swarm-sources-section').hidden=!(snapshot.sources?.length);
  summary.textContent=items.length+' messages'+(waiting.length?' · '+waiting.length+' waiting for you':'');
  const projectStats=new Map();for(const m of items)for(const name of new Set([...(m.projects??[]),endpoint(m,'from').project,endpoint(m,'to').project].filter(Boolean)))note(projectStats,name,m);
  const projects=[...new Set(items.flatMap(m=>[...(m.projects??[]),endpoint(m,'from').project,endpoint(m,'to').project]).filter(Boolean))].sort();
  options(projectFilter,[...sorted(projects.map(p=>[p,p]),projectStats,projectOrder),...(items.some(m=>!endpoint(m,'from').project||!endpoint(m,'to').project)?[['__unknown','Project not recorded']]:[])],'All projects',restore?saved?.project:projectFilter.value);
  const inProject=m=>!projectFilter.value||projectFilter.value==='__unknown'&&(!endpoint(m,'from').project||!endpoint(m,'to').project)||[...(m.projects??[]),endpoint(m,'from').project,endpoint(m,'to').project].includes(projectFilter.value);
  const peers=new Map();for(const m of items.filter(inProject)){if(m.conversationId)peers.set(m.conversationId,m.conversationLabel);for(const side of ['from','to']){const p=endpoint(m,side);if(p.thread&&p.id!==m.conversationId)peers.set(p.id,[p.project,p.thread].filter(Boolean).join(' · '));}}
  const threadStats=new Map();for(const m of items.filter(inProject))for(const id of new Set([m.conversationId,endpoint(m,'from').id,endpoint(m,'to').id].filter(id=>peers.has(id))))note(threadStats,id,m);
  orderLabel(projectOrderButton,'Project',projectOrder);orderLabel(threadOrderButton,'Thread',threadOrder);
  options(threadFilter,sorted([...peers],threadStats,threadOrder),'All threads',restore?saved?.thread:threadFilter.value);
  restore=false;
  const cutoff=Number(ageFilter.value)?Date.now()-Number(ageFilter.value)*86400000:-Infinity,term=search.value.trim().toLowerCase();
  const filtered=items.filter(m=>{
   const a=endpoint(m,'from'),b=endpoint(m,'to'),human=!m.resolved&&m.state!=='handled'&&(m.state==='waiting-on-human'||m.to==='human'&&!m.responded);
   return (!projectFilter.value||projectFilter.value==='__unknown'&&(!a.project||!b.project)||[...(m.projects??[]),a.project,b.project].includes(projectFilter.value))&&(!threadFilter.value||[a.id,b.id,m.conversationId].includes(threadFilter.value))&&(stateFilter.value==='all'||stateFilter.value==='waiting'&&human||stateFilter.value==='responded'&&m.responded||stateFilter.value==='discussion'&&m.state==='discussion'||stateFilter.value==='finished'&&(m.resolved||m.state==='handled'||m.state==='no-response-needed')||stateFilter.value==='unknown'&&m.state==='unknown'||stateFilter.value==='pending'&&m.needsResponse===true&&!m.responded&&!m.resolved&&m.state!=='handled')&&(Date.parse(m.createdAt)>=cutoff||!Number.isFinite(Date.parse(m.createdAt))&&cutoff===-Infinity)&&(!term||[m.subject,m.body,label(a),label(b)].join(' ').toLowerCase().includes(term));
  }).sort((a,b)=>b.createdAt.localeCompare(a.createdAt));
  status.textContent=[snapshot.paused?'Notifications paused':null,filtered.length+' '+(filtered.length===1?'message':'messages'),snapshot.issues?.length?snapshot.issues.length+' unreadable files':null,(snapshot.sources??[]).some(s=>s.status==='unavailable')?'A message source is unavailable':null].filter(Boolean).join(' · ');table.hidden=!filtered.length;
  for(const item of filtered.slice(0,200)){
   const row=document.createElement('tr'),subject=document.createElement('td'),button=document.createElement('button');button.type='button';button.className='swarm-message-link';button.textContent=item.subject;button.setAttribute('aria-label','Read message: '+item.subject);button.addEventListener('click',()=>openMessage(item,button));subject.append(button);
   row.className='swarm-message-row';row.addEventListener('click',event=>{if(!event.target.closest('button,a'))openMessage(item,button);});
   const state=['handled','closed','discussion','waiting-on-human','rate-limited'].includes(item.state)?states[item.state]:item.responseEvidence==='later-reverse-message'?'Later response':item.responded?'Replied':states[item.state]??item.state;
   const stateCell=cell(state,'swarm-state');if(item.state==='needs-reply'&&item.receiptState==='read'){const read=document.createElement('span');read.className='swarm-line-sub text-muted';read.textContent='Read';stateCell.append(read);}
   row.append(peerCell(endpoint(item,'from')),peerCell(endpoint(item,'to')),subject,stateCell,stacked(...dateParts(item.createdAt),'swarm-date'));rows.append(row);
  }
  if(filtered.length>200)status.textContent+=' · Showing newest 200';
  for(const claim of snapshot.claims??[]){const li=document.createElement('li');li.textContent=claim.name+' · '+claim.agent+' / '+claim.session+(claim.expired?' · expired':'');claims.append(li);}section.querySelector('#swarm-claims-section').hidden=!(snapshot.claims??[]).length;
 }
 projectOrderButton.addEventListener('click',()=>{projectOrder=orderKeys[(orderKeys.indexOf(projectOrder)+1)%3];save();render();});
 threadOrderButton.addEventListener('click',()=>{threadOrder=orderKeys[(orderKeys.indexOf(threadOrder)+1)%3];save();render();});
 for(const control of [projectFilter,threadFilter,stateFilter,ageFilter])control.addEventListener('change',()=>{save();render();});search.addEventListener('input',()=>{save();render();});for(const control of [projectFilter,threadFilter])control.addEventListener('blur',()=>render());
 function requestMessages(){if(messagesPending)return;messagesPending=true;window.dispatchEvent(new CustomEvent('steward:messages-request'));}
 window.addEventListener('steward:messages-result',event=>{messagesPending=false;if(event.detail?.error){status.textContent=event.detail.error;return;}directMessages=true;render(event.detail);});
 window.addEventListener('steward:thread-health-result',event=>{if(!directMessages)render(event.detail.swarm);});
 window.addEventListener('steward:refresh-thread-health',event=>{if(event.detail?.all)requestMessages();});
 window.addEventListener('steward:view-change',event=>{if(event.detail==='swarm')requestMessages();});
 setInterval(()=>{if(!section.hidden&&!document.hidden)requestMessages();},15000);
 requestMessages();
 window.addEventListener('steward:swarm-focus',event=>{stateFilter.value=event.detail.waiting?'waiting':'all';ageFilter.value=event.detail.waiting?'0':'14';projectFilter.value='';threadFilter.value='';search.value='';save();render();const message=snapshot?.items.find(m=>m.id===event.detail.messageId);if(message)openMessage(message,rows.querySelector('button'));});
})();
