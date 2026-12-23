import {readFile,stat} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {resolve,join} from 'node:path';
import {pathToFileURL,fileURLToPath} from 'node:url';
const encoded=new Map();
export function iconType(bytes){
 if(bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))return 'image/png';
 const s=bytes.toString('utf8');
 if(/^\s*<svg[\s>]/i.test(s)&&!/<(?:script|foreignObject|iframe|object|embed)|\son\w+\s*=|(?:href|src)\s*=\s*["']\s*[^#]|url\s*\(\s*[^#]|@import|<!DOCTYPE|<!ENTITY/i.test(s))return 'image/svg+xml';
 return null;
}
export async function readProjectIcons(inventory){
 let discovery;try{discovery=await import(pathToFileURL(resolve(process.env.STEWARD_COMMONS_ROOT||fileURLToPath(new URL('../vendor/commons-discovery/',import.meta.url)),'discovery.js')).href);}catch{return {};}
 const icons={};
 for(const project of inventory.projects){
  for(const {path:root} of inventory.roots.filter(r=>r.project_id===project.id).slice(0,1)){
   let manifest=null;
   try{const file=join(root,'inator.json');if((await stat(file)).size<262144)manifest=JSON.parse(await readFile(file,'utf8'));}catch{}
   const icon=await discovery.discoverProjectIcon(root,manifest);
   const bytes=icon&&await discovery.readDiscoveryIcon({root,icon});
   if(!bytes||bytes.length>262144)continue;
   const type=iconType(bytes);if(!type)continue;
   const hash=createHash('sha256').update(bytes).digest('hex');
   if(!encoded.has(hash))encoded.set(hash,`data:${type};base64,${bytes.toString('base64')}`);
   icons[project.name]={src:encoded.get(hash),hash};break;
  }
 }
 return icons;
}
