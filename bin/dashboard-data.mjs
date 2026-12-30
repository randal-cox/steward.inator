import { createReadStream } from "node:fs";
import { readFile, access, stat } from "node:fs/promises";
import { createInterface } from "node:readline";
import { createHash } from "node:crypto";
import { createZstdDecompress } from "node:zlib";
import {codexForecast} from './allowance-forecast.mjs';

export const zone = "America/Chicago";
const calendars = new Map();
function calendarFor(zone) {
  if (!calendars.has(zone)) calendars.set(zone,new Intl.DateTimeFormat("en-CA", {
  timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", hourCycle: "h23",
}));
  return calendars.get(zone);
}
export function localParts(at, timeZone = zone) {
  const p = Object.fromEntries(calendarFor(timeZone).formatToParts(new Date(at)).map(x => [x.type, x.value]));
  return { day: `${p.year}-${p.month}-${p.day}`, minute: Number(p.hour) * 60 + Number(p.minute) };
}

export function engagementStart(now,timeZone = zone) {
  const { day } = localParts(now,timeZone);
  const date = new Date(day + "T12:00:00Z");
  const start = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() - 3, 1, 12));
  const lastDay = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 0)).getUTCDate();
  start.setUTCDate(Math.min(date.getUTCDate(), lastDay));
  return start.toISOString().slice(0,10);
}

export async function readRefills(base = new URL("../", import.meta.url)) {
  const [state, ledger, observations, planFit] = await Promise.all([
    readFile(new URL("state/current.json", base), "utf8").then(JSON.parse),
    readFile(new URL("data/allowance-events.jsonl", base), "utf8"),
    readFile(new URL("data/usage-observations.jsonl", base), "utf8"),
    readFile(new URL("state/plan-fit.json", base), "utf8").then(JSON.parse).catch(()=>null),
  ]);
  const history=observations.split("\n").filter(x=>x.trim()).map(JSON.parse);
  return { state, events: ledger.split("\n").filter(x => x.trim()).map(JSON.parse), assessment: monitoringAssessment(state,history), pace:refillPace(state,history), forecast:codexForecast(state,history), planFit: planFitStatus(planFit,state) };
}

export function refillPace(state,observations,now=Date.now()) {
  const a=monitoringAssessment(state,observations);
  const start=Date.parse(state.included_usage.cycle_began_at);
  const end=Date.parse(state.included_usage.resets_at);
  const at=Date.parse(a?.observedAt);
  if(!a || !Number.isFinite(at) || !Number.isFinite(a.remainingPercent) || a.remainingPercent<0 || a.remainingPercent>100 || !Number.isFinite(start) || !Number.isFinite(end) || at<=start || end<=at || now>=end || now-at>86400000 || at>now+60000 || !state.included_usage.cycle_status?.startsWith("confirmed")) return {status:"unavailable",resetsAt:state.included_usage.resets_at};
  const used=100-a.remainingPercent;
  const projected=used/(at-start)*(end-start);
  const intervalRate=a.burnPoints!==null && a.intervalHours>0 ? a.burnPoints/a.intervalHours : null;
  return {status:projected<=100?"on-pace":"over-pace",observedAt:a.observedAt,resetsAt:a.resetsAt,usedPercent:used,remainingPercent:a.remainingPercent,projectedPercent:projected,
    recentProjectedPercent:intervalRate===null?null:used+intervalRate*(end-at)/3600000,
    intervalHours:a.intervalHours,burnPoints:a.burnPoints,cycleHours:(at-start)/3600000,
    allowedRate:a.remainingPercent/((end-at)/3600000),observationId:a.observationId};
}

export function planFitStatus(value,state,now=Date.now()) {
  const verdicts=["good-fit","review","consider-downgrade","consider-upgrade","insufficient-evidence"];
  const strings=["assessment_id","assessed_at","based_on_observation_at","plan_type","plan_label","headline","summary","recommendation","confidence"];
  const valid=value?.schema_version===1 && verdicts.includes(value.verdict) && strings.every(k=>typeof value[k]==="string"&&value[k].trim()&&value[k].length<2000)
    && Number.isFinite(Date.parse(value.assessed_at)) && Number.isFinite(Date.parse(value.based_on_observation_at))
    && Array.isArray(value.rationale) && value.rationale.length<=6 && value.rationale.every(x=>typeof x==="string"&&x.length<2000)
    && Array.isArray(value.derived_from) && value.derived_from.length>0 && value.derived_from.every(x=>typeof x==="string");
  if(!valid) return {status:"unavailable",assessment:null};
  const current=value.plan_type===state.plan.type && Date.parse(value.based_on_observation_at)===Date.parse(state.updated_at)
    && now-Date.parse(value.based_on_observation_at)<=86400000 && Date.parse(value.based_on_observation_at)<=now+60000;
  return {status:current?"current":"outdated",assessment:value};
}

