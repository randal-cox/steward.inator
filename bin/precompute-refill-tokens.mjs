import {precomputeRefillReports} from './refill-token-report.mjs';
import {fileURLToPath} from 'node:url';
const result=await precomputeRefillReports(fileURLToPath(new URL('../',import.meta.url)));
console.log(JSON.stringify(result));
