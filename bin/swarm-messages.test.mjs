import test from 'node:test';import assert from 'node:assert/strict';import {correlateMessages} from './swarm-messages.mjs';
const m=(id,from,to,extra={})=>({id,from,to,fromEndpoint:{id:from},toEndpoint:{id:to},replyToIds:[],...extra});
test('a missing receipt is unknown, while a matching recipient reply is response evidence, not completion',()=>{
 const [parent]=correlateMessages([m('one','editor','tester'),m('two','tester','editor',{replyToIds:['one']})]);assert.equal(parent.state,'replied');assert.equal(parent.responded,true);assert.equal(parent.receiptState,null);assert.equal(correlateMessages([m('one','editor','tester')])[0].state,'unknown');
});
test('replies from another thread do not clear the intended recipient request',()=>{
 const parent=m('one','editor','shared-alias',{toEndpoint:{id:'shared-alias',project:'Atlas',thread:'review-one'}}),wrong=m('two','shared-alias','editor',{fromEndpoint:{id:'shared-alias',project:'Atlas',thread:'review-two'},replyToIds:['one']});assert.equal(correlateMessages([parent,wrong])[0].responded,false);
});
test('one broadcast recipient replying does not clear other recipients',()=>{
 const items=[m('one','editor','tester',{broadcast:true}),m('one','editor','reviewer',{broadcast:true}),m('two','tester','editor',{replyToIds:['one']})];const r=correlateMessages(items);assert.equal(r[0].responded,true);assert.equal(r[1].responded,false);
});
test('explicit waiting for the owner overrides reply evidence',()=>{
 const [parent]=correlateMessages([m('one','editor','tester',{state:'waiting-on-human'}),m('two','tester','editor',{replyToIds:['one']})]);assert.equal(parent.state,'waiting-on-human');assert.equal(parent.responded,true);
});

test('issue discussion is activity, not a fabricated recipient reply',()=>{
 const [m]=correlateMessages([{id:'issue',from:'unknown',to:'issue-2',state:'unknown',discussionCount:3,replyToIds:[]}]);assert.equal(m.state,'discussion');assert.equal(m.responded,false);
});
