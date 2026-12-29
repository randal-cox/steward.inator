import {spawn} from 'node:child_process';
import {access} from 'node:fs/promises';

export async function readCodexAccount({binary=process.env.STEWARD_CODEX_BIN,timeoutMs=20000,spawnProcess=spawn}={}) {
  if(!binary){
    const bundled='/Applications/ChatGPT.app/Contents/Resources/codex-cli/CodexCLI.app/Contents/MacOS/codex';
    binary=await access(bundled).then(()=>bundled,()=> 'codex');
  }
  return new Promise((resolve,reject)=>{
    const child=spawnProcess(binary,['app-server','--stdio'],{stdio:['pipe','pipe','pipe']});
    let done=false,buffer='',size=0;
    const finish=(error,value)=>{if(done)return;done=true;clearTimeout(timer);child.stdin.end();child.kill('SIGTERM');if(error)reject(error);else resolve(value);};
    const timer=setTimeout(()=>finish(new Error('Balance check timed out. Try Refresh again.')),timeoutMs);
    const send=value=>child.stdin.write(JSON.stringify(value)+'\n');
    child.on('error',()=>finish(new Error('Open Codex, then try Refresh again.')));
    child.on('exit',()=>{if(!done)finish(new Error('Couldn’t check your balance. Try Refresh again.'));});
    child.stdin.on('error',()=>finish(new Error('Couldn’t check your balance. Try Refresh again.')));
    child.stderr.on('data',()=>{}); // Never return account diagnostics or credentials to the page.
    child.stdout.on('data',chunk=>{
      size+=chunk.length;if(size>2_000_000){finish(new Error('Couldn’t check your balance. Try Refresh again.'));return;}
      buffer+=chunk.toString();let split;
      while((split=buffer.indexOf('\n'))>=0){
        const line=buffer.slice(0,split);buffer=buffer.slice(split+1);let message;
        try{message=JSON.parse(line);}catch{continue;}
        if(message.id===1){
          if(message.error){finish(new Error('Couldn’t check your balance. Try Refresh again.'));return;}
          send({method:'initialized'});
          send({id:2,method:'account/rateLimits/read',params:{supportsLunaReserve:false,excludeResetCreditDetails:false}});
        }else if(message.id===2){
          if(message.error)finish(new Error('Couldn’t check your balance. Try Refresh again.'));
          else finish(null,message.result);
        }else if(message.method && message.id!=null){
          finish(new Error('Open Codex to continue, then try Refresh again.'));
        }
      }
    });
    send({id:1,method:'initialize',params:{clientInfo:{name:'steward',title:'Steward',version:'0.2.0'},capabilities:{experimentalApi:false,requestAttestation:false,explicitGatewayOauth:true}}});
  });
}
