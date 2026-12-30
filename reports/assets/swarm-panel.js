(() => {
 const root=document.getElementById('steward-refill-pattern'),section=root.querySelector('[data-steward-section="swarm"]');
 const summary=section.querySelector('.steward-summary-metrics'),status=section.querySelector('#swarm-status'),rows=section.querySelector('#swarm-rows'),table=section.querySelector('.conversation-table-scroll');
 const projectFilter=section.querySelector('#swarm-project-filter'),threadFilter=section.querySelector('#swarm-thread-filter'),stateFilter=section.querySelector('#swarm-state-filter'),ageFilter=section.querySelector('#swarm-age-filter'),search=section.querySelector('#swarm-search');
 const states={stored:'Status unknown',unknown:'Status unknown',replied:'Replied','response-observed':'Later response',read:'Read',handled:'Handled',closed:'Closed on GitHub','waiting-on-human':'Waiting for you','rate-limited':'Rate limited'};
 const cell=(value,className)=>{const td=document.createElement('td');td.textContent=value;if(className)td.className=className;return td;};
 const age=value=>{const minutes=Math.max(0,Math.floor((Date.now()-Date.parse(value))/60000));return !Number.isFinite(minutes)?'—':minutes<1?'now':minutes<60?minutes+' min':minutes<1440?Math.floor(minutes/60)+' h':Math.floor(minutes/1440)+' d';};
 const endpoint=(m,side)=>m[side+'Endpoint']??{id:m[side]};
 const label=p=>p.label||[p.project,p.thread].filter(Boolean).join(' · ')||p.id;
 let snapshot=null,surface,restore=true;
 const saved=root.stewardPreferences?.read('swarmFilters');
 if(saved){projectFilter.value=saved.project||'';stateFilter.value=['pending','waiting','responded','all'].includes(saved.state)?saved.state:'pending';ageFilter.value=['0','1','7','14','30'].includes(saved.age)?saved.age:'14';search.value=saved.search||'';}
 function save(){root.stewardPreferences?.write('swarmFilters',{project:projectFilter.value,thread:threadFilter.value,state:stateFilter.value,age:ageFilter.value,search:search.value});}
 function options(select,values,first,savedValue){const selected=savedValue??select.value;select.replaceChildren(new Option(first,''),...values.map(([value,text])=>new Option(text,value)));if(values.some(([v])=>v===selected))select.value=selected;}
 function openMessage(message,button){
  const content=document.createElement('div');content.className='swarm-message-content';
  const add=m=>{const article=document.createElement('article'),heading=document.createElement('h3');heading.textContent=m.subject;const info=document.createElement('p');info.className='text-small text-muted';info.textContent=label(endpoint(m,'from'))+' → '+label(endpoint(m,'to'))+' · '+(states[m.state]??m.state)+' · '+(Number.isFinite(Date.parse(m.createdAt))?new Date(m.createdAt).toLocaleString():'Date unknown');const body=document.createElement('div');body.className='swarm-message-body';body.textContent=m.body||'Message text is not available.';article.append(heading,info,body);if(m.responseEvidence==='later-reverse-message'){const note=document.createElement('p');note.className='text-small text-muted';note.textContent='A later message went back to the sender; no explicit reply link was recorded.';article.append(note);}
   if(/^https:\/\/github\.com\//.test(m.url||'')){const link=document.createElement('a');link.href=m.url;link.textContent='View on GitHub';link.target='_blank';link.rel='noopener noreferrer';article.append(link);}content.append(article);};
  add(message);const replies=snapshot.items.filter(m=>[...(message.replyIds??[]),...(message.responseIds??[])].includes(m.id)).sort((a,b)=>a.createdAt.localeCompare(b.createdAt));for(const reply of replies)add(reply);
  if(!surface){surface=root.commons.createDialogSurface({title:'Message',resizable:true,className:'steward-message-dialog',bodyContent:content,controllerOptions:{onClose:()=>window.dispatchEvent(new CustomEvent('steward:dialog-state',{detail:{open:false}}))}});surface.backdrop.classList.add('steward-settings-backdrop');const close=document.createElement('button');close.type='button';close.className='btn steward-dialog-close';close.dataset.dialogClose='';close.setAttribute('aria-label','Close message');close.textContent='×';surface.heading.append(close);}else surface.body.replaceChildren(content);
  window.dispatchEvent(new CustomEvent('steward:dialog-state',{detail:{open:true}}));surface.open(button);
 }
 function render(next){
  if(next)snapshot=next;if(!snapshot)return;
  rows.replaceChildren();const claims=section.querySelector('#swarm-claims');claims.replaceChildren();section.querySelector('#swarm-claims-section').hidden=true;
  if(snapshot.status!=='ready'){summary.textContent='';table.hidden=true;status.textContent=snapshot.status==='unavailable'?'Could not read messages.':'No message sources connected.';return;}
  const items=snapshot.items,pending=items.filter(m=>!m.responded&&!m.resolved&&m.state!=='handled'),waiting=items.filter(m=>m.state==='waiting-on-human'||m.to==='human'&&!m.responded&&m.state!=='handled');
  const sourceList=section.querySelector('#swarm-sources');sourceList.replaceChildren();for(const source of snapshot.sources??[]){const li=document.createElement('li');li.textContent=source.label+(Number.isFinite(source.count)?' · '+source.count+' messages':'')+(['unavailable','partial','experimental'].includes(source.status)?' · '+source.status:'');sourceList.append(li);}section.querySelector('#swarm-sources-section').hidden=!(snapshot.sources?.length);
  summary.textContent=items.length+' messages'+(waiting.length?' · '+waiting.length+' waiting for you':'');
  const projects=[...new Set(items.flatMap(m=>[...(m.projects??[]),endpoint(m,'from').project,endpoint(m,'to').project]).filter(Boolean))].sort();
  options(projectFilter,[...projects.map(p=>[p,p]),...(items.some(m=>!endpoint(m,'from').project||!endpoint(m,'to').project)?[['__unknown','Project not recorded']]:[])],'All projects',restore?saved?.project:projectFilter.value);
  const peers=new Map();for(const m of items){if(m.conversationId)peers.set(m.conversationId,m.conversationLabel);}
  for(const m of items)for(const side of ['from','to']){const p=endpoint(m,side);if(!projectFilter.value||projectFilter.value==='__unknown'&&!p.project||p.project===projectFilter.value)peers.set(p.id,label(p));}
  options(threadFilter,[...peers].sort((a,b)=>a[1].localeCompare(b[1])),'All threads',restore?saved?.thread:threadFilter.value);
  restore=false;
  const cutoff=Number(ageFilter.value)?Date.now()-Number(ageFilter.value)*86400000:-Infinity,term=search.value.trim().toLowerCase();
  const filtered=items.filter(m=>{
   const a=endpoint(m,'from'),b=endpoint(m,'to'),human=m.state==='waiting-on-human'||m.to==='human'&&!m.responded&&m.state!=='handled';
   return (!projectFilter.value||projectFilter.value==='__unknown'&&(!a.project||!b.project)||[...(m.projects??[]),a.project,b.project].includes(projectFilter.value))&&(!threadFilter.value||[a.id,b.id,m.conversationId].includes(threadFilter.value))&&(stateFilter.value==='all'||stateFilter.value==='waiting'&&human||stateFilter.value==='responded'&&(m.responded||m.resolved||m.state==='handled')||stateFilter.value==='pending'&&!m.responded&&!m.resolved&&m.state!=='handled')&&(Date.parse(m.createdAt)>=cutoff||!Number.isFinite(Date.parse(m.createdAt))&&cutoff===-Infinity)&&(!term||[m.subject,m.body,label(a),label(b)].join(' ').toLowerCase().includes(term));
  }).sort((a,b)=>b.createdAt.localeCompare(a.createdAt));
  status.textContent=[snapshot.paused?'Notifications paused':null,filtered.length+' '+(filtered.length===1?'message':'messages'),snapshot.issues?.length?snapshot.issues.length+' unreadable files':null,(snapshot.sources??[]).some(s=>s.status==='unavailable')?'A message source is unavailable':null].filter(Boolean).join(' · ');table.hidden=!filtered.length;
  for(const item of filtered.slice(0,200)){const row=document.createElement('tr'),subject=document.createElement('td'),button=document.createElement('button');button.type='button';button.className='swarm-message-link';button.textContent=item.subject;button.addEventListener('click',()=>openMessage(item,button));subject.append(button);row.append(cell(label(endpoint(item,'from'))),cell(label(endpoint(item,'to'))),subject,cell(['handled','closed','waiting-on-human','rate-limited'].includes(item.state)?states[item.state]:item.responseEvidence==='later-reverse-message'?'Later response':item.responded?'Replied':states[item.state]??item.state,item.state==='waiting-on-human'||item.state==='rate-limited'?'swarm-waiting':''),cell(age(item.createdAt)));rows.append(row);}
  if(filtered.length>200)status.textContent+=' · Showing newest 200';
  for(const claim of snapshot.claims??[]){const li=document.createElement('li');li.textContent=claim.name+' · '+claim.agent+' / '+claim.session+(claim.expired?' · expired':'');claims.append(li);}section.querySelector('#swarm-claims-section').hidden=!(snapshot.claims??[]).length;
 }
 for(const control of [projectFilter,threadFilter,stateFilter,ageFilter])control.addEventListener('change',()=>{save();render();});search.addEventListener('input',()=>{save();render();});
 window.addEventListener('steward:thread-health-result',event=>render(event.detail.swarm));
 window.addEventListener('steward:swarm-focus',event=>{stateFilter.value=event.detail.waiting?'waiting':'pending';ageFilter.value=event.detail.waiting?'0':'14';projectFilter.value='';threadFilter.value='';search.value='';save();render();const message=snapshot?.items.find(m=>m.id===event.detail.messageId);if(message)openMessage(message,rows.querySelector('button'));});
})();
