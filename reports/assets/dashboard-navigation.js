(() => {
 const root=document.getElementById('steward-refill-pattern'),header=root.querySelector('.steward-header');
 const refillAvailability=REFILL_AVAILABILITY_FUNCTION,alertsFor=DASHBOARD_ALERTS_FUNCTION;
 const names={refills:'Refills',swarm:'The Swarm',conversation:'Conversations',engagement:'Time engagement',threads:'Thread health'};
 root.querySelector(':scope > main > [data-steward-section=refills]').after(root.querySelector(':scope > main > [data-steward-section=swarm]'));
 const panels=[...root.querySelectorAll(':scope > main > section[data-steward-section]')].filter(el=>names[el.dataset.stewardSection]);
 const nav=document.createElement('nav');nav.className='steward-navigation';nav.setAttribute('role','tablist');nav.setAttribute('aria-label','Dashboard views');
 const alerts=document.createElement('div');alerts.className='steward-global-alerts';alerts.hidden=true;alerts.setAttribute('aria-live','polite');
 let snapshot={},messages=null,selected=root.stewardPreferences?.read('activeView')??'refills';
 const buttons=new Map();
 function select(name,focus=false){
  if(!buttons.has(name))name='refills';selected=name;
  for(const panel of panels){const active=panel.dataset.stewardSection===name;panel.hidden=!active;}
  for(const [key,button] of buttons){button.setAttribute('aria-selected',String(key===name));button.tabIndex=key===name?0:-1;}
  if(focus)buttons.get(name).focus();root.stewardPreferences?.write('activeView',name);window.dispatchEvent(new Event('resize'));window.dispatchEvent(new CustomEvent('steward:view-change',{detail:name}));
 }
 for(const panel of panels){
  const key=panel.dataset.stewardSection,button=document.createElement('button');button.type='button';button.textContent=names[key];button.id='steward-tab-'+key;button.setAttribute('role','tab');button.setAttribute('aria-controls','steward-view-'+key);button.addEventListener('click',()=>select(key));
  panel.id='steward-view-'+key;panel.setAttribute('role','tabpanel');panel.setAttribute('aria-labelledby',button.id);buttons.set(key,button);nav.append(button);
 }
 nav.addEventListener('keydown',event=>{
  if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;event.preventDefault();const keys=[...buttons.keys()],index=keys.indexOf(selected),next=event.key==='Home'?0:event.key==='End'?keys.length-1:(index+(event.key==='ArrowRight'?1:-1)+keys.length)%keys.length;select(keys[next],true);
 });
 function renderAlerts(){
  alerts.replaceChildren();const notices=alertsFor(snapshot);alerts.hidden=!notices.length;
  for(const notice of notices){const button=document.createElement('button');button.type='button';button.className='steward-global-alert';button.dataset.tone=notice.tone;button.append(root.commons.createInatorIcon('fail'),document.createTextNode(notice.text));button.addEventListener('click',()=>{select(notice.view,true);if(notice.view==='swarm')window.dispatchEvent(new CustomEvent('steward:swarm-focus',{detail:notice}));});alerts.append(button);}
 }
 const tools=header.querySelector('.steward-tools');tools.append(header.querySelector('#open-steward-settings'));
 header.append(alerts,nav);root.selectStewardView=select;select(selected);
 window.addEventListener('steward:thread-health-result',event=>{snapshot={...snapshot,...event.detail};if(messages)snapshot.swarm=messages;renderAlerts();});window.addEventListener('steward:messages-result',event=>{if(!event.detail?.error){messages=event.detail;snapshot.swarm=messages;renderAlerts();}});setInterval(renderAlerts,60000);
})();
