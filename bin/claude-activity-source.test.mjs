import test from 'node:test';import assert from 'node:assert/strict';import {mkdtemp,mkdir,writeFile,rm} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join} from 'node:path';
import {readClaudeActivitySource} from './claude-activity-source.mjs';
test('optional Claude archive contributes human timestamps and preserves unknown early dates',async()=>{
 const base=await mkdtemp(join(tmpdir(),'steward-claude-activity-')),directory=join(base,'state/provider-activity');
 try{
  const args={base,directory,timeZone:'UTC',now:new Date('2030-01-03T12:00:00Z')};assert.equal(await readClaudeActivitySource(args),null);
  await mkdir(join(base,'state/claude'),{recursive:true});await mkdir(join(base,'data/claude'),{recursive:true});
  await writeFile(join(base,'state/claude/history.json'),JSON.stringify({version:1,sessions:{},messages:{a:{role:'user',at:'2030-01-02T10:01:00Z'},b:{role:'assistant',at:'2030-01-02T12:00:00Z'},c:{role:'user',at:'2031-01-01T00:00:00Z'}}}));
  const report=ints=>({provider:'claude',evidence_status:'reported',session_id:'cloud-1',human_intervals:ints});
  await writeFile(join(base,'data/claude/cloud-usage.jsonl'),[report(['2030-01-02T10:00:00Z','2030-01-02T11:00:00Z']),report(['2030-01-02T10:00:00Z'])].map(JSON.stringify).join('\n'));
  const r=await readClaudeActivitySource(args);assert.deepEqual(r.occupiedBins['2030-01-02'],[40,44]);assert.deepEqual(r.occupiedBins['2030-01-03'],[]);assert.equal(r.occupiedBins['2030-01-01'],undefined);assert.equal(r.coverage.incomplete,true);
 }finally{await rm(base,{recursive:true,force:true});}
});
