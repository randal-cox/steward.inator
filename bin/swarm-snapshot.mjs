import {lstat} from 'node:fs/promises';
import {createMailbox} from './swarm-mailbox.mjs';

// Observer only: no receipts, wake reservations, claims or directories are written.
export async function readSwarmSnapshot(directory){
 try{
  const exists=await lstat(directory).then(info=>info.isDirectory(),error=>{if(error.code==='ENOENT')return false;throw error;});
  if(!exists)return {status:'not-connected',items:[],claims:[],issues:[],paused:false};
  return {status:'ready',...await createMailbox(directory).status()};
 }catch{return {status:'unavailable',items:[],claims:[],issues:[],paused:false};}
}
