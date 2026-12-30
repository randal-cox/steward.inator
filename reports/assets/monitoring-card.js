(() => {
  const card=document.getElementById('monitoring-card');
  let snapshot=INITIAL_MONITORING_ASSESSMENT;
  const availability=REFILL_AVAILABILITY_FUNCTION;
  const displayPercent=n=>n>10000?'>10,000':Math.round(n).toLocaleString();
  function render() {
    const open=card.querySelector('details')?.open ?? false;
    const saved=snapshot.planFit, fit=saved?.assessment;
    const current=saved?.status==='current' && fit && Date.now()-Date.parse(fit.based_on_observation_at)<=86400000;
    card.dataset.verdict=current?fit.verdict:'unavailable';
    const heading=document.createElement('h2');heading.id='monitoring-title';heading.textContent=current?fit.headline:'Plan assessment needs updating';
    const summary=document.createElement('p');summary.className='monitoring-summary';summary.textContent=current?fit.summary:'';
    const details=document.createElement('details');details.className='monitoring-details';details.open=open;
    const trigger=document.createElement('summary');trigger.textContent='Details';details.append(trigger);
    if(fit) {
      if(!current){const stale=document.createElement('p');stale.textContent='Previous assessment';details.append(stale);}
      const advice=document.createElement('p');advice.textContent=fit.recommendation;details.append(advice);
      const time=document.createElement('time');time.dateTime=fit.based_on_observation_at;time.className='text-small text-muted';time.textContent='Assessed '+new Date(fit.based_on_observation_at).toLocaleString(undefined,{timeZone:window.stewardTimeZone?.()});details.append(time);

    }
    card.replaceChildren(heading);if(current)card.append(summary);if(fit)card.append(details);
  }
  function renderPace() {
    const card=document.getElementById('refill-pace-card'),p=snapshot.pace;
    const open=card.querySelector('details')?.open ?? false;
    const current=p && p.status!=='unavailable' && Date.now()-Date.parse(p.observedAt)<=86400000 && Date.now()<Date.parse(p.resetsAt);
    const state=snapshot.state,a=availability(state?.included_usage,state?.updated_at);
    const valid=Number.isFinite(a.percent);
    const pending=state?.included_usage?.cycle_status?.startsWith('apparent');
    card.dataset.availability=a.status;delete card.dataset.verdict;
    const heading=document.createElement('h2');heading.id='refill-pace-title';heading.textContent=valid?displayPercent(a.percent)+'% availability':pending?'Refill detected':a.status==='reset-due'?'Refill due':'Availability awaiting update';
    const summary=document.createElement('p');summary.className='monitoring-summary';summary.textContent=valid?a.availablePerDay.toFixed(1)+'%/day available · '+a.nominalPerDay.toFixed(1)+'%/day nominal':pending?'Awaiting refill confirmation':'';
    const section=document.getElementById('steward-refill-pattern').querySelector('[data-steward-section="refills"] > .steward-page-heading .steward-summary-metrics');
    const indicator=document.createElement('span');indicator.dataset.availability=a.status;indicator.className='refill-availability';indicator.textContent=valid?a.remainingPercent+'% left · '+displayPercent(a.percent)+'% availability':pending?state.included_usage.remaining_percent+'% left · Refill detected':heading.textContent;
    section.replaceChildren(indicator,document.createTextNode(' · '+(state?.banked_resets?.available_count??snapshot.assessment?.bankedResets??'—')+' banked resets'));
    const countdown=document.createElement('p');countdown.className='text-small text-muted';
    const left=Date.parse(state?.included_usage?.resets_at)-Date.now();
    const duration=left>=86400000?Math.floor(left/86400000)+'d '+Math.floor(left/3600000)%24+'h':left>=3600000?Math.floor(left/3600000)+'h '+Math.floor(left/60000)%60+'m':Math.max(1,Math.ceil(left/60000))+' min';
    countdown.textContent=(valid||a.status==='reset-due')&&Number.isFinite(left)?left>0?duration+' until scheduled refill':'Scheduled refill is due.':'';
    const details=document.createElement('details');details.className='monitoring-details';details.open=open;
    const trigger=document.createElement('summary');trigger.textContent='Details';details.append(trigger);
    if(valid){
      const explanation=document.createElement('p');explanation.textContent='100% = normal daily allowance.';details.append(explanation);
    }
    if(current) {
      const cycle=document.createElement('p');cycle.textContent='Cycle pace: '+(p.usedPercent/p.cycleHours).toFixed(2)+'%/hour · '+Math.round(p.projectedPercent)+'% projected at refill';details.append(cycle);
      if(p.burnPoints!==null&&p.intervalHours>=1/12){const interval=document.createElement('p');interval.textContent='Last '+p.intervalHours.toFixed(1)+' hours: '+p.burnPoints+'% used';details.append(interval);}
    }
    card.replaceChildren(heading,summary,countdown);

    if(valid||current)card.append(details);
    if(Number.isFinite(Date.parse(state?.updated_at))){const age=document.createElement('p');age.className='text-small text-muted';const minutes=Math.max(0,Math.floor((Date.now()-Date.parse(state.updated_at))/60000));age.textContent='Balance checked '+(minutes<1?'just now':minutes<60?minutes+' min ago':Math.floor(minutes/60)+'h ago');card.append(age);}
  }
  function renderForecast(){
    const card=document.getElementById('run-out-card');if(!card)return;
    const p=snapshot.forecast;
    card.hidden=!p||snapshot.state?.included_usage?.cycle_status?.startsWith('apparent');if(card.hidden)return;
    const open=card.querySelector('details')?.open??false;
    const current=p.status!=='unavailable'&&Date.now()-Date.parse(p.observedAt)<=86400000&&Date.now()<Date.parse(p.resetsAt);
    card.dataset.availability=!current?'unavailable':p.status==='lasts'?'balanced':'critical';
    const heading=document.createElement('h2');heading.id='run-out-title';heading.textContent='Estimated run-out';
    const summary=document.createElement('p');summary.className='monitoring-summary';
    const when=at=>new Date(at).toLocaleString(undefined,{timeZone:window.stewardTimeZone?.(),weekday:'short',hour:'numeric',minute:'2-digit'});
    summary.textContent=!current?(snapshot.state?.included_usage?.cycle_status?.startsWith('apparent')?'Awaiting refill confirmation':p.reason==='short-interval'?'Too early to estimate':p.reason==='insufficient-history'?'Not enough history':'Needs a balance check'):p.status==='lasts'?'After the next refill':p.status==='used-up'?'Allowance used up':when(p.runsOutAt);
    card.replaceChildren(heading,summary);
    if(current&&Number.isFinite(p.intervalHours)){
      const detail=document.createElement('details');detail.className='monitoring-details';detail.open=open;
      const trigger=document.createElement('summary');trigger.textContent='Details';detail.append(trigger);
      const basis=document.createElement('p');basis.className='text-small text-muted';basis.textContent=p.burnPoints+'% used in '+p.intervalHours.toFixed(1)+'h';card.append(basis);
      if(p.recent){const recent=document.createElement('p');recent.textContent='Last '+p.recent.intervalHours.toFixed(1)+' hours: '+(p.recent.runsOutAt?'runs out '+when(p.recent.runsOutAt):'lasts until refill');detail.append(recent);}
      if(p.recent)card.append(detail);
    }
  }
  function renderAll(){render();renderPace();renderForecast();}
  renderAll();
  window.addEventListener('steward:thread-health-result',event=>{if(event.detail.refills){snapshot=event.detail.refills;renderAll();}});
  setInterval(renderAll,60000);
})();