export function monitoringAssessment(state, observations) {
  const current = observations.filter(o=>state.derived_from.includes(o.id)).sort((a,b)=>Date.parse(b.observed_at)-Date.parse(a.observed_at))[0];
  if (!current) return null;
  const previous = observations.filter(o=>Date.parse(o.observed_at)<Date.parse(current.observed_at) && o.plan_type===current.plan_type && Date.parse(o.resets_at)===Date.parse(current.resets_at) && o.window_duration_minutes===current.window_duration_minutes).sort((a,b)=>Date.parse(b.observed_at)-Date.parse(a.observed_at))[0];
  const elapsed = Date.parse(current.observed_at)-Date.parse(state.included_usage.cycle_began_at);
  const intervalHours = previous ? (Date.parse(current.observed_at)-Date.parse(previous.observed_at))/3600000 : null;
  const burn = previous && current.included_used_percent>=previous.included_used_percent ? current.included_used_percent-previous.included_used_percent : null;
  return {observationId:current.id,observedAt:current.observed_at,remainingPercent:current.included_remaining_percent,credits:current.purchased_credit_balance,creditUsd:current.purchased_credit_usd,bankedResets:current.banked_full_resets,resetsAt:current.resets_at,projectedPercent:elapsed>0 ? current.included_used_percent/elapsed*current.window_duration_minutes*60000 : null,burnPoints:burn,intervalHours,creditsUnchanged:previous ? current.purchased_credit_balance===previous.purchased_credit_balance : null,resetsUnchanged:previous ? current.banked_full_resets===previous.banked_full_resets : null};
}

// Only aggregate timestamps leave this reader. Do not expose message text.
export async function readEngagement(paths, now = new Date(), signal, timeZone = zone, cache) {
  const firstDay = engagementStart(now,timeZone);
  const cutoff = now.toISOString();
  const { day: today, minute: snapshotMinute } = localParts(now,timeZone);
  const messages = new Map();
  const seen = new Set();
  let unavailableHistories = 0;
  let next = 0;
  const minimumAt=Date.parse(firstDay+"T00:00:00Z")-86400000;
  const cacheFromAt=now.getTime()-100*86400000;
  const cacheFrom=new Date(cacheFromAt).toISOString();
  function aggregate({primary,legacy}) {
    const within=events=>events.flatMap(({id,at})=>{
      if(Date.parse(at)>now.getTime())return [];
      const {day,minute}=localParts(at,timeZone);
      return day<firstDay||day>today?[]:[{id,day,minute}];
    });
    const current=within(primary),fallback=within(legacy);
    for(const {id,day,minute} of current.length?current:fallback){
      if(seen.has(id))continue;
      seen.add(id);
      if(!messages.has(day))messages.set(day,[]);
      messages.get(day).push(minute);
    }
  }
  async function worker() {
    while (next < paths.length) {
      let path = paths[next++];
      try { await access(path); }
      catch (error) {
        if (error.code !== "ENOENT") throw error;
        path += ".zst";
        try { await access(path); }
        catch (error) {
          if (error.code !== "ENOENT") throw error;
          unavailableHistories++;
          continue;
        }
      }
      const fingerprint=cache?await stat(path):null;
      const cached=cache?.get(path,fingerprint,minimumAt);
      if(cached){aggregate(cached);continue;}
      const input = createReadStream(path, { encoding: path.endsWith(".zst") ? undefined : "utf8", signal });
      const content = path.endsWith(".zst") ? input.pipe(createZstdDecompress()) : input;
      if (content !== input) input.on("error", error => content.destroy(error));
      const lines = createInterface({ input: content, crlfDelay: Infinity });
      const primary = [], legacy = [];
      try {
        for await (const line of lines) {
          if (!line.includes('"user_message"') && !line.includes('"user"')) continue;
          let record;
          try { record = JSON.parse(line); } catch { continue; }
          const response = record.type === "response_item" && record.payload?.type === "message" && record.payload.role === "user";
          const event = record.type === "event_msg" && record.payload?.type === "user_message";
          if (!response && !event) continue;
          const at=Date.parse(record.timestamp);
          if (!Number.isFinite(at) || at<cacheFromAt) continue;
          const message = response ? (Array.isArray(record.payload.content) ? record.payload.content
            .filter(part => part.type === "input_text").map(part => part.text).join("\n") : "") : record.payload.message;
          if (typeof message !== "string" || !message.trim()) continue;
          if (/^\s*(?:# AGENTS\.md instructions|<(?:environment_context|permissions|codex_delegation|turn_aborted|subagent_notification)\b)/.test(message)) continue;
          // Forks may contain copies of the original history.
          const id = createHash("sha256").update(record.timestamp + "\0" + message).digest("hex");
          (response ? primary : legacy).push({id, at:new Date(at).toISOString()});
        }
        // Prefer response items within the requested window, not outside it.
        const value={from:cacheFrom,primary,legacy};
        cache?.set(path,fingerprint,value);
        aggregate(value);
      } catch (error) {
        if (error.code === "ENOENT") unavailableHistories++;
        else throw error;
      } finally {
        lines.close();
        content.destroy();
        input.destroy();
      }
    }
  }
  const results=await Promise.allSettled(Array.from({ length: Math.min(4, paths.length) }, worker));
  await cache?.flush();
  const failure=results.find(x=>x.status==='rejected');
  if(failure)throw failure.reason;
  const data = {};
  for (let at = Date.parse(firstDay + "T12:00:00Z"); at <= Date.parse(today + "T12:00:00Z"); at += 86400000) {
    const day = new Date(at).toISOString().slice(0, 10);
    data[day] = (messages.get(day) ?? []).sort((a, b) => a - b);
  }
  return { data, today, startDay: firstDay, snapshotMinute, observedAt: cutoff, unavailableHistories, projects: "Tracked projects", method: "candidate-human-user-messages" };
}
