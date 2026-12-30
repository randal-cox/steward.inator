import {defaultMailboxDirectory} from './swarm-location.mjs';
import {createSwarmReader} from './swarm-sources.mjs';
import {readCodexAccount} from './codex-account-reader.mjs';
import {saveAccountReading} from './save-account-reading.mjs';
import {readProjectIcons} from './project-icons.mjs';
import {createRefillTokenReader} from './refill-token-report.mjs';
import {exportDashboardPdf} from './dashboard-pdf.mjs';
import {createProjectMetricsReader} from './project-metrics.mjs';
import {createConversationReader,projectHistories} from './conversation-volume.mjs';
import { newestContext } from "./context-readings.mjs";
import { openCodexChat } from "./open-chat.mjs";
import { execFile } from "node:child_process";
import { readFile,copyFile,mkdir } from "node:fs/promises";
import { createServer } from "node:http";
import { homedir } from "node:os";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createSettingsStore, DEFAULT_SETTINGS, readCodexInventory, scopedThreads, selectThreads, resolvedTimeZone, validateSettings } from "./steward-settings.mjs";
import { promisify } from "node:util";

import { readRefills, readEngagement, engagementStart } from "./dashboard-data.mjs";
import { createActivityCache } from "./activity-cache.mjs";
import {createActivityExchange,activitySnapshot,combineActivity} from './provider-activity.mjs';
import {readClaudeActivitySource} from './claude-activity-source.mjs';

const exec = promisify(execFile);
const home = homedir();
const codexDir = process.env.CODEX_HOME || join(home,".codex");
const base = resolve(dirname(fileURLToPath(import.meta.url)),"..");
const legacy = await readFile(join(base,"data/usage-observations.jsonl"),"utf8").then(s => s.trim().length > 0).catch(() => false);
const initial = structuredClone(DEFAULT_SETTINGS);
// Scope is configured per installation; no owner-specific defaults.
const settings = createSettingsStore(join(base,"state/settings.json"),initial);
const activityCache=await createActivityCache(join(base,"state/activity-cache.json"));
const activityDirectory=process.env.STEWARD_ACTIVITY_DIR||join(base,'state/provider-activity');
const exchangeActivity=createActivityExchange({provider:'codex',directory:activityDirectory});
const readConversationVolume=await createConversationReader(join(base,'state/conversation-volume-cache.json'));
const readProjectMetrics=await createProjectMetricsReader(join(base,'state/project-metrics-cache.json'));
async function configuration() {
  const record = await settings.read();
  const inventory = await readCodexInventory(codexDir);
  return {...record,sections:inventory.sections.map(({id,name,items}) => ({id,name,projectIds:items.filter(k=>k.startsWith("codex:project:")).map(k=>k.slice(14))})),projects:inventory.projects.map(p=>({...p,roots:inventory.roots.filter(r=>r.project_id===p.id).map(r=>r.path)})),timeZone:resolvedTimeZone(record.value),capabilities:{codexTheme:false,directMessaging:false,compact:false}};
}
const mailboxDirectory=defaultMailboxDirectory(base);
const readSwarm=createSwarmReader({directory:mailboxDirectory,cachePath:join(base,'state/swarm-sources-cache.json'),inventory:()=>readCodexInventory(codexDir)});
const report = new URL("../reports/refill-pattern.html", import.meta.url);
const host = "127.0.0.1";
const port = 8767;
const origin = `http://${host}:${port}`;


