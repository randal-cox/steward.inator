import { readFile, writeFile, rename, readdir } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import { join, resolve, sep, basename } from "node:path";

export const DEFAULT_SETTINGS = Object.freeze({
  schemaVersion: 1,
  scope: { kind: "section", sectionIds: ["threads"], roots: [], extraProjectIds: [] },
  threads: { strategy: "recent", nameTemplate: "thread {n}" },
  appearance: { theme: "system", timeZone: "auto" },
  context: { reviewPercent: 70, urgentPercent: 80 },
});
export function validateSettings(input) {
  const v = structuredClone(input);
  if (v?.schemaVersion !== 1 || !["section","folders"].includes(v.scope?.kind)) throw new Error("Choose a tracking scope.");
  v.scope.sectionIds ??= typeof v.scope.sectionId === "string" ? [v.scope.sectionId] : [];
  delete v.scope.sectionId;
  if (!Array.isArray(v.scope.sectionIds) || v.scope.sectionIds.length > 100 || v.scope.sectionIds.some(id => typeof id !== "string" || !id || id.length > 160) || (v.scope.kind === "section" && !v.scope.sectionIds.length)) throw new Error("Choose at least one sidebar section.");
  v.scope.sectionIds = [...new Set(v.scope.sectionIds)];
  for (const key of ["roots","extraProjectIds"]) {
    if (!Array.isArray(v.scope[key]) || v.scope[key].length > 100 || v.scope[key].some(x => typeof x !== "string" || x.length > 2000)) throw new Error("Tracking choices are invalid.");
  }
  if (v.scope.kind === "folders" && (!v.scope.roots.length || v.scope.roots.some(x => !x.startsWith("/")))) throw new Error("Enter at least one absolute folder path.");
  if (!["recent","numbered","newest","pinned","all"].includes(v.threads?.strategy)) throw new Error("Choose a thread selection rule.");
  if (typeof v.threads.nameTemplate !== "string" || v.threads.nameTemplate.length > 120 || v.threads.nameTemplate.split("{n}").length !== 2) throw new Error("The name pattern must contain {n} once.");
  if (!["system","light","dark"].includes(v.appearance?.theme)) throw new Error("Choose Light, Dark or System.");
  if (v.appearance.timeZone !== "auto") {
    try { new Intl.DateTimeFormat("en", {timeZone:v.appearance.timeZone}); } catch { throw new Error("Enter a valid time zone, or auto."); }
  }
  const {reviewPercent:r, urgentPercent:u} = v.context ?? {};
  if (!Number.isFinite(r) || !Number.isFinite(u) || r < 1 || u > 100 || r >= u) throw new Error("Review must be below Urgent, between 1 and 100.");
  return {schemaVersion:1, scope:v.scope, threads:v.threads, appearance:v.appearance, context:{reviewPercent:r,urgentPercent:u}};
}
export function createSettingsStore(path, defaults = DEFAULT_SETTINGS) {
  let pending = Promise.resolve();
  async function read() {
    try {
      const record = JSON.parse(await readFile(path,"utf8"));
      return {revision:record.revision,value:validateSettings(record.value)};
    } catch (e) {
      if (e.code === "ENOENT") return {revision:0,value:structuredClone(defaults)};
      throw e;
    }
  }
  function save({expectedRevision,value}) {
    const work = pending.catch(() => {}).then(async () => {
      const current = await read();
      if (current.revision !== expectedRevision) throw new Error("Settings changed in another window. Reload settings and try again.");
      const record = {revision:current.revision+1,value:validateSettings(value)};
      const temp = path + ".tmp";
      await writeFile(temp, JSON.stringify(record,null,2)+"\n", {mode:0o600});
      await rename(temp,path);
      return record;
    });
    pending = work;
    return work;
  }
  return {read,save};
}
export function resolvedTimeZone(settings) {
  return settings.appearance.timeZone === "auto" ? Intl.DateTimeFormat().resolvedOptions().timeZone : settings.appearance.timeZone;
}
export function resolveSidebarSections(global,projects,codexDir) {
  const accounts = Object.values(global["electron-persisted-atom-state"]?.["sidebar-custom-sections-v3"] ?? {});
  if (accounts.length > 1) throw new Error("Multiple Codex accounts need an explicit account selection.");
  const mapping = global["app-server-project-id-by-legacy-project-id-by-host"]?.["local:"+codexDir] ?? {};
  const custom = accounts[0]?.sections ?? [];
  const sections = custom.filter(s => s.itemKeys?.some(key => key.startsWith("codex:"))).map(s => ({id:s.id,name:s.name,items:s.itemKeys.map(key => key.startsWith("codex:project:") ? "codex:project:"+(mapping[key.slice(14)] ?? key.slice(14)) : key),localId:s.hostSectionIds?.local}));
  const claimed = new Set(sections.flatMap(s => s.items.filter(k => k.startsWith("codex:project:")).map(k => k.slice(14))));
  sections.unshift({id:"threads",name:"Projects",items:projects.filter(p => !claimed.has(p.id)).map(p => "codex:project:"+p.id)});
  return {sections,mapping};
}
export async function readCodexInventory(codexDir) {
  const names = (await readdir(codexDir)).filter(x => /^state_\d+\.sqlite$/.test(x)).sort((a,b) => Number(b.match(/\d+/)[0])-Number(a.match(/\d+/)[0]));
  if (!names.length) throw new Error("Codex data is not available on this computer.");
  const db = join(codexDir,names[0]);
  const query = async sql => {
    const connection = new DatabaseSync(db, {readOnly:true});
    try { return connection.prepare(sql).all(); }
    finally { connection.close(); }
  };
  const [projects,roots,threads,global] = await Promise.all([
    query("SELECT id,name FROM projects ORDER BY name"),
    query("SELECT project_id,path FROM project_roots"),
    query("SELECT id,cwd,rollout_path,coalesce(nullif(name,''),title) AS title,project_id,thread_section_id,is_pinned,archived,updated_at_ms,created_at_ms,updated_at,created_at FROM threads WHERE source NOT LIKE '%subagent%'"),
    readFile(join(codexDir,".codex-global-state.json"),"utf8").then(JSON.parse).catch(e => {if(e.code === "ENOENT") return {};throw e;}),
  ]);
  const {sections,mapping} = resolveSidebarSections(global,projects,codexDir);
  const projectIds = new Set(projects.map(p => p.id));
  const sortedRoots = [...roots].sort((a,b) => b.path.length-a.path.length);
  for (const t of threads) {
    const assignment = global["thread-project-assignments"]?.[t.id]?.projectId;
    const assigned = mapping[assignment] ?? assignment;
    t.projectId = projectIds.has(t.project_id) ? t.project_id : projectIds.has(assigned) ? assigned : sortedRoots.find(r => within(t.cwd,r.path))?.project_id ?? null;
    t.updated = t.updated_at_ms ?? t.updated_at*1000;
    t.created = t.created_at_ms ?? t.created_at*1000;
  }
  return {db,projects,roots,threads,sections};
}
const within = (path,root) => path === root || path.startsWith(root.replace(/\/$/,"")+sep);
export function scopedThreads(inventory, settings) {
  const scope = settings.scope;
  const projectIds = new Set(scope.extraProjectIds), direct = new Set(), localIds = new Set();
  if (scope.kind === "section") {
    for (const id of scope.sectionIds ?? [scope.sectionId]) {
      const section = inventory.sections.find(s => s.id === id);
      if (!section) throw new Error("A selected sidebar section is no longer available. Choose another section in Settings.");
      if (section.localId) localIds.add(section.localId);
      for (const item of section.items) {
        if (item.startsWith("codex:project:")) projectIds.add(item.slice(14));
        if (item.startsWith("codex:thread:local:")) direct.add(item.slice(19));
      }
    }
  }
  return inventory.threads.filter(t => projectIds.has(t.projectId) || direct.has(t.id) || localIds.has(t.thread_section_id) ||
    (scope.kind === "folders" && scope.roots.some(root => within(t.cwd,resolve(root)))));
}

