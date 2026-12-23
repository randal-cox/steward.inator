import{test}from'node:test';import assert from'node:assert/strict';import{normalizeClaudeStatusline}from'./claude-statusline.mjs';
test('absent windows, balances and context remain unknown',()=>{
 const r=normalizeClaudeStatusline({},'2030-01-01T00:00:00Z');assert.equal(r.windows[0].used_percent,null);assert.equal(r.windows[1].resets_at,null);assert.equal(r.context.used_percent,null);assert.equal(r.purchased_credit_balance,null);
});
test('zero is preserved, distinct windows stay distinct, unrelated input is not emitted',()=>{
 const r=normalizeClaudeStatusline({session_id:'synthetic',cwd:'/private/example',prompt:'not retained',rate_limits:{five_hour:{used_percentage:0,resets_at:1893456000},seven_day:{used_percentage:84,resets_at:1894060800}},context_window:{used_percentage:12,total_input_tokens:500,total_output_tokens:20},cost:{total_cost_usd:1.25}},'2030-01-01T00:00:00Z');
 assert.equal(r.windows[0].used_percent,0);assert.equal(r.windows[1].used_percent,84);assert.equal(r.context.used_percent,12);assert.equal(r.reported_cost_estimate_usd,1.25);assert.equal(r.reported_session_totals.input_tokens,500);assert.ok(!JSON.stringify(r).includes('not retained'));assert.ok(!JSON.stringify(r).includes('/private/example'));assert.notEqual(r.session_key,'synthetic');
});
test('invalid numeric fields do not become zero or a valid allowance',()=>{
 const r=normalizeClaudeStatusline({rate_limits:{five_hour:{used_percentage:120,resets_at:-1}}});assert.equal(r.windows[0].used_percent,null);assert.equal(r.windows[0].resets_at,null);
});
