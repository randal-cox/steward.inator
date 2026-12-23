import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readEngagement, localParts, engagementStart, monitoringAssessment, planFitStatus, refillPace } from "./dashboard-data.mjs";
import {createActivityCache} from "./activity-cache.mjs";
import {readFile} from "node:fs/promises";
import { zstdCompressSync } from "node:zlib";

test("activity counts user events once across fork copies, excludes other events and future activity", async () => {
  const dir = await mkdtemp(join(tmpdir(), "steward-activity-"));
  try {
    const user = (timestamp, message) => ({ type: "event_msg", timestamp, payload: { type: "user_message", message } });
    const event = user("2026-11-28T01:15:00Z", "Synthetic user message");
    const records = [event,
      user("2026-11-28T23:00:00Z", "After snapshot"),
      user("2026-11-28T02:00:00Z", "<codex_delegation>Generated</codex_delegation>"),
      { type: "response_item", timestamp: event.timestamp, payload: { role: "user", type: "message", content: "Duplicate representation" } },
    ];
    const a = join(dir, "a.jsonl"), b = join(dir, "b.jsonl");
    await writeFile(a, records.map(JSON.stringify).join("\n"));
    await writeFile(b, JSON.stringify(event));
    const result = await readEngagement([a,b], new Date("2026-11-28T20:00:00Z"));
    assert.deepEqual(result.data["2026-11-27"], [1155]);
    assert.deepEqual(result.data["2026-11-28"], []);
    assert.equal(result.snapshotMinute, 840);
    assert.equal(JSON.stringify(result).includes("Synthetic user"), false);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test("Central calendar boundaries follow daylight saving", () => {
  assert.deepEqual(localParts("2026-07-01T05:30:00Z"), {day:"2026-07-01",minute:30});
  assert.deepEqual(localParts("2026-11-28T05:30:00Z"), {day:"2026-11-27",minute:1410});
});

test("three-month coverage uses calendar months and clamps month ends", () => {
  assert.equal(engagementStart(new Date("2026-11-28T20:00:00Z")), "2026-08-28");
  assert.equal(engagementStart(new Date("2026-05-31T20:00:00Z")), "2026-02-28");
  assert.equal(engagementStart(new Date("2024-05-31T20:00:00Z")), "2024-02-29");
});

test("compressed histories are read and missing histories are disclosed", async () => {
  const dir = await mkdtemp(join(tmpdir(), "steward-compressed-"));
  try {
    const path = join(dir, "history.jsonl");
    await writeFile(path + ".zst", zstdCompressSync(JSON.stringify({
      type: "event_msg", timestamp: "2026-11-28T18:00:00Z",
      payload: {type:"user_message",message:"Synthetic compressed event"},
    })));
    const result = await readEngagement([path, join(dir,"missing.jsonl")], new Date("2026-11-28T20:00:00Z"));
    assert.deepEqual(result.data["2026-11-28"], [720]);
    assert.equal(result.unavailableHistories, 1);
  } finally { await rm(dir, {recursive:true,force:true}); }
});

test("current response-message schema takes precedence over duplicate event records", async () => {
  const dir = await mkdtemp(join(tmpdir(), "steward-schema-"));
  try {
    const path = join(dir,"history.jsonl");
    await writeFile(path, [
      {type:"event_msg", timestamp:"2026-11-28T18:00:00Z",payload:{type:"user_message",message:"Same message"}},
      {type:"response_item",timestamp:"2026-11-28T18:00:00.001Z",payload:{type:"message",role:"user",content:[{type:"input_text",text:"Same message"}]}},
      {type:"response_item",timestamp:"2026-11-28T18:01:00Z",payload:{type:"message",role:"user",content:[{type:"input_text",text:"# AGENTS.md instructions for a synthetic path"}]}},
    ].map(JSON.stringify).join("\n"));
    const result = await readEngagement([path], new Date("2026-11-28T20:00:00Z"));
    assert.deepEqual(result.data["2026-11-28"], [720]);
  } finally { await rm(dir,{recursive:true,force:true}); }
});

test("monitoring card distinguishes whole-cycle projection from interval burn",()=>{
  const state={derived_from:["now","previous"],included_usage:{cycle_began_at:"2026-11-27T00:00:00Z"}};
  const common={plan_type:"pro",resets_at:"2026-12-04T00:00:00Z",window_duration_minutes:10080,purchased_credit_balance:0,purchased_credit_usd:0,banked_full_resets:3};
  const previous={...common,id:"previous",observed_at:"2026-11-28T08:00:00Z",included_used_percent:14,included_remaining_percent:86};
  const now={...common,id:"now",observed_at:"2026-11-28T16:00:00Z",included_used_percent:20,included_remaining_percent:80};
  const card=monitoringAssessment(state,[previous,now]);
  assert.equal(card.burnPoints,6);assert.equal(card.intervalHours,8);assert.equal(card.projectedPercent,84);assert.equal(card.creditsUnchanged,true);
  assert.equal(monitoringAssessment(state,[now]).burnPoints,null);
});

test("plan-fit verdict is withdrawn when evidence is stale, mismatched or malformed",()=>{
  const at="2026-11-28T23:00:00Z",state={updated_at:at,plan:{type:"pro"}};
  const value={schema_version:1,assessment_id:"assessment",assessed_at:at,based_on_observation_at:at,plan_type:"pro",plan_label:"Pro",verdict:"good-fit",headline:"Good plan fit",summary:"Recent use fits.",recommendation:"Keep this plan.",confidence:"moderate",rationale:["Recent demand."],derived_from:["reading"]};
  const now=Date.parse(at);
  assert.equal(planFitStatus(value,state,now).status,"current");
  assert.equal(planFitStatus(value,state,now+86400001).status,"outdated");
  assert.equal(planFitStatus(value,{...state,plan:{type:"plus"}},now).status,"outdated");
  assert.equal(planFitStatus(value,{...state,updated_at:"2026-11-28T23:01:00Z"},now).status,"outdated");
  assert.equal(planFitStatus({...value,verdict:"made-up"},state,now).status,"unavailable");
  assert.equal(planFitStatus(null,state,now).assessment,null);
});

test("refill pace fixes projections to the reading while distinguishing faster recent use",()=>{
 const start="2026-11-27T00:00:00Z",at="2026-11-28T16:00:00Z",end="2026-12-04T00:00:00Z";
 const state={derived_from:["now","before"],included_usage:{cycle_began_at:start,resets_at:end,cycle_status:"confirmed-scheduled-refill"}};
 const common={plan_type:"pro",resets_at:end,window_duration_minutes:10080,purchased_credit_balance:0,banked_full_resets:3};
 const history=[{...common,id:"before",observed_at:"2026-11-28T08:00:00Z",included_used_percent:14,included_remaining_percent:86},{...common,id:"now",observed_at:at,included_used_percent:20,included_remaining_percent:80}];
 const pace=refillPace(state,history,Date.parse(at));assert.equal(pace.status,"on-pace");assert.equal(pace.projectedPercent,84);assert.equal(pace.recentProjectedPercent,116);
 assert.equal(refillPace(state,history,Date.parse(at)+3600000).projectedPercent,84);
 assert.equal(refillPace(state,history,Date.parse(at)+86400001).status,"unavailable");
 assert.equal(refillPace(state,history,Date.parse(end)).status,"unavailable");
 assert.equal(refillPace({...state,included_usage:{...state.included_usage,cycle_status:"apparent"}},history,Date.parse(at)).status,"unavailable");
 history[1].included_used_percent=60;history[1].included_remaining_percent=40;assert.equal(refillPace(state,history,Date.parse(at)).status,"over-pace");
});

test("activity cache persists metadata without text and invalidates changed histories",async()=>{
 const dir=await mkdtemp(join(tmpdir(),"steward-cache-"));
 try {
  const path=join(dir,"history.jsonl"),file=join(dir,"cache.json"),now=new Date("2026-11-28T18:00:00Z");
  const record=(timestamp,message)=>JSON.stringify({type:"event_msg",timestamp,payload:{type:"user_message",message}})+"\n";
  await writeFile(path,record("2026-11-28T17:00:00Z","PRIVATE FIXTURE TEXT"));
  let cache=await createActivityCache(file);
  const first=await readEngagement([path],now,undefined,"America/Chicago",cache);
  const saved=await readFile(file,"utf8");assert.ok(!saved.includes("PRIVATE FIXTURE TEXT"));
  cache=await createActivityCache(file);
  assert.deepEqual(await readEngagement([path],now,undefined,"America/Chicago",cache),first);
  await writeFile(path,record("2026-11-28T17:00:00Z","PRIVATE FIXTURE TEXT")+record("2026-11-28T17:30:00Z","A new event"));
  const updated=await readEngagement([path],now,undefined,"America/Chicago",cache);
  assert.equal(updated.data["2026-11-28"].length,2);
 }finally{await rm(dir,{recursive:true,force:true});}
});
test("cached events respect future cutoffs, time zones and fork deduplication",async()=>{
 const dir=await mkdtemp(join(tmpdir(),"steward-cache-time-"));
 try{
  const a=join(dir,"a.jsonl"),b=join(dir,"b.jsonl"),file=join(dir,"cache.json");
  const events=["2026-11-28T00:30:00Z","2026-11-28T02:00:00Z"].map(timestamp=>JSON.stringify({type:"event_msg",timestamp,payload:{type:"user_message",message:timestamp}})).join("\n")+"\n";
  await writeFile(a,events);await writeFile(b,events);const cache=await createActivityCache(file);
  const first=await readEngagement([a,b],new Date("2026-11-28T01:00:00Z"),undefined,"UTC",cache);assert.equal(first.data["2026-11-28"].length,1);
  const later=await readEngagement([a,b],new Date("2026-11-28T03:00:00Z"),undefined,"UTC",cache);assert.equal(later.data["2026-11-28"].length,2);
  const local=await readEngagement([a,b],new Date("2026-11-28T03:00:00Z"),undefined,"America/Chicago",cache);assert.equal(local.data["2026-11-27"].length,2);
 }finally{await rm(dir,{recursive:true,force:true});}
});
