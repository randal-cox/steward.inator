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
    const step=Math.max(1,Math.ceil(ticks.length/Math.max(1,Math.floor(pixels/85))));
    return ticks.filter((_,i)=>i%step===0);
  }};
})();
