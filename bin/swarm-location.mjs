import {homedir} from 'node:os';import {join,resolve} from 'node:path';import {existsSync} from 'node:fs';
export function defaultMailboxDirectory(base=process.cwd(),env=process.env){
 if(env.AGENT_MAILBOX_DIR||env.STEWARD_MAILBOX_DIR)return resolve(env.AGENT_MAILBOX_DIR||env.STEWARD_MAILBOX_DIR);
 const shared=join(homedir(),'Documents','Agent Mail'),legacy=join(base,'llm-mailbox');
 return existsSync(shared)?shared:existsSync(legacy)?legacy:shared;
}
