import {execFile} from 'node:child_process';
import {realpath,stat} from 'node:fs/promises';
import {sep} from 'node:path';
import {promisify} from 'node:util';
const exec=promisify(execFile);

export async function projectFolderSize(paths,run=exec) {
  const roots=[];let unavailableRoots=0;
  for(const path of new Set(paths)) {
    try {const resolved=await realpath(path);if(!(await stat(resolved)).isDirectory())throw new Error('Not a folder');roots.push(resolved);}
    catch {unavailableRoots++;}
  }
  // A nested/duplicate registered root contributes no additional disk space.
  const unique=[...new Set(roots)].sort((a,b)=>a.length-b.length).filter((root,index,all)=>!all.slice(0,index).some(parent=>root.startsWith(parent.endsWith(sep)?parent:parent+sep)));
  if(!unique.length)return {folderBytes:null,folderStatus:'unavailable',unavailableRoots};
  try {
    let stdout,partial=false;
    try {({stdout}=await run('/usr/bin/du',['-sk',...unique],{timeout:20000,maxBuffer:256*1024,env:{...process.env,LC_ALL:'C'}}));}
    catch(error){if(error.killed||!error.stdout)throw error;stdout=error.stdout;partial=true;}
    const lines=stdout.trim().split('\n');
    if(lines.length!==unique.length||lines.some(line=>!/^\d+\s/.test(line)))throw new Error('Invalid folder size');
    return {folderBytes:lines.reduce((sum,line)=>sum+Number(line.match(/^\d+/)[0])*1024,0),folderStatus:unavailableRoots||partial?'partial':'complete',unavailableRoots};
  }catch{return {folderBytes:null,folderStatus:'unavailable',unavailableRoots:unavailableRoots+unique.length};}
}

export async function addProjectSizes(snapshot,threads,inventory) {
  let next=0;
  async function worker() {
    while(next<snapshot.projects.length) {
      const project=snapshot.projects[next++];
      const registered=inventory.roots.filter(r=>r.project_id===project.id).map(r=>r.path);
      const fallback=threads.filter(t=>(t.projectId??t.cwd)===project.id).map(t=>t.cwd);
      Object.assign(project,await projectFolderSize(registered.length?registered:fallback));
    }
  }
  await Promise.all(Array.from({length:Math.min(3,snapshot.projects.length)},worker));
  return snapshot;
}
