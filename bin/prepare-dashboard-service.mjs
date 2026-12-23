import {writeFile} from 'node:fs/promises';
import {dirname,resolve,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {homedir} from 'node:os';
if(process.platform!== 'darwin') throw new Error('This background-service configuration requires macOS.');
const base=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const xml=value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const node=process.execPath;
const plist=`<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>Label</key><string>com.steward.dashboard</string>
<key>ProgramArguments</key><array><string>${xml(node)}</string><string>${xml(join(base,'bin/thread-health-server.mjs'))}</string></array>
<key>WorkingDirectory</key><string>${xml(base)}</string>
<key>EnvironmentVariables</key><dict><key>PATH</key><string>/opt/homebrew/bin:/usr/bin:/bin:/usr/sbin:/sbin</string><key>CODEX_HOME</key><string>${xml(process.env.CODEX_HOME||join(homedir(),'.codex'))}</string></dict>
<key>RunAtLoad</key><true/><key>KeepAlive</key><true/><key>ThrottleInterval</key><integer>10</integer>
<key>ProcessType</key><string>Interactive</string>
<key>StandardOutPath</key><string>${xml(join(base,'state/dashboard-server.log'))}</string>
<key>StandardErrorPath</key><string>${xml(join(base,'state/dashboard-server.log'))}</string>
</dict></plist>
`;
const output=join(base,'state/dashboard-service.plist');
await writeFile(output,plist,{mode:0o600});
console.log(output);
