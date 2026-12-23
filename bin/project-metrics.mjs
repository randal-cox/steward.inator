import {execFile} from 'node:child_process';
import {readFile,writeFile,rename,stat,realpath} from 'node:fs/promises';
import {join,extname,basename,sep} from 'node:path';
import {promisify} from 'node:util';
import {projectFolderSize} from './project-size.mjs';
const exec=promisify(execFile);
export const sizeCacheMs=15*60*1000;
const extensions=new Set('.js .jsx .mjs .cjs .ts .tsx .py .rb .rs .go .c .h .cpp .hpp .cs .java .swift .kt .sh .zsh .fish .html .htm .css .scss .sass .less .md .mdx .rst .txt .json .jsonc .yaml .yml .toml .xml .sql .vue .svelte .r .jl .tex .bib .graphql .proto'.split(' '));
export function authoredFile(path) {
  return !/(^|\/)(?:node_modules|vendor|vendors|dist|build|coverage|\.git|\.next|\.cache|generated|__pycache__|\.venv|venv|output|outputs)(\/|$)/i.test(path)&&!/\b(?:package-lock|pnpm-lock|yarn\.lock|bun\.lock|cargo\.lock|poetry\.lock|uv\.lock)\b/i.test(basename(path))&&!/\.min\.(?:js|css)$|\.generated\./i.test(path)&&(extensions.has(extname(path).toLowerCase())||/^(?:Dockerfile|Makefile|\.gitignore|\.editorconfig)$/.test(basename(path)));
}
export async function sourceSize(paths) {
  let sourceBytes=0,unavailable=0,availableRoots=0;const signal=AbortSignal.timeout(20000);const seen=new Set();
  for(const path of new Set(paths)) {
    try {
      const root=await realpath(path);
      const {stdout}=await exec('/usr/bin/git',['-C',root,'ls-files','--cached','--others','--exclude-standard','-z','--','.'],{timeout:15000,maxBuffer:16*1024*1024});
      availableRoots++;
      // ls-files emits paths relative to this working folder; no file contents read.
      for(const relative of new Set(stdout.split('\0').filter(authoredFile))) {
        signal.throwIfAborted();
        if(!relative||relative.startsWith('/')||relative.split('/').includes('..'))continue;
        const file=join(root,relative);
        try {
          const resolved=await realpath(file);
          if(!resolved.startsWith(root+sep)||seen.has(resolved))continue;
          seen.add(resolved);const info=await stat(file);if(info.isFile())sourceBytes+=info.size;
        }catch(e){if(e.code!=='ENOENT')unavailable++;}
      }
    }catch{unavailable++;}
  }
  return {sourceBytes:availableRoots?sourceBytes:null,sourceStatus:unavailable?'partial':'complete'};
}

export async function createProjectMetricsReader(cachePath,{now=()=>Date.now(),scan=async paths=>({...await projectFolderSize(paths),...await sourceSize(paths)})}={}) {
  let entries={};
  try{const saved=JSON.parse(await readFile(cachePath,'utf8'));if(saved.version===1)entries=saved.entries??{};}catch(e){if(e.code!=='ENOENT'&&!(e instanceof SyntaxError))throw e;}
  const pending=new Map(),queue=[];let active=0,persist=Promise.resolve();
  function pump() {
    while(active<3&&queue.length) {
      const {key,paths,finish}=queue.shift();active++;
      Promise.resolve().then(()=>scan(paths)).then(result=>{
        const at=new Date(now()).toISOString();
        const previous=entries[key];const entry={...previous,...result,checkedAt:at,measuredAt:at};
        for(const prefix of ['folder','source']) {
          if(result[prefix+'Bytes']===null&&Number.isFinite(previous?.[prefix+'Bytes'])) {
            entry[prefix+'Bytes']=previous[prefix+'Bytes'];entry[prefix+'Status']='stale';entry[prefix+'MeasuredAt']=previous[prefix+'MeasuredAt']??previous.measuredAt;
          }else entry[prefix+'MeasuredAt']=at;
        }
        entries[key]=entry;
      }).catch(error=>{console.error('Project size scan failed:',error.message);}).finally(()=>{
        active--;pending.delete(key);finish();pump();
        if(!active&&!queue.length)persist=persist.then(async()=>{await writeFile(cachePath+'.tmp',JSON.stringify({version:1,entries})+'\n',{mode:0o600});await rename(cachePath+'.tmp',cachePath);}).catch(error=>console.error('Project size cache could not be saved:',error.message));
      });
    }
  }
  const reader=async(snapshot,threads,inventory)=>{
    for(const project of snapshot.projects) {
      const registered=inventory.roots.filter(r=>r.project_id===project.id).map(r=>r.path);
      const paths=[...new Set(registered.length?registered:threads.filter(t=>(t.projectId??t.cwd)===project.id).map(t=>t.cwd))].sort();
      const key=JSON.stringify(paths),entry=entries[key];
      if((!entry||now()-Date.parse(entry.checkedAt)>=sizeCacheMs)&&!pending.has(key)) {
        let finish;pending.set(key,new Promise(resolve=>{finish=resolve;}));queue.push({key,paths,finish});
      }
      Object.assign(project,entry??{folderBytes:null,sourceBytes:null,folderStatus:'pending',sourceStatus:'pending'}, {sizeUpdating:pending.has(key)});
    }
    snapshot.sizesPending=snapshot.projects.some(p=>p.sizeUpdating);pump();return snapshot;
  };
  reader.settle=async()=>{while(pending.size)await Promise.all([...pending.values()]);await persist;};
  return reader;
}
