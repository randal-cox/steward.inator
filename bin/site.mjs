import{build,checkSite}from'../site/kit/build.mjs';import{writeFile,mkdir}from'node:fs/promises';import{dirname,resolve}from'node:path';import{fileURLToPath}from'node:url';
const root=resolve(fileURLToPath(new URL('..',import.meta.url)));
if(process.argv.includes('--check')){const errors=await checkSite(root);for(const e of errors)console.error(e);if(errors.length)process.exitCode=1;else console.log('Site pages and links checked.');}
else for(const [file,html]of Object.entries(await build(root))){const out=resolve(root,file);await mkdir(dirname(out),{recursive:true});await writeFile(out,html);}
