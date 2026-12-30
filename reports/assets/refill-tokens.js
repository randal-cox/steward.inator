(() => {
 const root=document.querySelector('#steward-refill-pattern');
 const section=root.querySelector('#refill-token-section'),select=root.querySelector('#refill-token-period'),body=root.querySelector('#refill-token-rows'),status=root.querySelector('#refill-token-status');
 const historySection=root.querySelector('#project-cost-section'),historyChart=root.querySelector('#refill-cost-history');
 const fitHistory=()=>{historyChart.style.width='100%';if(costGraph&&historyChart.clientWidth>0&&historyChart.clientHeight>0){costGraph.resize(historyChart.clientWidth,historyChart.clientHeight);historyChart.style.width='100%';}};
 let serial=0,selected='',loaded=false,ready=false,pending=null,finish=null,revealReport=false;
 const number=n=>new Intl.NumberFormat(undefined,{notation:'compact',maximumFractionDigits:1}).format(n);
 const date=s=>new Date(s).toLocaleDateString(undefined,{month:'short',day:'numeric',year:'numeric'});
 let costGraph=null,timeline=[];
 const palette=['#55aaff','#d899ff','#39be83','#ef9a55','#ed6f9a','#999999'];
 const projectName=name=>name;
 function drawHistory(){
  if(!timeline.length||typeof Dygraph==='undefined'||!historyChart.clientWidth||!historyChart.clientHeight)return;
  const windowRange=root.stewardDateWindow??[-Infinity,Infinity];
  const points=[...timeline].sort((a,b)=>a.since.localeCompare(b.since)).map(p=>{
   const costs={};if(p.costs)for(const [name,value] of Object.entries(p.costs)){const label=projectName(name);costs[label]=(costs[label]??0)+value;}
   return {...p,at:Date.parse(p.current?p.through??p.until:p.until),costs:p.costs?costs:null};
  });
  const totals={};
  for(const p of points)if(p.at>=windowRange[0]&&p.at<=windowRange[1]&&p.costs)for(const [name,value] of Object.entries(p.costs))totals[name]=(totals[name]??0)+value;
  const names=Object.keys(totals).sort((a,b)=>totals[b]-totals[a]).slice(0,5);
  root.querySelector('#refill-cost-current-note').hidden=!points.some(p=>p.current&&p.at>=windowRange[0]&&p.at<=windowRange[1]);
  const labels=['Refill date',...names,'Other projects'];
  const rows=points.map(p=>[new Date(p.at),...names.map(name=>p.costs?p.costs[name]??0:null),p.costs?Object.entries(p.costs).filter(([name])=>!names.includes(name)).reduce((n,[,v])=>n+v,0):null]);
  const options={labels,colors:palette.slice(0,names.length).concat('#999999'),ylabel:'Credit equivalent',xlabel:'Refill end / current snapshot',dateWindow:windowRange.every(Number.isFinite)?windowRange:null,valueRange:[0,null],drawPoints:true,pointSize:3,strokeWidth:2,connectSeparatedPoints:false,legend:'always',labelsSeparateLines:false,
   labelsDiv:root.querySelector('#refill-cost-history-legend'),
   axes:{y:{axisLabelFormatter:number,valueFormatter:n=>number(n)+' credits'},x:{...window.stewardMonthAxis,valueFormatter:n=>new Date(n).toLocaleString()}},
   legendFormatter:data=>{
    const container=document.createElement('div');container.style.display='contents';
    const hovered=points.find(p=>p.at===data.x);
    if(data.x!=null){const p=hovered;const title=document.createElement('strong');title.textContent=p?`${date(p.since)} – ${p.current?'Current':date(p.until)}${p.efficiency?.percent==null?'':` · ${p.efficiency.lowerBound?'at least ':''}${p.efficiency.percent}% used${p.current?' so far':''}`}`:date(data.x);container.append(title);}
    for(const item of data.series){const span=document.createElement('span');span.style.color=item.color;span.textContent=item.label+(item.y==null?'':': '+number(item.y));if(item.label!=='Other projects'&&root.createProjectIcon)span.prepend(root.createProjectIcon(item.label));container.append(span);}
    if(hovered?.costs){
     const other=Object.entries(hovered.costs).filter(([name,value])=>!names.includes(name)&&value>0).sort((a,b)=>b[1]-a[1]);
     if(other.length){const breakdown=document.createElement('span');breakdown.style.cssText='flex-basis:100%;white-space:normal;color:var(--muted-foreground)';breakdown.textContent='Other: '+other.slice(0,5).map(([name,value])=>name+' '+number(value)).join(' · ')+(other.length>5?' · +'+(other.length-5)+' more':'');container.append(breakdown);}
    }
    return container.outerHTML;
   },
   clickCallback:(_event,x)=>{
    const visible=points.filter(p=>p.at>=windowRange[0]&&p.at<=windowRange[1]);
    if(!visible.length||!Number.isFinite(x))return;
    const p=visible.reduce((nearest,p)=>Math.abs(p.at-x)<Math.abs(nearest.at-x)?p:nearest);
    selected=p.since;select.value=selected;revealReport=true;root.selectStewardView?.('conversation');section.open=true;body.replaceChildren();root.querySelector('#refill-token-efficiency').textContent='';request();
   },
  };
  if(costGraph)costGraph.updateOptions({...options,file:rows});
  else costGraph=new Dygraph(historyChart,rows,options);
  fitHistory();
  const index=points.findIndex(p=>p.since===selected);if(index>=0)costGraph.setSelection(index);
 }
 root.addEventListener('steward-date-window',drawHistory);
 new ResizeObserver(()=>{if(!historyChart.clientWidth)return;if(!costGraph)drawHistory();else fitHistory();}).observe(historyChart.parentElement);
 window.addEventListener('resize',()=>requestAnimationFrame(()=>{if(!costGraph)drawHistory();else fitHistory();}));
 historySection.addEventListener('toggle',()=>{if(historySection.open)requestAnimationFrame(drawHistory);});
 function request(){
  finish?.(false);ready=false;pending=new Promise(resolve=>{finish=resolve;});
  const requestId=++serial;status.textContent='Reading usage…';
  window.dispatchEvent(new CustomEvent('steward:refill-tokens',{detail:{since:selected,requestId}}));
  return pending;
 }
 root.prepareRefillTokens=async()=>{loaded=true;const ok=ready||await (pending??request());if(!ok)throw new Error('Refill usage unavailable.');};
 for(const disclosure of [section,historySection])disclosure.addEventListener('toggle',()=>{if(disclosure.open&&!loaded){loaded=true;request();}});
 select.addEventListener('change',()=>{selected=select.value;body.replaceChildren();root.querySelector('#refill-token-efficiency').textContent='';request();});
 window.addEventListener('steward:thread-health-result',()=>{if(section.open||historySection.open)request();});
 window.addEventListener('steward:refill-tokens-result',event=>{
  const {requestId,result}=event.detail;if(requestId!==serial)return;
  if(result.error){status.textContent=result.error;loaded=false;finish?.(false);pending=null;return;}
  const {periods,period,report}=result;selected=period.since;
  timeline=result.timeline??[];drawHistory();
  const efficiency=period.efficiency;
  root.querySelector('#refill-token-efficiency').textContent=efficiency?.percent==null?'Refill efficiency unknown':`Refill efficiency: ${efficiency.lowerBound?'at least ':''}${efficiency.percent}% used${period.current?' so far':''}`;
  select.replaceChildren(...periods.map(p=>{const option=document.createElement('option');option.value=p.since;option.textContent=p.current?`${date(p.since)} – Current`:`${date(p.since)} – ${date(p.until)} · ${p.kind==='user-requested-reset'?'User reset':p.kind==='scheduled-refill'?'Weekly refill':'Early refill'}`;option.selected=p.since===selected;return option;}));
  body.replaceChildren(...report.rows.map((r,i)=>{
   const tr=document.createElement('tr');
   const share=r.estimatedShare===null?'—':`${(r.estimatedShare*100).toFixed(1)}%`;
   const fresh=r.freshInput-(r.automaticReviewInput-r.automaticReviewCachedInput);
   const cached=r.cached_input_tokens-r.automaticReviewCachedInput;
   const output=r.output_tokens-r.automaticReviewOutput;
   for(const value of [i+1,r.name,share,number(r.estimate.credits)+(r.estimate.unpricedTokens?' · Partial estimate':''),number(fresh),number(cached),number(output)]){const td=document.createElement('td');td.textContent=value;tr.append(td);}
   const bar=document.createElement('span');bar.className='refill-token-bar';bar.style.width=`${Math.max(0,Math.min(100,(r.estimatedShare??0)*100))}%`;tr.children[2].append(bar);return tr;
  }));
  ready=true;finish?.(true);pending=null;
  if(revealReport){revealReport=false;select.focus({preventScroll:true});section.scrollIntoView({behavior:'smooth',block:'start'});}
  const c=report.coverage;
  const gaps=c.missing+c.unreadable+c.invalidLines+c.missingBaseline;
  const unknown=report.rows.reduce((n,r)=>n+r.estimate.unpricedTokens,0);
  status.textContent=[gaps?'Some usage records are missing':'',unknown?'Some models have no listed rate':'',report.rows.length?'':'No recorded usage'].filter(Boolean).join(' · ');
 });
})();
