import test from 'node:test';import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';import {join} from 'node:path';import {tmpdir} from 'node:os';
import {normalizeCloudReport,recordCloudReport,readCloudReports,withCloudReports,cloudCoverage} from './claude-cloud.mjs';
import {summarizeClaude,claudeTokenRows} from './claude-code.mjs';import {claudeInventory,claudeDashboard} from './claude-dashboard.mjs';import {DEFAULT_SETTINGS} from '../bin/steward-settings.mjs';

const now=new Date('2026-03-03T00:00:00Z'),empty=()=>({version:1,files:{},sessions:{},responses:{},messages:{}});
const day=(date,extra={})=>({date,model:'claude-opus-5-5',responses:3,output_tokens:1000000,input_tokens:1000000,cache_read_input_tokens:1000000,cache_write_5m_tokens:1000000,cache_write_1h_tokens:1000000,...extra});
const input=(extra={})=>({session_id:'s1',project:'my.atlas',first_timestamp:'2026-03-01T10:05:00Z',last_timestamp:'2026-03-02T09:00:00Z',files:{main:1,subagent:2},usage:[day('2026-03-01'),day('2026-03-02')],human_intervals:['2026-03-01T10:00:00Z','2026-03-02T08:45:00Z'],human_messages:5,...extra});
const report=(extra,options)=>normalizeCloudReport(input(extra),{now,...options});

test('adds a cloud chat as its own project with unknown words',()=>{
 const local=empty(),records=withCloudReports(local,[report()]);assert.deepEqual(local,empty());
 const [row]=claudeTokenRows(records);assert.equal(row.name,'my.atlas (cloud)');assert.equal(row.responses,6);assert.equal(row.output_tokens,2000000);assert.equal(row.freshInput,2000000);assert.equal(row.cacheWriteInput,4000000);
 assert.ok(Math.abs(row.estimate.usd-2*(4+5+8+.2+20))<1e-9);assert.equal(row.estimate.unpricedTokens,0);
 assert.equal(claudeTokenRows(records,{since:'2026-03-02T00:00:00Z'})[0].responses,3);
 const [project]=summarizeClaude(records,{now}).conversation.projects;assert.deepEqual([project.myWords,project.yourWords,project.chatCount,project.activeDays],[null,null,1,2]);
 const view=claudeDashboard(records,{},{revision:0,value:structuredClone(DEFAULT_SETTINGS)},now);assert.equal(view.conversation.projects[0].myWords,'—');assert.equal(Object.values(view.engagement.data).flat().length,2);
 assert.deepEqual(claudeInventory(records).roots,[]);
});
test('leaves request-size pricing unknown for daily totals',()=>{
 const [row]=claudeTokenRows(withCloudReports(empty(),[report({usage:[day('2026-03-01',{model:'claude-haiku-5-5'})]})]));assert.equal(row.estimate.usd,0);assert.equal(row.estimate.unpricedTokens,5000000);
});
test('a chat copied to this computer is not counted twice',()=>{
 const local=empty();local.sessions.s1={cwd:'/work/my.atlas',title:null,updatedAt:null,createdAt:null,context:null};
 assert.deepEqual(withCloudReports(local,[report()]).sessions,local.sessions);
});
test('keeps every report and uses the newest for each chat',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'steward-cloud-'));t.after(()=>rm(dir,{recursive:true,force:true}));
 const old=report({usage:[day('2026-03-01')]},{observedAt:'2026-03-02T09:00:00Z'}),latest=report({},{observedAt:'2026-03-02T10:00:00Z',beganAt:'2026-02-20T00:00:00Z'});
 assert.equal(await recordCloudReport(dir,latest),true);assert.equal(await recordCloudReport(dir,old),true);assert.equal(await recordCloudReport(dir,old),false);
 assert.deepEqual(await readCloudReports(dir),[latest]);assert.equal(cloudCoverage([latest])[0].incomplete,true);
 assert.equal(cloudCoverage([report({},{beganAt:'2026-03-01T10:00:00Z'})])[0].incomplete,false);
});
test('rejects reports that cannot be trusted whole',()=>{
 for(const bad of [{usage:[day('2026-03-01'),day('2026-03-01')]},{usage:[day('2026-02-01')]},{usage:[day('2026-03-01',{output_tokens:-1})]},{usage:[day('2026-03-01',{responses:null})]},{human_intervals:['2026-03-01T10:07:00Z']},{human_messages:1},{project:'<b>x</b>'},{last_timestamp:'2027-01-01T00:00:00Z'},{first_timestamp:'soon'}])assert.throws(()=>report(bad),undefined,JSON.stringify(bad));
});
