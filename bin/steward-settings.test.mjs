import test from "node:test";
import assert from "node:assert/strict";
import {mkdtemp,rm,readFile} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {DEFAULT_SETTINGS,validateSettings,createSettingsStore,scopedThreads,selectThreads,threadNumber,resolveSidebarSections} from "./steward-settings.mjs";

test("fresh profiles default to Projects and recent chats without personal paths",()=>{
  assert.deepEqual(DEFAULT_SETTINGS.scope.sectionIds,["threads"]);
  assert.deepEqual(DEFAULT_SETTINGS.scope.roots,[]);
  assert.equal(DEFAULT_SETTINGS.threads.strategy,"recent");
  assert.equal(DEFAULT_SETTINGS.appearance.timeZone,"auto");
});
test("settings reject invalid thresholds, zones and naming patterns",()=>{
  for(const change of [v=>v.context.urgentPercent=70,v=>v.appearance.timeZone="Not/AZone",v=>v.threads.nameTemplate="thread {n} {n}"]){
    const value=structuredClone(DEFAULT_SETTINGS);change(value);assert.throws(()=>validateSettings(value));
  }
  assert.equal(threadNumber("TASK [2026] #004","Task [2026] #{n}"),4);
  assert.equal(threadNumber("TASK 2026 #004","Task [2026] #{n}"),null);
});
test("sidebar legacy project IDs map to local database IDs before selecting scope",()=>{
  const global={"electron-persisted-atom-state":{"sidebar-custom-sections-v3":{account:{sections:[{id:"work",name:"Work",itemKeys:["codex:project:legacy"],hostSectionIds:{local:"host-work"}}]}}},"app-server-project-id-by-legacy-project-id-by-host":{"local:/codex":{legacy:"db1"}}};
  const {sections}=resolveSidebarSections(global,[{id:"db1"},{id:"db2"}],"/codex");
  assert.deepEqual(sections[0].items,["codex:project:db2"]);
  assert.deepEqual(sections[1].items,["codex:project:db1"]);
});
test("settings persist atomically and reject a stale concurrent save",async()=>{
  const dir=await mkdtemp(join(tmpdir(),"steward-settings-"));
  try{
    const path=join(dir,"settings.json"),store=createSettingsStore(path);
    const opening=await store.read();assert.equal(opening.revision,0);
    const value=structuredClone(opening.value);value.appearance.theme="dark";
    const outcomes=await Promise.allSettled([store.save({expectedRevision:0,value}),store.save({expectedRevision:0,value})]);
    assert.equal(outcomes.filter(x=>x.status==="fulfilled").length,1);
    assert.equal((await store.read()).value.appearance.theme,"dark");
    assert.equal(JSON.parse(await readFile(path,"utf8")).revision,1);
  }finally{await rm(dir,{recursive:true,force:true});}
});
const inventory={projects:[{id:"p1",name:"One"},{id:"p2",name:"Two"}],sections:[
  {id:"threads",name:"Projects",items:["codex:project:p2"]},
  {id:"custom",name:"Work",localId:"local-work",items:["codex:project:p1","codex:thread:local:direct"]},
]};
const rows=[
  {id:"a",projectId:"p1",cwd:"/one",title:"thread 9",updated:1,created:1,archived:0},
  {id:"b",projectId:"p1",cwd:"/one",title:"thread 3",updated:3,created:2,is_pinned:1,archived:0},
  {id:"c",projectId:"p1",cwd:"/one",title:"Notes",updated:2,created:3,archived:0},
  {id:"old",projectId:"p1",cwd:"/one",title:"thread 99",updated:4,created:4,archived:1},
  {id:"other",projectId:"p2",cwd:"/two",title:"Other",updated:1,created:1,archived:0},
  {id:"direct",projectId:null,cwd:"/direct",title:"Direct",updated:1,created:1,archived:0},
];
test("sidebar scope includes its projects, direct chats and history without widening",()=>{
  const inv={...inventory,threads:rows};const value=structuredClone(DEFAULT_SETTINGS);value.scope.sectionIds=["custom"];
  assert.deepEqual(scopedThreads(inv,value).map(t=>t.id),["a","b","c","old","direct"]);
  value.scope.sectionIds=["missing"];assert.throws(()=>scopedThreads(inv,value));
  value.scope={kind:"folders",sectionId:"threads",roots:["/on"],extraProjectIds:[]};
  assert.deepEqual(scopedThreads(inv,value),[]);
});
test("thread selectors distinguish numbering, recency, creation, pins and all active",()=>{
  const value=structuredClone(DEFAULT_SETTINGS);const group=rows.filter(t=>t.projectId==="p1");
  for(const [strategy,ids] of [["numbered",["a"]],["recent",["b"]],["newest",["c"]],["pinned",["b"]],["all",["b","c","a"]]]){
    value.threads.strategy=strategy;assert.deepEqual(selectThreads(group,inventory,value).map(t=>t.id),ids);
  }
  value.threads.strategy="numbered";
  assert.equal(selectThreads([rows[4]],inventory,value)[0].number,null);
});

test("legacy single section migrates and multiple sections form a deduplicated union",()=>{
  const legacy=structuredClone(DEFAULT_SETTINGS);delete legacy.scope.sectionIds;legacy.scope.sectionId="custom";
  const migrated=validateSettings(legacy);assert.deepEqual(migrated.scope.sectionIds,["custom"]);assert.equal("sectionId" in migrated.scope,false);
  migrated.scope.sectionIds=["custom","threads"];
  assert.deepEqual(scopedThreads({...inventory,threads:rows},migrated).map(t=>t.id),rows.map(t=>t.id));
  migrated.scope.sectionIds=[];assert.throws(()=>validateSettings(migrated));
});
