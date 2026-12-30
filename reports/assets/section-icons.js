(() => {
 const root=document.querySelector('#steward-refill-pattern');
 const sections={swarm:'workspace',refills:'restore',threads:'inspect',conversation:'projects',engagement:'timing',efficiency:'reports',cadence:'week',grants:'new','project-cost':'outcomes','project-totals':'projects','activity-hours':'reports','activity-profile':'timing','activity-day':'workspace'};
 function icon(name,className){const svg=root.commons.createInatorIcon(name);svg.classList.add(className);return svg;}
 function attention(el,wanted,name='fail'){
  if(!el)return;
  const existing=el.querySelector(':scope > .steward-attention-icon');
  if(wanted&&(!existing||existing.dataset.iconName!==name)){existing?.remove();const svg=icon(name,'steward-attention-icon');svg.dataset.iconName=name;el.prepend(svg);}
  else if(!wanted&&existing)existing.remove();
 }
 let projectIcons={};
 window.addEventListener('steward:thread-health-result',event=>{if(event.detail.projectIcons)projectIcons=event.detail.projectIcons;});
 function projectIcon(name){
  const record=projectIcons[name];
  if(!record)return icon('projects','steward-project-icon');
  const img=document.createElement('img');img.src=record.src;img.alt='';img.className='steward-project-icon';return img;
 }
 root.createProjectIcon=projectIcon;
 function badge(el,tone){
  if(!el)return;
  if(tone){if(!el.classList.contains('steward-status-badge'))el.classList.add('steward-status-badge');if(el.dataset.badgeTone!==tone)el.dataset.badgeTone=tone;}
  else {if(el.classList.contains('steward-status-badge'))el.classList.remove('steward-status-badge');delete el.dataset.badgeTone;}
 }
 const availabilityTone={critical:'danger',limited:'caution',balanced:'good',surplus:'info',excess:'caution',unavailable:'caution','reset-due':'caution'};
 function render(){
  for(const [key,name] of Object.entries(sections)){
   const el=root.querySelector(`[data-steward-section="${key}"] > :is(summary,.steward-page-heading)`);
   if(el&&!el.querySelector(':scope > .steward-section-icon'))el.prepend(icon(name,'steward-section-icon'));
  }
  const report=root.querySelector('#refill-token-section > summary');
  if(report&&!report.querySelector(':scope > .steward-section-icon'))report.prepend(icon('dossier','steward-section-icon'));
  for(const id of ['monitoring-card']){
   const card=root.querySelector('#'+id),heading=card?.querySelector('h2');attention(heading,card&&['review','consider-upgrade','consider-downgrade','unavailable'].includes(card.dataset.verdict));
   badge(heading,{'good-fit':'good',review:'caution','consider-upgrade':'danger','consider-downgrade':'caution',unavailable:'caution'}[card?.dataset.verdict]);
  }
  for(const el of [root.querySelector('#refill-pace-card h2'),root.querySelector('#run-out-card h2'),root.querySelector('.refill-availability')]){
   const state=el?.closest('[data-availability]')?.dataset.availability;
   attention(el,['critical','limited','excess','unavailable','reset-due'].includes(state),state==='excess'?'week':'fail');
   badge(el,availabilityTone[state]);
  }
  for(const row of root.querySelectorAll('.thread-health-row')){const el=row.querySelector('.thread-identity strong,.thread-identity .steward-fix');attention(el,row.matches('.thread-review,.thread-urgent'));badge(el,row.matches('.thread-urgent')?'danger':row.matches('.thread-review')?'caution':null);}
  for(const el of root.querySelectorAll('[data-steward-section="threads"] > .steward-page-heading .thread-review,[data-steward-section="threads"] > .steward-page-heading .thread-urgent,[data-steward-section="refills"] > .steward-page-heading .thread-review')){const empty=/^0\b/.test(el.textContent.trim());attention(el,!empty);badge(el,empty?'good':el.matches('.thread-urgent')?'danger':'caution');}
  for(const el of root.querySelectorAll('.refill-pace-caution'))badge(el,'caution');
  for(const cell of root.querySelectorAll('#conversation-rows tr > td:nth-child(2),#refill-token-rows tr > td:nth-child(2)')){
   const name=cell.textContent.trim(),hash=projectIcons[name]?.hash??'fallback';
   if(cell.dataset.iconHash!==hash){cell.querySelector('.steward-project-icon')?.remove();cell.prepend(projectIcon(name));cell.dataset.iconHash=hash;}
  }
  for(const el of root.querySelectorAll('[role="status"]')){
   const stale=['warning','old'].includes(el.dataset.freshness);
   const error=/failed|could not|cannot reach|timed out/i.test(el.textContent),missing=/unavailable/i.test(el.textContent);
   attention(el,stale||error||missing);
   badge(el,error||el.dataset.freshness==='old'?'danger':stale||missing?'caution':null);
  }
 }
 let scheduled=false;
 new MutationObserver(()=>{if(!scheduled){scheduled=true;requestAnimationFrame(()=>{scheduled=false;render();});}}).observe(root,{childList:true,subtree:true,attributes:true,attributeFilter:['data-verdict','data-availability','data-freshness','class']});
 render();
})();