async function collect(provided) {
  const record = provided?.record ?? await settings.read();
  const inventory = provided?.inventory ?? await readCodexInventory(codexDir);
  const selected = selectThreads(scopedThreads(inventory,record.value),inventory,record.value);
  const threads = await Promise.all(selected.map(async row => ({
    id:row.id,project:row.project,title:row.title,number:row.number,
    context:await newestContext(row.rollout_path),
  })));
  return {refreshedAt:new Date().toISOString(),threads,settings:record,timeZone:resolvedTimeZone(record.value)};
}
async function collectDashboard(checkAccount = false) {
  let accountError;
  const accountCheck=checkAccount?(async()=>{
    let raw;
    try{raw=await readCodexAccount();}
    catch(error){accountError=error.message;return;}
    try{await saveAccountReading(base,raw);}
    catch(error){accountError=error.message.includes('different account')?error.message:"Balance couldn't be saved. Check Steward's local data.";}
  })():Promise.resolve();
  const observedAt = new Date();
  const record = await settings.read();
  const inventory = await readCodexInventory(codexDir);
  const timeZone = resolvedTimeZone(record.value);
  const histories=projectHistories(scopedThreads(inventory,record.value),inventory);
  const conversation=readConversationVolume(histories,inventory,AbortSignal.timeout(45000),timeZone).then(snapshot=>readProjectMetrics(snapshot,histories,inventory));
  const paths = [...new Set(scopedThreads(inventory,record.value).filter(t => t.updated >= Date.parse(engagementStart(observedAt,timeZone)+"T00:00:00Z")).map(t => t.rollout_path))];
  const swarm=readSwarm({force:checkAccount});
  const results = await Promise.allSettled([collect({record,inventory}),accountCheck.then(()=>readRefills()),readEngagement(paths,observedAt,AbortSignal.timeout(45000),timeZone,activityCache),conversation,swarm]);
  const result = {accountError,refreshedAt:observedAt.toISOString(),settings:record,timeZone,projectIcons:await readProjectIcons(inventory)};
  for (const [index,name] of ["health","refills","engagement","conversation","swarm"].entries()) {
    if (results[index].status === "fulfilled") Object.assign(result,name === "health" ? results[index].value : {[name]:results[index].value});
    else result[name+"Error"] = name === "swarm" ? "Messages unavailable." : name === "health" ? "Thread health unavailable." : name === "refills" ? "Refill records unavailable." : name === "engagement" ? "Time engagement unavailable." : "Conversation volume unavailable.";
  }
  if(result.engagement){
    try{
      result.activityHours=await exchangeActivity(result.engagement,timeZone);
      if(!result.activityHours){
        const peer=await readClaudeActivitySource({base,directory:activityDirectory,timeZone,now:observedAt});
        if(peer)result.activityHours=combineActivity(activitySnapshot({provider:'codex',timeZone,engagement:result.engagement}),peer,observedAt);
      }
    }catch{result.activityHours={status:'unavailable',provider:'claude'};}
  }
  return result;
}

const readRefillTokens=createRefillTokenReader(base);
let warmingRefillTokens=false;
function warmRefillTokens(){
 if(warmingRefillTokens)return;
 warmingRefillTokens=true;
 execFile(process.execPath,[join(base,'bin/precompute-refill-tokens.mjs')],{timeout:180000,maxBuffer:8192},error=>{
  warmingRefillTokens=false;if(error)console.error('Refill usage cache update failed:',error.message);
 });
}
warmRefillTokens();
setInterval(warmRefillTokens,300000).unref();

