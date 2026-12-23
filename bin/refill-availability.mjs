// Dashboard display policy: remaining daily capacity relative to a full cycle.
export function refillAvailability(usage,observedAt,now=Date.now()){
 const end=Date.parse(usage?.resets_at),at=Date.parse(observedAt);
 const remaining=usage?.remaining_percent,minutes=usage?.window_duration_minutes;
 if(!Number.isFinite(end)||!Number.isFinite(at)||!Number.isFinite(remaining)||remaining<0||remaining>100||!Number.isFinite(minutes)||minutes<=0||!usage?.cycle_status?.startsWith('confirmed')||!Number.isFinite(now)||at>now+60000||now-at>86400000)return {status:'unavailable'};
 if(end<at||end-at>minutes*60000+60000)return {status:'unavailable'};
 const left=end-now;
 if(left<=0)return {status:'reset-due',remainingPercent:remaining};
 const daysLeft=left/86400000,nominalPerDay=100/(minutes/1440),availablePerDay=remaining/daysLeft;
 const percent=availablePerDay/nominalPerDay*100;
 if(!Number.isFinite(percent)||!Number.isFinite(nominalPerDay))return {status:'unavailable'};
 const status=percent<50?'critical':percent<80?'limited':percent<=125?'balanced':percent<=200?'surplus':'excess';
 return {status,percent,availablePerDay,nominalPerDay,daysLeft,remainingPercent:remaining,observedAt};
}
