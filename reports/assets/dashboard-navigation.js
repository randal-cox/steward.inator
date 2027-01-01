(() => {
 const root=document.getElementById('steward-refill-pattern'),header=root.querySelector('.steward-header');
 const refillAvailability=REFILL_AVAILABILITY_FUNCTION,alertsFor=DASHBOARD_ALERTS_FUNCTION;
 const names={refills:'Refills',swarm:'The Swarm',conversation:'Conversations',engagement:'Time engagement',threads:'Thread health'};
 root.querySelector(':scope > main > [data-steward-section=refills]').after(root.querySelector(':scope > main > [data-steward-section=swarm]'));
 const panels=[...root.querySelectorAll(':scope > main > section[data-steward-section]')].filter(el=>names[el.dataset.stewardSection]);
 const nav=header.querySelector('nav');nav.classList.add('steward-navigation');
 const toolsMenu=header.querySelector('#steward-tools-menu');
 const alerts=document.createElement('div');alerts.className='steward-global-alerts';alerts.hidden=true;alerts.setAttribute('aria-live','polite');
 let snapshot={},messages=null,selected=root.stewardPreferences?.read('activeView')??'refills';
 const buttons=new Map();
 function select(name,focus=false){
  if(!buttons.has(name))name='refills';selected=name;
  for(const panel of panels){const active=panel.dataset.stewardSection===name;panel.hidden=!active;}
  for(const [key,button] of buttons){if(key===name)button.setAttribute('aria-current','page');else button.removeAttribute('aria-current');}
  toolsMenu.open=false;
  if(focus)buttons.get(name).focus();root.stewardPreferences?.write('activeView',name);window.dispatchEvent(new Event('resize'));window.dispatchEvent(new CustomEvent('steward:view-change',{detail:name}));
 }
 for(const panel of panels){
  const key=panel.dataset.stewardSection,button=nav.querySelector('a[href="#steward-view-'+key+'"]');button.id='steward-tab-'+key;button.setAttribute('aria-controls','steward-view-'+key);button.addEventListener('click',event=>{event.preventDefault();event.stopPropagation();select(key);});
  panel.id='steward-view-'+key;panel.setAttribute('role','region');panel.setAttribute('aria-labelledby',button.id);buttons.set(key,button);
 }
 header.querySelector('#open-steward-settings').addEventListener('click',()=>{toolsMenu.open=false;});
 function renderAlerts(){
  alerts.replaceChildren();const notices=alertsFor(snapshot);alerts.hidden=!notices.length;
  for(const notice of notices){const button=document.createElement('button');button.type='button';button.className='steward-global-alert';button.dataset.tone=notice.tone;button.append(root.commons.createInatorIcon('fail'),document.createTextNode(notice.text));button.addEventListener('click',()=>{select(notice.view,true);if(notice.view==='swarm')window.dispatchEvent(new CustomEvent('steward:swarm-focus',{detail:notice}));});alerts.append(button);}
 }
 header.append(alerts);root.selectStewardView=select;select(selected);
 window.addEventListener('steward:thread-health-result',event=>{snapshot={...snapshot,...event.detail};if(messages)snapshot.swarm=messages;renderAlerts();});window.addEventListener('steward:messages-result',event=>{if(!event.detail?.error){messages=event.detail;snapshot.swarm=messages;renderAlerts();}});setInterval(renderAlerts,60000);
})();
