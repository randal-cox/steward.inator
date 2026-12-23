// Standard-speed comparison rates, verified 2026-12-22. Not historical invoices.
export const rateSource='https://help.openai.com/en/articles/12642688-chatgpt-rate-card-for-plus-pro-and-business';
export const rateVersion='2026-12-22';
const rates={
 'gpt-6.3-astra':[200,10,1000],'gpt-6.2-astra':[200,10,1000],
 'gpt-6.2-sol':[50,2.5,250],'gpt-6.1-sol':[50,2.5,250],
 'gpt-6.1-terra':[25,1.25,125],'gpt-6-astra':[250,25,1250],
 'gpt-6-sol':[50,5,250],'gpt-6-luna':[2.5,.25,12.5],
 'gpt-5.6-sol':[125,12.5,750],'gpt-5.6-terra':[50,5,300],
 'gpt-5.6-luna':[5,.5,30],'gpt-5.3-codex':[43.75,4.375,350],
 'gpt-5.2':[43.75,4.375,350]
};
export function estimateTokens(byModel={}){
 let credits=0,unpricedTokens=0;
 for(const [model,t] of Object.entries(byModel)){
  const r=rates[model];
  if(!r){unpricedTokens+=t.input_tokens+t.output_tokens;continue;}
  credits+=(Math.max(0,t.input_tokens-t.cached_input_tokens)*r[0]+t.cached_input_tokens*r[1]+t.output_tokens*r[2])/1e6;
 }
 return {credits,unpricedTokens};
}
export function priceReport(report){
 const rows=report.rows.map(r=>({...r,estimate:estimateTokens(r.byModel)}));
 const total=rows.reduce((n,r)=>n+r.estimate.credits,0);
 rows.sort((a,b)=>b.estimate.credits-a.estimate.credits||b.nonAutomaticReviewTotal-a.nonAutomaticReviewTotal);
 return {...report,rateSource,rateVersion,estimatedCredits:total,rows:rows.map(r=>({...r,estimatedShare:total?r.estimate.credits/total:null}))};
}
