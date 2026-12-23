import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,symlink,rm,realpath} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {projectFolderSize} from './project-size.mjs';
test('deduplicates nested and aliased roots and totals allocated KiB',async()=>{
 const root=await mkdtemp(join(tmpdir(),'steward-size-'));
 try {
  await mkdir(join(root,'child'));await symlink(root,root+'-alias');
  const r=await projectFolderSize([root,join(root,'child'),root+'-alias'],async(cmd,args)=>{assert.equal(cmd,'/usr/bin/du');assert.deepEqual(args,['-sk',await realpath(root)]);return {stdout:'12\t'+root+'\n'};});
  assert.deepEqual(r,{folderBytes:12288,folderStatus:'complete',unavailableRoots:0});
 }finally{await rm(root,{recursive:true,force:true});await rm(root+'-alias',{force:true});}
});
test('missing roots give partial totals and failed scans never masquerade as zero',async()=>{
 const root=await mkdtemp(join(tmpdir(),'steward-size-'));
 try {
  const r=await projectFolderSize([root,join(root,'missing')],async()=>({stdout:'3\t'+root+'\n'}));assert.equal(r.folderStatus,'partial');assert.equal(r.folderBytes,3072);
  const failed=await projectFolderSize([root],async()=>{throw new Error('timeout');});assert.equal(failed.folderBytes,null);assert.equal(failed.folderStatus,'unavailable');
  assert.equal((await projectFolderSize([])).folderBytes,null);
 }finally{await rm(root,{recursive:true,force:true});}
});
