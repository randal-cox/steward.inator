import {mkdir,readFile,writeFile,rename,lstat,unlink} from 'node:fs/promises';
import {join} from 'node:path';
const providers=['codex','claude'],dayPattern=/^\d{4}-\d{2}-\d{2}$/;
const validDay=s=>typeof s==='string'&&dayPattern.test(s)&&new Date(s+'T12:00:00Z').toISOString().slice(0,10)===s;
const validZone=z=>{try{new Intl.DateTimeFormat('en',{timeZone:z});return typeof z==='string';}catch{return false;}};

export function activitySnapshot({provider,timeZone,engagement,coverage={}}) {
  if(!providers.includes(provider)||!validZone(timeZone)||!validDay(engagement?.today)||!Number.isFinite(Date.parse(engagement?.observedAt)))throw Error('Invalid activity snapshot');
  const occupiedBins={};
  for(const [day,minutes] of Object.entries(engagement.data??{})) {
    if(!validDay(day)||day>engagement.today||!Array.isArray(minutes))throw Error('Invalid activity day');
    if(minutes.some(n=>!Number.isFinite(n)||n<0||n>=1440))throw Error('Invalid activity minute');
    occupiedBins[day]=[...new Set(minutes.map(n=>Math.floor(n/15)))].sort((a,b)=>a-b);
  }
  return {schemaVersion:1,provider,timeZone,observedAt:new Date(engagement.observedAt).toISOString(),today:engagement.today,binMinutes:15,occupiedBins,
    coverage:{scope:typeof coverage.scope==='string'?coverage.scope:'tracked-projects',incomplete:coverage.incomplete===true||(engagement.unavailableHistories??0)>0}};
}

export function validateActivitySnapshot(value) {
  if(value?.schemaVersion!==1||value.binMinutes!==15||!value.occupiedBins||Object.keys(value.occupiedBins).length>400)throw Error('Invalid activity format');
  const data={};for(const [day,bins] of Object.entries(value.occupiedBins)){
    if(!Array.isArray(bins)||bins.length>96||bins.some(n=>!Number.isInteger(n)||n<0||n>=96))throw Error('Invalid activity bins');
    data[day]=bins.map(n=>n*15);
  }
  return activitySnapshot({provider:value.provider,timeZone:value.timeZone,engagement:{today:value.today,observedAt:value.observedAt,data},coverage:value.coverage});
}

export function combineActivity(own,other,now=new Date()) {
  if(!other||own.provider===other.provider||own.timeZone!==other.timeZone||Date.parse(other.observedAt)>+new Date(now)+60000)return null;
  const daily={};
  for(const day of [...new Set([...Object.keys(own.occupiedBins),...Object.keys(other.occupiedBins)])].sort()){
    const a=own.occupiedBins[day],b=other.occupiedBins[day];
    const overlap=a&&b?a.filter(n=>b.includes(n)).length/4:null;
    daily[day]={own:a?a.length/4:null,other:b?b.length/4:null,combined:a&&b?new Set([...a,...b]).size/4:null,overlap};
  }
  return {providers:[own.provider,other.provider],observedAt:own.observedAt,otherObservedAt:other.observedAt,timeZone:own.timeZone,daily,
    incomplete:own.coverage.incomplete||other.coverage.incomplete,incompleteProviders:[own,other].filter(p=>p.coverage.incomplete).map(p=>p.provider),stale:+new Date(now)-Date.parse(other.observedAt)>86400000};
}

// Exchange only timestamp bins. Never send source histories or account records.
export function createActivityExchange({directory,provider,now=()=>new Date()}) {
  if(!providers.includes(provider)||!directory)throw Error('Choose an activity folder and provider');
  let serial=0;
  return async function update(engagement,timeZone,coverage={}) {
    const own=activitySnapshot({provider,timeZone,engagement,coverage});
    await mkdir(directory,{recursive:true,mode:0o700});
    const temp=join(directory,`.${provider}-${process.pid}-${++serial}-${Math.random().toString(36).slice(2)}.tmp`);
    try{await writeFile(temp,JSON.stringify(own)+'\n',{mode:0o600,flag:'wx'});await rename(temp,join(directory,provider+'.json'));}
    finally{await unlink(temp).catch(()=>{});}
    const otherProvider=providers.find(p=>p!==provider),path=join(directory,otherProvider+'.json');
    let other;
    try{const info=await lstat(path);if(!info.isFile()||info.size>1024*1024)return null;other=validateActivitySnapshot(JSON.parse(await readFile(path,'utf8')));}
    catch(error){if(error.code==='ENOENT')return null;return {status:'unavailable',provider:otherProvider};}
    if(other.provider!==otherProvider)return {status:'unavailable',provider:otherProvider};
    const result=combineActivity(own,other,now());
    return result??{status:'unavailable',provider:otherProvider};
  };
}