let pendingPdf=false;
let pendingDashboard;
let pendingLiveDashboard;
let pending;
createServer(async (request, response) => {
  response.setHeader("Cache-Control", "no-store");
  if (!["GET","POST"].includes(request.method) || request.headers.host !== `${host}:${port}`) {
    response.writeHead(403).end();
    return;
  }
  try {
    if(request.url==='/messages'&&request.method==='GET'&&request.headers['sec-fetch-site']==='same-origin'){response.setHeader('Content-Type','application/json');response.end(JSON.stringify(await readSwarm()));return;}
    if(request.url?.startsWith('/refill-tokens?') && request.method==='GET' && request.headers['sec-fetch-site']==='same-origin') {
      response.setHeader('Content-Type','application/json');
      try{response.end(JSON.stringify(await readRefillTokens(new URL(request.url,origin).searchParams.get('since')||undefined)));}
      catch(error){console.error('Refill token report:',error.message);response.writeHead(503).end(JSON.stringify({error:'Could not read refill usage. Try opening Usage by refill again.'}));}
      return;
    }
    if (request.url === "/settings" && request.headers["sec-fetch-site"] === "same-origin") {
      response.setHeader("Content-Type","application/json");
      if (request.method === "POST") {
        if (request.headers.origin !== origin) {response.writeHead(403).end();return;}
        let body = "";
        for await (const chunk of request) {body += chunk;if (body.length > 16000) throw new Error("Settings are too large.");}
        try {
          const incoming = JSON.parse(body);
          const value = validateSettings(incoming.value);
          const inventory = await readCodexInventory(codexDir);
          if (value.scope.kind === "section" && value.scope.sectionIds.some(id=>!inventory.sections.some(s => s.id === id))) throw new Error("Choose an available sidebar section.");
          if (value.scope.extraProjectIds.some(id => !inventory.projects.some(p => p.id === id))) throw new Error("Choose available additional projects.");
          await settings.save({...incoming,value});
        }
        catch (error) {response.writeHead(409).end(JSON.stringify({error:error.message}));return;}
      }
      response.end(JSON.stringify(await configuration()));
      return;
    }
    if (request.url === "/export-pdf") {
      if(request.method!=="POST"||request.headers["sec-fetch-site"]!=="same-origin"||request.headers.origin!==origin||request.headers["content-type"]!=="application/json"){response.writeHead(403).end();return;}
      if(pendingPdf){response.writeHead(409).end(JSON.stringify({error:"A PDF is already being exported."}));return;}
      pendingPdf=true;
      try {
        let body="";for await(const chunk of request){body+=chunk;if(Buffer.byteLength(body)>9*1024*1024)throw new Error("Snapshot too large");}
        const result=await exportDashboardPdf(JSON.parse(body).html,join(base,'output/pdf'));
        let savedTo='Steward output/pdf';
        try{await mkdir(join(home,'Downloads'),{recursive:true});await copyFile(join(base,'output/pdf',result.filename),join(home,'Downloads',result.filename));savedTo='Downloads';}catch(error){console.error('PDF Downloads copy failed:',error.message);}
        response.setHeader('Content-Type','application/json');response.end(JSON.stringify({filename:result.filename,url:'/exports/'+result.filename,savedTo}));
      }catch(error){console.error('PDF export failed:',error.message);response.writeHead(500).end(JSON.stringify({error:"Could not export the PDF. Try again."}));}
      finally{pendingPdf=false;}
      return;
    }
    if(request.url?.startsWith('/exports/')&&request.method==='GET') {
      const filename=request.url.slice(9);
      if(!/^Steward-dashboard-[\dTZ.-]+\.pdf$/.test(filename)){response.writeHead(404).end();return;}
      try{const bytes=await readFile(join(base,'output/pdf',filename));response.setHeader('Content-Type','application/pdf');response.setHeader('Content-Disposition','attachment; filename="'+filename+'"');response.end(bytes);}catch{response.writeHead(404).end();}
      return;
    }
    if (request.url === "/open-chat") {
      if (request.method !== "POST" || request.headers["sec-fetch-site"] !== "same-origin" || request.headers.origin !== origin || request.headers["content-type"] !== "application/json") {response.writeHead(403).end();return;}
      response.setHeader("Content-Type", "application/json");
      let body = "";
      for await (const chunk of request) {body += chunk;if (body.length > 256) {response.writeHead(413).end(JSON.stringify({error:"Chat request is too large."}));return;}}
      let threadId;
      try { threadId = JSON.parse(body).threadId; } catch {response.writeHead(400).end(JSON.stringify({error:"Invalid chat request."}));return;}
      const record = await settings.read();
      const inventory = await readCodexInventory(codexDir);
      const threads = selectThreads(scopedThreads(inventory,record.value),inventory,record.value);
      try { await openCodexChat(threadId, threads); }
      catch {response.writeHead(409).end(JSON.stringify({error:"Could not open this chat in Codex. Refresh and try again."}));return;}
      response.end(JSON.stringify({ok:true}));
      return;
    }
    if (request.method !== "GET") {response.writeHead(405).end();return;}
    if (request.url === "/" || request.url === "/refill-pattern.html") {
      response.setHeader("Content-Type", "text/html; charset=utf-8");
      response.end(await readFile(report));
    } else if (["/dashboard","/dashboard?account=1"].includes(request.url) && request.headers["sec-fetch-site"] === "same-origin") {
      const live=request.url === "/dashboard?account=1";
      if(live)pendingLiveDashboard ??= collectDashboard(true).finally(()=>{pendingLiveDashboard=null;});
      else if(!pendingLiveDashboard)pendingDashboard ??= collectDashboard().finally(()=>{pendingDashboard=null;});
      response.setHeader("Content-Type", "application/json");
      response.end(JSON.stringify(await (live?pendingLiveDashboard:pendingLiveDashboard||pendingDashboard)));
    } else if (request.url === "/thread-health" && request.headers["sec-fetch-site"] === "same-origin") {
      pending ??= collect().finally(() => { pending = null; });
      response.setHeader("Content-Type", "application/json");
      response.end(JSON.stringify(await pending));
    } else {
      response.writeHead(404).end();
    }
  } catch (error) {
    console.error("Steward request failed:", request.url, error.message);
    response.writeHead(503).end("Local thread data unavailable.");
  }
}).listen(port, host, () => console.log(`Steward dashboard: ${origin}`));
