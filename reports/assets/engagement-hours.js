(() => {
  const root=document.getElementById('steward-refill-pattern'),chart=root.querySelector('#rhythm-hours'),legend=root.querySelector('#rhythm-hours-legend'),source=root.querySelector('#rhythm-hours-source');
  const switcher=root.querySelector('#hours-source-switch'),radios=[...switcher.querySelectorAll('input')];
  const averageWindow=root.querySelector('#hours-average-window'),customDays=root.querySelector('#hours-average-days'),averageStatus=root.querySelector('#hours-average-status');
  const savedDays=root.stewardPreferences?.read('hoursAverageDays');
  let averageDays=Number.isInteger(savedDays)&&savedDays>=2&&savedDays<=365?savedDays:60;
  let snapshot=null,range=[-Infinity,Infinity],graph,selected=root.stewardPreferences?.read('hoursSource')??'combined';
  const label=p=>({codex:'Codex',claude:'Claude',combined:'Combined hours'}[p]??p);
  const shift=(day,n)=>new Date(Date.parse(day+'T12:00:00Z')+n*86400000).toISOString().slice(0,10);
  const size=minutes=>new Set(minutes.map(m=>Math.floor(m/15))).size/4;
  function showAverageControl(){
    averageWindow.value=[14,30,60].includes(averageDays)?String(averageDays):'custom';
    customDays.value=averageDays;customDays.closest('label').hidden=averageWindow.value!=='custom';
  }
  showAverageControl();
  averageWindow.addEventListener('change',()=>{
    customDays.closest('label').hidden=averageWindow.value!=='custom';
    if(averageWindow.value==='custom'){customDays.focus();return;}
    averageDays=Number(averageWindow.value);customDays.value=averageDays;
    root.stewardPreferences?.write('hoursAverageDays',averageDays);draw();
  });
  customDays.addEventListener('change',()=>{
    if(!customDays.reportValidity())return;
    averageDays=Number(customDays.value);root.stewardPreferences?.write('hoursAverageDays',averageDays);draw();
  });
  for(const radio of radios)radio.addEventListener('change',()=>{if(radio.checked){selected=radio.value;root.stewardPreferences?.write('hoursSource',selected);draw();}});
  function draw(){
    if(!snapshot?.engagement)return;
    const own=snapshot.engagement,peer=snapshot.activityHours,provider=snapshot.provider??'codex',paired=Boolean(peer?.daily&&peer.providers?.length===2);
    switcher.hidden=!paired;
    const choice=paired&&['codex','claude','both','combined'].includes(selected)?selected:provider;
    for(const radio of radios)radio.checked=radio.value===choice;
    const totalView=choice==='both'||choice==='combined';
    const affected=paired?(peer.incompleteProviders??(peer.incomplete?[peer.providers[1]]:[])).filter(p=>totalView||choice===p):[];
    const stale=paired&&peer.stale&&(totalView||choice===peer.providers[1]);
    source.textContent=paired?(stale?label(peer.providers[1])+' sync needed':affected.length?affected.map(label).join(' + ')+' history incomplete':''):peer?.status==='unavailable'?label(peer.provider)+' unavailable':'';
    source.hidden=!source.textContent;
    const metrics=choice==='both'?['codex','claude','combined']:[choice],days=[...new Set([...Object.keys(own.data),...(paired?Object.keys(peer.daily):[])])].sort();
    const daily=Object.fromEntries(metrics.map(metric=>[metric,Object.fromEntries(days.map(day=>{
      if(!paired)return [day,size(own.data[day])];
      const reading=peer.daily[day];
      const hours=metric==='combined'?(reading?.combined??reading?.own??reading?.other??size(own.data[day]??[])):metric===peer.providers[0]?reading?.own:reading?.other;
      return [day,hours??null];
    }))]));
    let visible=days.filter(day=>{const at=root.localMidnight(day);return at>=range[0]&&at<range[1];});
    const first=visible.findIndex(day=>metrics.some(m=>(daily[m][day]??0)>0));visible=first<0?[]:visible.slice(first);
    chart.hidden=!visible.length;
    if(!visible.length){legend.textContent='No activity in this range.';averageStatus.textContent='';return;}
    const average=(metric,day)=>{
      const end=day===own.today?shift(day,-1):day,values=Array.from({length:averageDays},(_,i)=>daily[metric][shift(end,-i)]);
      return values.every(Number.isFinite)?values.reduce((a,b)=>a+b,0)/averageDays:null;
    };
    const averageLabel=averageDays+'-day average';
    const names=['Day',...metrics.flatMap(m=>[label(m),metrics.length===1?averageLabel:label(m)+' · '+averageLabel])];
    const rows=visible.map(day=>[new Date(root.localMidnight(day)),...metrics.flatMap(m=>[daily[m][day],average(m,day)])]);
    averageStatus.textContent=rows.some(row=>row.some((value,i)=>i>0&&i%2===0&&Number.isFinite(value)))?'':'Not enough history for a '+averageDays+'-day average.';
    const colors={codex:'#55aaff',claude:'#d899ff',combined:'#39be83'},series={};
    for(let i=2;i<names.length;i+=2)series[names[i]]={drawPoints:false,strokeWidth:2.5,strokePattern:[6,4]};
    const localMidnight=root.localMidnight,weekends=visible.filter(day=>[0,6].includes(new Date(day+'T12:00:00Z').getUTCDay())).map(day=>[localMidnight(day),localMidnight(shift(day,1))]);
    const options={labels:names,colors:metrics.flatMap(m=>[colors[m],colors[m]]),series,ylabel:'Estimated hours',drawPoints:true,pointSize:3,strokeWidth:1.5,valueRange:[0,null],legend:'always',labelsDiv:legend,connectSeparatedPoints:false,
      axes:{x:{...window.stewardMonthAxis,valueFormatter:x=>new Date(x).toLocaleDateString()},y:{valueFormatter:y=>y.toFixed(1)+' h'}},
      underlayCallback:(context,area,g)=>{context.save();context.fillStyle='#b991e8';context.globalAlpha=.10;for(const [a,b] of weekends){const left=Math.max(area.x,g.toDomXCoord(a)),right=Math.min(area.x+area.w,g.toDomXCoord(b));if(right>left)context.fillRect(left,area.y,right-left,area.h);}context.restore();}};
    if(graph)graph.updateOptions({file:rows,...options});else graph=new Dygraph(chart,rows,options);
  }
  window.addEventListener('steward:thread-health-result',event=>{if(event.detail.engagement){snapshot=event.detail;draw();}});
  root.addEventListener('steward-date-window',event=>{range=event.detail;draw();});
  new ResizeObserver(()=>graph?.resize()).observe(chart);
})();
