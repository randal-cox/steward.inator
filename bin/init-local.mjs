import{mkdir,writeFile,readFile}from'node:fs/promises';
const base=new URL('../',import.meta.url);for(const dir of ['data/','state/','output/'])await mkdir(new URL(dir,base),{recursive:true});
const put=async(p,s)=>{try{await writeFile(new URL(p,base),s,{flag:'wx'});}catch(e){if(e.code!=='EEXIST')throw e;}};
for(const file of ['usage-observations','allowance-events','policy-events'])await put('data/'+file+'.jsonl','');
await put('state/current.json',JSON.stringify({schema_version:1,updated_at:null,display_timezone:'UTC',plan:{type:'unknown',label:'Not yet observed'},included_usage:{used_percent:null,remaining_percent:null,window_duration_minutes:null,resets_at:null,cycle_status:'unobserved',cycle_began_at:null},purchased_credits:{balance:null,usd:null},banked_resets:{available_count:null},derived_from:[]},null,2)+'\n');
console.log('Local data directories ready. Existing files were preserved. No account was read.');
