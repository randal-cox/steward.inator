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
    const heading=document.createElement('h2');heading.id='monitoring-title';heading.textContent=current?fit.headline:'Plan assessment awaiting update';
    const summary=document.createElement('p');summary.className='monitoring-summary';summary.textContent=current?fit.summary:'The next monitoring check will reassess your plan.';
    const details=document.createElement('details');details.className='monitoring-details';details.open=open;
    const trigger=document.createElement('summary');trigger.textContent='Details';details.append(trigger);
    if(fit) {
      if(!current){const stale=document.createElement('p');stale.textContent='Last saved assessment (no longer current).';details.append(stale);}
      const advice=document.createElement('p');advice.textContent=fit.recommendation;details.append(advice);
      for(const reason of fit.rationale){const p=document.createElement('p');p.textContent=reason;details.append(p);}
      const confidence=document.createElement('p');confidence.className='text-small text-muted';confidence.textContent='Confidence: '+fit.confidence+'.';details.append(confidence);
      const time=document.createElement('time');time.dateTime=fit.based_on_observation_at;time.className='text-small text-muted';time.textContent='Based on the '+new Date(fit.based_on_observation_at).toLocaleString(undefined,{timeZone:window.stewardTimeZone?.()})+' check.';details.append(time);
      if(!current){const stale=document.createElement('p');stale.textContent='A new account check and assessment are needed.';details.append(stale);}
    } else {const p=document.createElement('p');p.textContent='No current plan assessment is available.';details.append(p);}
    card.replaceChildren(heading,summary,details);
  }
  function renderPace() {
    const card=document.getElementById('refill-pace-card'),p=snapshot.pace;
    const open=card.querySelector('details')?.open ?? false;
    const current=p && p.status!=='unavailable' && Date.now()-Date.parse(p.observedAt)<=86400000 && Date.now()<Date.parse(p.resetsAt);
    const state=snapshot.state,a=availability(state?.included_usage,state?.updated_at);
    const valid=Number.isFinite(a.percent);
    card.dataset.availability=a.status;delete card.dataset.verdict;
    const heading=document.createElement('h2');heading.id='refill-pace-title';heading.textContent=valid?displayPercent(a.percent)+'% availability':a.status==='reset-due'?'Refill due':'Availability awaiting update';
    const summary=document.createElement('p');summary.className='monitoring-summary';summary.textContent=valid?a.availablePerDay.toFixed(1)+'%/day available · '+a.nominalPerDay.toFixed(1)+'%/day nominal':'A new account check is needed.';
    const section=document.getElementById('steward-refill-pattern').querySelector('details[data-steward-section="refills"] > summary .steward-summary-metrics');
    const indicator=document.createElement('span');indicator.dataset.availability=a.status;indicator.className='refill-availability';indicator.textContent=valid?a.remainingPercent+'% left · '+displayPercent(a.percent)+'% availability':heading.textContent;
    section.replaceChildren(indicator,document.createTextNode(' · '+(state?.banked_resets?.available_count??snapshot.assessment?.bankedResets??'—')+' banked resets'));
    const countdown=document.createElement('p');countdown.className='text-small text-muted';
    const left=Date.parse(state?.included_usage?.resets_at)-Date.now();
    const duration=left>=86400000?Math.floor(left/86400000)+'d '+Math.floor(left/3600000)%24+'h':left>=3600000?Math.floor(left/3600000)+'h '+Math.floor(left/60000)%60+'m':Math.max(1,Math.ceil(left/60000))+' min';
    countdown.textContent=(valid||a.status==='reset-due')&&Number.isFinite(left)?left>0?duration+' until scheduled refill':'Scheduled refill is due.':'';
    const details=document.createElement('details');details.className='monitoring-details';details.open=open;
    const trigger=document.createElement('summary');trigger.textContent='Details';details.append(trigger);
    if(valid){
      const explanation=document.createElement('p');explanation.textContent='100% matches the cycle’s average daily allowance. Below 50% is severely constrained; 80–125% is balanced; above 200% leaves more than twice the cycle’s daily average.';details.append(explanation);
      const basis=document.createElement('p');basis.className='text-small text-muted';basis.textContent='Uses the last checked balance and time remaining now; it updates each minute. It does not assume you work every day or that an early refill will arrive.';details.append(basis);
    }
    if(current) {
      const cycle=document.createElement('p');cycle.textContent='At the balance check, whole-cycle pace was '+(p.usedPercent/p.cycleHours).toFixed(2)+' percentage points per wall-clock hour over '+p.cycleHours.toFixed(1)+' hours. At that rate, '+(p.projectedPercent<=100?'about '+Math.round(100-p.projectedPercent)+'% would remain at refill.':'the allowance would be exhausted before refill.');details.append(cycle);

      if(p.recentProjectedPercent!==null){const interval=document.createElement('p');interval.className=p.recentProjectedPercent>100?'refill-pace-caution':'';interval.textContent='Recent interval ('+p.intervalHours.toFixed(1)+' hours): '+p.burnPoints+' percentage points used. If that rate continued, about '+Math.round(p.recentProjectedPercent)+'% of the allowance would be needed by refill.';details.append(interval);}
      const caveat=document.createElement('p');caveat.className='text-small text-muted';caveat.textContent='These are wall-clock projections, not active-work rates. Usage may change.';details.append(caveat);
      const time=document.createElement('time');time.dateTime=p.observedAt;time.className='text-small text-muted';time.textContent='Based on the '+new Date(p.observedAt).toLocaleString(undefined,{timeZone:window.stewardTimeZone?.()})+' check.';details.append(time);
    }
    card.replaceChildren(heading,summary,countdown);

    if(valid||current)card.append(details);
    if(valid){const age=document.createElement('p');age.className='text-small text-muted';const minutes=Math.max(0,Math.floor((Date.now()-Date.parse(state.updated_at))/60000));age.textContent='Balance checked '+(minutes<1?'just now':minutes<60?minutes+' min ago':Math.floor(minutes/60)+'h ago');card.append(age);}
  }
  function renderAll(){render();renderPace();}
  renderAll();
  window.addEventListener('steward:thread-health-result',event=>{if(event.detail.refills){snapshot=event.detail.refills;renderAll();}});
  setInterval(renderAll,60000);
})();
