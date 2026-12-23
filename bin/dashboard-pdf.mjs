import {execFile} from 'node:child_process';
import {mkdtemp,writeFile,readFile,mkdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {promisify} from 'node:util';
const exec=promisify(execFile);
export async function exportDashboardPdf(html,outputDir) {
  if(typeof html!=='string'||Buffer.byteLength(html)>8*1024*1024)throw new Error('Dashboard snapshot is too large.');
  const work=await mkdtemp(join(tmpdir(),'steward-pdf-'));
  const filename='Steward-dashboard-'+new Date().toISOString().replace(/[:.]/g,'-')+'.pdf';
  await mkdir(outputDir,{recursive:true});const output=join(outputDir,filename);
  try {
    // A static snapshot in an isolated renderer: no scripts, network or local embeds.
    const policy="default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:; object-src 'none'; base-uri 'none'; form-action 'none'";
    await writeFile(join(work,'snapshot.html'),'<!doctype html>'+html.replace('<head>','<head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="'+policy+'">'),{mode:0o600});
    await exec(process.env.STEWARD_PDF_CHROME||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',[
      '--headless=new','--disable-gpu','--disable-background-networking','--disable-extensions','--no-first-run','--no-pdf-header-footer',
      '--user-data-dir='+join(work,'profile'),'--print-to-pdf='+output,pathToFileURL(join(work,'snapshot.html')).href,
    ],{timeout:45000,maxBuffer:256*1024});
    const bytes=await readFile(output);if(bytes.subarray(0,5).toString()!=='%PDF-')throw new Error('No PDF was produced.');
    return {filename,bytes};
  }catch(error){await rm(output,{force:true});throw error;}
  finally{await rm(work,{recursive:true,force:true});}
}
