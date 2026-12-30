import {createServer} from 'node:http';import {readFile} from 'node:fs/promises';import {demoData} from './demo-data.mjs';
const host='127.0.0.1',port=Number(process.env.STEWARD_DEMO_PORT||8767);
if(!Number.isInteger(port)||port<1024||port>65535)throw Error('Choose a demo port from 1024 to 65535.');let demo=demoData();
createServer(async(req,res)=>{
 res.setHeader('Cache-Control','no-store');
 if(req.headers.host!==`${host}:${port}`){res.writeHead(403).end();return;}
 if(req.method!=='GET'){res.writeHead(409,{'Content-Type':'application/json'}).end(JSON.stringify({error:'Synthetic demo: changes and chat actions are disabled.'}));return;}
 const url=new URL(req.url,`http://${host}:${port}`);
 if(url.pathname==='/'||url.pathname==='/refill-pattern.html'){
  const html=await readFile(new URL('../reports/refill-pattern.html',import.meta.url),'utf8');
  res.setHeader('Content-Type','text/html; charset=utf-8');res.end(html.replaceAll('127.0.0.1:8767',`127.0.0.1:${port}`).replace('<body>','<body><p style="margin:0 0 8px;font:13px system-ui;color:#b07d28">Synthetic demo · No account or local chat access</p>'));return;
 }
 res.setHeader('Content-Type','application/json');
 if(url.pathname==='/messages')res.end(JSON.stringify(demo.snapshot.swarm));
 else if(url.pathname==='/settings')res.end(JSON.stringify(demo.configuration));
 else if(url.pathname==='/dashboard'||url.pathname==='/thread-health')res.end(JSON.stringify(demo.snapshot));
 else if(url.pathname==='/refill-tokens')res.end(JSON.stringify(demo.tokens(url.searchParams.get('since'))));
 else res.writeHead(404).end(JSON.stringify({error:'Not available in the demo.'}));
}).listen(port,host,()=>console.log(`Synthetic demo: http://${host}:${port}/ (no account access)`));
