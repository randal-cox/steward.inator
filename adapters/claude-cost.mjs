// Published Claude API list prices, in US dollars per million tokens. A comparison
// of project placement, not a bill: a subscription does not charge these amounts.
export const rateSource='https://platform.claude.com/docs/en/about-claude/pricing';
export const rateVersion='claude-2026-12-23';
// [input, 5-minute cache write, 1-hour cache write, cache read, output]
const fable=[8,10,16,.2,40],fable51=[10,12.5,20,.25,50],fable5=[10,12.5,20,1,50],opus55=[4,5,8,.2,20],opus45=[5,6.25,10,.5,25],opus4=[15,18.75,30,1.5,75],sonnet5=[2,2.5,4,.2,10],sonnet55=[2,2.5,4,.1,10],sonnet4=[3,3.75,6,.3,15];
const rates={
 'claude-fable-5-2':fable,'claude-mythos-5-2':fable,'claude-fable-5-1':fable51,'claude-mythos-5-1':fable51,'claude-fable-5':fable5,'claude-mythos-5':fable5,
 'claude-opus-5-6':opus55,'claude-opus-5-5':opus55,'claude-opus-5':opus45,'claude-opus-4-8':opus45,'claude-opus-4-7':opus45,'claude-opus-4-6':opus45,'claude-opus-4-5':opus45,'claude-opus-4-1':opus4,'claude-opus-4':opus4,
 'claude-sonnet-5-6':sonnet55,'claude-sonnet-5-5':sonnet55,'claude-sonnet-5':sonnet5,'claude-sonnet-4-6':sonnet4,'claude-sonnet-4-5':sonnet4,'claude-sonnet-4':sonnet4,
 'claude-haiku-4-5':[1,1.25,2,.1,5],
};
// Haiku 5.5 charges a higher rate when one request's whole input exceeds 100,000 tokens.
const haiku55={small:[.1,.125,.2,.01,.5],large:[.5,.625,1,.05,2.5]};
const fastModels=new Set(['claude-fable-5-2','claude-mythos-5-2','claude-opus-5-6','claude-opus-5-5','claude-opus-5']);
export const modelKey=model=>String(model??'').replace(/\[[^\]]*\]$/,'').replace(/-\d{8}$/,'');

// Prices one response. `usage` is the adapter's normalized reading; `raw` is the
// provider record, which carries speed, region and search counts.
export function responseCost(model,usage,raw={}){
 const key=modelKey(model),all=usage.input_tokens+usage.output_tokens;
 let r=key==='claude-haiku-5-5'?(usage.input_tokens>100000?haiku55.large:haiku55.small):rates[key];
 if(!r)return {usd:0,unpricedTokens:all};
 let unpricedTokens=0,multiplier=1;
 if(raw.speed==='fast'){
  if(!fastModels.has(key))return {usd:0,unpricedTokens:all};
  multiplier*=2;
 }
 if(raw.inference_geo==='us')multiplier*=1.1;
 let writes=0;
 if(usage.cacheWriteInput){
  // Without the duration split, the write price is not known.
  if(usage.cacheWrite1hInput===null)unpricedTokens+=usage.cacheWriteInput;
  else writes=(usage.cacheWriteInput-usage.cacheWrite1hInput)*r[1]+usage.cacheWrite1hInput*r[2];
 }
 const tokens=(usage.freshInput*r[0]+writes+usage.cached_input_tokens*r[3]+usage.output_tokens*r[4])/1e6*multiplier;
 const searches=raw.server_tool_use?.web_search_requests;
 return {usd:tokens+(Number.isFinite(searches)?searches*.01:0),unpricedTokens};
}
