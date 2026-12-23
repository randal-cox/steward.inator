import {execFileSync} from 'node:child_process';import {readFile} from 'node:fs/promises';
const files=execFileSync('git',['ls-files','-z'],{encoding:'utf8'}).split('\0').filter(Boolean);let problems=[];
for(const file of files){
 if(/^(data|state|output|dist)\//.test(file)||/\.(png|jpe?g|pdf|zip|sqlite|jsonl\.zst)$/.test(file))problems.push(file+': private/generated artifact is tracked');
 if(!/\.(mjs|js|css|html|md|json)$/.test(file))continue;
 const text=await readFile(file,'utf8');
 if(/(?:sk-[A-Za-z0-9]{30}|gh[pousr]_[A-Za-z0-9]{20}|Bearer [A-Za-z0-9._-]{25})/.test(text))problems.push(file+': possible credential');
 if(/\/Users\/(?!example\b|test\b)[A-Za-z0-9_-]+\//.test(text))problems.push(file+': workstation-specific path');
 if(/"accountId"\s*:\s*"[a-z0-9-]{20,}"|RateLimitResetCredit_[a-z0-9]{10}/i.test(text))problems.push(file+': account identifier');
}
if(problems.length){console.error(problems.join('\n'));process.exitCode=1;}else console.log(`Checked ${files.length} tracked source files; no selected private-artifact patterns found.`);
