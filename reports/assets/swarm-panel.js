(() => {
 const root=document.getElementById('steward-refill-pattern'),section=root.querySelector('[data-steward-section="swarm"]');
 const summary=section.querySelector('.steward-summary-metrics'),status=section.querySelector('#swarm-status'),rows=section.querySelector('#swarm-rows'),table=section.querySelector('.conversation-table-scroll');
 const states={stored:'Unread',read:'Read',handled:'Handled','waiting-on-human':'Waiting for you','rate-limited':'Rate limited'};
 const cell=(value,className)=>{const td=document.createElement('td');td.textContent=value;if(className)td.className=className;return td;};
 const age=value=>{const minutes=Math.max(0,Math.floor((Date.now()-Date.parse(value))/60000));return !Number.isFinite(minutes)?'—':minutes<1?'now':minutes<60?minutes+' min':minutes<1440?Math.floor(minutes/60)+' h':Math.floor(minutes/1440)+' d';};
 function render(snapshot){
  if(!snapshot)return;
  rows.replaceChildren();const claims=section.querySelector('#swarm-claims');claims.replaceChildren();section.querySelector('#swarm-claims-section').hidden=true;
  if(snapshot.status!=='ready'){
   summary.textContent='';table.hidden=true;status.textContent=snapshot.status==='unavailable'?'Could not read the mailbox.':'No mailbox connected.';return;
  }
  const pending=snapshot.items.filter(m=>m.state!=='handled'),waiting=pending.filter(m=>m.state==='waiting-on-human');
  summary.textContent=pending.length+' unhandled'+(waiting.length?' · '+waiting.length+' waiting for you':'');
  status.textContent=[snapshot.paused?'Notifications paused':null,pending.length?null:'No pending messages.',snapshot.issues.length?snapshot.issues.length+' unreadable '+(snapshot.issues.length===1?'file':'files'):null].filter(Boolean).join(' · ');
  table.hidden=!pending.length;
  const ordered=[...pending].sort((a,b)=>(b.state==='waiting-on-human')-(a.state==='waiting-on-human')||a.createdAt.localeCompare(b.createdAt));
  for(const item of ordered){
   const row=document.createElement('tr');row.append(cell(item.from),cell(item.to),cell(item.subject),cell(states[item.state]??item.state,item.state==='waiting-on-human'||item.state==='rate-limited'?'swarm-waiting':''),cell(age(item.createdAt)));rows.append(row);
  }
  for(const claim of snapshot.claims){const line=document.createElement('li');line.textContent=claim.name+' · '+claim.agent+' / '+claim.session+(claim.expired?' · expired':'');claims.append(line);}
  section.querySelector('#swarm-claims-section').hidden=!snapshot.claims.length;
 }
 window.addEventListener('steward:thread-health-result',event=>render(event.detail.swarm));
})();
