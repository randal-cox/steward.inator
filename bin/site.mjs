import{build,checkSite}from'../site/kit/build.mjs';import{writeFile,mkdir}from'node:fs/promises';import{dirname,resolve}from'node:path';
const root=resolve(new URL('..',import.meta.url).pathname);
if(process.argv.includes('--check')){const errors=await checkSite(root);for(const e of errors)console.error(e);if(errors.length)process.exitCode=1;else console.log('Site pages and links checked.');}
else for(const [file,html]of Object.entries(await build(root))){const out=resolve(root,file);await mkdir(dirname(out),{recursive:true});await writeFile(out,html);}
