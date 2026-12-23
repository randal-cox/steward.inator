import {test} from 'node:test';import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,symlink,rm} from 'node:fs/promises';import {join} from 'node:path';import {tmpdir} from 'node:os';
import {iconType,readProjectIcons} from './project-icons.mjs';
test('project SVG must be self-contained and passive',()=>{
 assert.equal(iconType(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><path d="M0 0"/></svg>')),'image/svg+xml');
 for(const content of ['<svg><script/></svg>','<svg onload="alert(1)"/>','<svg><image href="https://example.com/a.png"/></svg>','<svg><style>@import "x";</style></svg>'])assert.equal(iconType(Buffer.from(content)),null);
});
test('declared icon updates at the same path invalidate the content cache; symlink escape fails',async()=>{
 const base=await mkdtemp(join(tmpdir(),'steward-icons-'));const root=join(base,'project');
 try{
  await mkdir(join(root,'public'),{recursive:true});
  await writeFile(join(root,'inator.json'),JSON.stringify({controlRoom:{icon:'/project-icon.svg'}}));
  const file=join(root,'public/project-icon.svg');await writeFile(file,'<svg><path d="M0 0"/></svg>');
  const inventory={projects:[{id:'p',name:'Project'}],roots:[{project_id:'p',path:root}]};
  const first=await readProjectIcons(inventory);assert.ok(first.Project.src.startsWith('data:image/svg+xml;base64,'));
  await writeFile(file,'<svg><path d="M1 1"/></svg>');assert.notEqual((await readProjectIcons(inventory)).Project.hash,first.Project.hash);
  await writeFile(join(base,'outside.svg'),'<svg/>');await symlink(join(base,'outside.svg'),join(root,'public/escape.svg'));
  await writeFile(join(root,'inator.json'),JSON.stringify({controlRoom:{icon:'/escape.svg'}}));assert.deepEqual(await readProjectIcons(inventory),{});
 }finally{await rm(base,{recursive:true,force:true});}
});
