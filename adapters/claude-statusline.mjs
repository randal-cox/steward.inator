// Reference boundary only: consumes a supplied documented status-line payload.
import {createHash} from 'node:crypto';import {resolve} from 'node:path';import {fileURLToPath} from 'node:url';
const numeric=x=>typeof x==='number'&&Number.isFinite(x)?x:null;
const percent=x=>numeric(x)!==null&&x>=0&&x<=100?x:null;
const reset=x=>numeric(x)!==null&&x>0&&x<8640000000000?new Date(x*1000).toISOString():null;
export function normalizeClaudeStatusline(input,at=new Date().toISOString()){
 if(!input||typeof input!=='object'||Array.isArray(input)||!Number.isFinite(Date.parse(at)))throw new TypeError('Expected a status-line object and UTC observation time.');
 const context=input.context_window??{},cost=input.cost??{};
 return {schema_version:1,provider:'anthropic',source:'claude-code-statusline',adapter_version:1,observed_at:new Date(at).toISOString(),evidence_status:'supplied-payload',
  session_key:typeof input.session_id==='string'?createHash('sha256').update(input.session_id).digest('hex'):null,
  model:typeof input.model?.id==='string'?input.model.id:null,
  windows:['five_hour','seven_day'].map(id=>({window_id:id,used_percent:percent(input.rate_limits?.[id]?.used_percentage),resets_at:reset(input.rate_limits?.[id]?.resets_at)})),
  context:{used_percent:percent(context.used_percentage),remaining_percent:percent(context.remaining_percentage),window_tokens:numeric(context.context_window_size)},
  reported_session_totals:{input_tokens:numeric(context.total_input_tokens),output_tokens:numeric(context.total_output_tokens)},
  reported_cost_estimate_usd:numeric(cost.total_cost_usd),
  purchased_credit_balance:null,banked_resets:null,
  coverage:'This supplied Claude Code session only. No web, other-device or account completeness claim.'};
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 let text='';for await(const chunk of process.stdin){text+=chunk;if(Buffer.byteLength(text)>1024*1024)throw Error('Payload exceeds 1 MiB.');}
 console.log(JSON.stringify(normalizeClaudeStatusline(JSON.parse(text)),null,2));
}
