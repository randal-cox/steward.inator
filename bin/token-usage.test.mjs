import {test} from 'node:test';
import assert from 'node:assert/strict';
import {usageDelta} from './token-usage.mjs';
test('cumulative deltas separate cached input and output without adding reasoning twice',()=>{
 const d=usageDelta({input_tokens:100,cached_input_tokens:60,output_tokens:20,reasoning_output_tokens:10},{input_tokens:170,cached_input_tokens:110,output_tokens:35,reasoning_output_tokens:18});
 assert.equal(d.input_tokens,70);assert.equal(d.cached_input_tokens,50);assert.equal(d.output_tokens,15);assert.equal(d.reasoning_output_tokens,8);
 assert.equal(d.input_tokens+d.output_tokens,85);
});
test('unchanged snapshots add zero',()=>{const v={input_tokens:100,output_tokens:20};assert.equal(usageDelta(v,v).input_tokens,0);});
test('counter restart uses supplied last usage rather than negative deltas',()=>{
 const d=usageDelta({input_tokens:1000,output_tokens:100},{input_tokens:90,output_tokens:10},{input_tokens:30,output_tokens:4});
 assert.equal(d.reset,true);assert.equal(d.input_tokens,30);assert.equal(d.output_tokens,4);
 assert.equal(usageDelta({input_tokens:1000},{input_tokens:1},null),null);
});
