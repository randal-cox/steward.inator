(() => {
  const month=at=>{
    const parts=new Intl.DateTimeFormat('en-CA',{timeZone:window.stewardTimeZone?.()??'UTC',year:'numeric',month:'2-digit'}).formatToParts(new Date(at));
    return parts.find(p=>p.type==='year').value+'-'+parts.find(p=>p.type==='month').value;
  };
  window.stewardMonthAxis={axisLabelFormatter:month,pixelsPerLabel:85,ticker:(min,max,pixels)=>{
    const first=month(min),last=month(max),ticks=[{v:min,label:first}];
    let y=Number(first.slice(0,4)),m=Number(first.slice(5));
    for(let i=0;i<130;i++){
      if(++m>12){m=1;y++;}
      const label=y+'-'+String(m).padStart(2,'0');if(label>last)break;
      const day=label+'-01',v=document.getElementById('steward-refill-pattern').localMidnight(day);
      if(v>min&&v<=max)ticks.push({v,label});
    }
    if(max<=min||pixels<=0)return ticks.slice(0,1);
    const gap=(a,b)=>(b.v-a.v)/(max-min)*pixels;
    // Prefer the calendar boundary when the partial first month crowds it.
    if(ticks.length>1&&gap(ticks[0],ticks[1])<85)ticks.shift();
    const spaced=[];
    for(const tick of ticks)if(!spaced.length||gap(spaced.at(-1),tick)>=85)spaced.push(tick);
    return spaced;
  }};
})();
