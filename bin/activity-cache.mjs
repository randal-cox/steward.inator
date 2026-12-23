import {readFile,writeFile,rename} from 'node:fs/promises';

// Derived metadata only: source fingerprints, UTC timestamps and message hashes.
// Raw messages never enter this cache. Invalid/older cache formats are rebuilt.
export async function createActivityCache(path) {
  let files={};
  try {
    const saved=JSON.parse(await readFile(path,'utf8'));
    if(saved.version===1 && saved.files && typeof saved.files==='object') files=saved.files;
  } catch(error) {if(error.code!=='ENOENT' && !(error instanceof SyntaxError)) throw error;}
  let dirty=false;
  return {
    get(key,fingerprint,minimumAt) {
      const value=files[key];
      if(value?.size!==fingerprint.size || value.mtimeMs!==fingerprint.mtimeMs || Date.parse(value.from)>minimumAt || !Number.isFinite(Date.parse(value.from))) return null;
      if(!Array.isArray(value.primary)||!Array.isArray(value.legacy))return null;
      if(![...value.primary,...value.legacy].every(x=>typeof x.id==='string'&&Number.isFinite(Date.parse(x.at))))return null;
      return value;
    },
    set(key,fingerprint,value) {files[key]={size:fingerprint.size,mtimeMs:fingerprint.mtimeMs,...value};dirty=true;},
    async flush() {
      if(!dirty)return;
      await writeFile(path+'.tmp',JSON.stringify({version:1,files})+'\n',{mode:0o600});
      await rename(path+'.tmp',path);dirty=false;
    }
  };
}