export function threadNumber(title,template) {
  const escape = text => text.replace(/[.*+?^${}()|[\]\\]/g,"\\$&").replace(/\s+/g,"\\s+");
  const [before,after] = template.split("{n}");
  const match = new RegExp("^"+escape(before)+"(\\d+)"+escape(after)+"$","i").exec(title);
  return match ? Number(match[1]) : null;
}
export function selectThreads(rows,inventory,settings) {
  const groups = new Map();
  for (const t of rows.filter(t => !t.archived)) {
    const key = t.projectId ?? t.cwd;
    if (!groups.has(key)) groups.set(key,[]);
    groups.get(key).push({...t,number:threadNumber(t.title,settings.threads.nameTemplate)});
  }
  return [...groups.values()].flatMap(group => {
    group.sort((a,b) => b.updated-a.updated || a.id.localeCompare(b.id));
    switch(settings.threads.strategy) {
      case "all": return group;
      case "pinned": return group.filter(t => t.is_pinned);
      case "newest": return [group.sort((a,b) => b.created-a.created || b.updated-a.updated)[0]];
      case "numbered": {
        const numbered = group.filter(t => t.number !== null).sort((a,b) => b.number-a.number || b.updated-a.updated);
        return [numbered[0] ?? group[0]];
      }
      default: return [group[0]];
    }
  }).map(t => ({...t,project:inventory.projects.find(p => p.id === t.projectId)?.name ?? basename(t.cwd)}));
}
