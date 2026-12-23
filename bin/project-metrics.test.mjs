import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,mkdir,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createProjectMetricsReader,sizeCacheMs,authoredFile,sourceSize} from './project-metrics.mjs';
test('authored source excludes dependencies, build output, locks and binaries',()=>{
 for(const p of ['src/main.ts','docs/guide.md','package.json','.gitignore'])assert.ok(authoredFile(p),p);
 for(const p of ['node_modules/x.js','dist/main.js','package-lock.json','photo.png','src/x.generated.ts','vendor/api.py'])assert.ok(!authoredFile(p),p);
});
test('size cache survives restart, expires at 15 minutes, invalidates roots and retains stale measurements',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'steward-metrics-'));
 try{
  let time=Date.parse('2026-12-01T12:00:00Z'),calls=0,fail=false;
  const scan=async()=>{calls++;return {folderBytes:fail?null:1024,folderStatus:fail?'unavailable':'complete',sourceBytes:fail?null:100,sourceStatus:fail?'unavailable':'complete'};};
  const options={now:()=>time,scan},path=join(dir,'cache.json');
  let reader=await createProjectMetricsReader(path,options);
  const inventory={roots:[{project_id:'p',path:'/p'}]},snapshot=()=>({projects:[{id:'p'}]});
  assert.equal((await reader(snapshot(),[],inventory)).sizesPending,true);await reader.settle();
  const first=(await reader(snapshot(),[],inventory)).projects[0];assert.equal(calls,1);
  reader=await createProjectMetricsReader(path,options);await reader(snapshot(),[],inventory);assert.equal(calls,1);
  time+=sizeCacheMs;fail=true;await reader(snapshot(),[],inventory);await reader.settle();const stale=(await reader(snapshot(),[],inventory)).projects[0];assert.equal(calls,2);assert.equal(stale.folderBytes,1024);assert.equal(stale.folderStatus,'stale');assert.equal(stale.folderMeasuredAt,first.folderMeasuredAt);
  inventory.roots[0].path='/different';fail=false;await reader(snapshot(),[],inventory);await reader.settle();assert.equal(calls,3);
 }finally{await rm(dir,{recursive:true,force:true});}
});

test('source size counts nonignored text without duplicated nested roots or generated files',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'steward-source-'));
 try {
  const {execFile}=await import('node:child_process');const {promisify}=await import('node:util');await promisify(execFile)('/usr/bin/git',['init','-q',dir]);
  await mkdir(join(dir,'src'));await mkdir(join(dir,'dist'));
  await writeFile(join(dir,'src/main.js'),'abc\n');await writeFile(join(dir,'guide.md'),'hello\n');await writeFile(join(dir,'.gitignore'),'ignored.txt\n');
  await writeFile(join(dir,'ignored.txt'),'ignored words');await writeFile(join(dir,'dist/bundle.js'),'generated code');await writeFile(join(dir,'package-lock.json'),'lock content');await writeFile(join(dir,'photo.png'),'binary bytes');
  const measured=await sourceSize([dir,join(dir,'src')]);assert.equal(measured.sourceStatus,'complete');assert.equal(measured.sourceBytes,22);
 }finally{await rm(dir,{recursive:true,force:true});}
});
