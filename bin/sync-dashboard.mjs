import {dashboardMasthead,dashboardMastheadStyles,dashboardFooter} from './masthead.mjs';
import {dashboardAlerts} from './dashboard-alerts.mjs';
import {refillAvailability} from './refill-availability.mjs';
import { readFile, writeFile } from "node:fs/promises";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { readRefills } from "./dashboard-data.mjs";
import { createHash } from "node:crypto";

const base = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const commons = resolve(process.env.STEWARD_COMMONS_UI || resolve(base, "vendor/commons-ui"));
const sources = {};
async function source(name) {
  const text = await readFile(resolve(commons, name), "utf8");
  sources[name] = createHash("sha256").update(text).digest("hex");
  return text;
}
async function styles(name) {
  let css = await source(name);
  const imports = [...css.matchAll(/@import "([^"]+)";/g)];
  for (const match of imports) css = css.replace(match[0], await styles(match[1].replace(/^\.\//, "")));
  return css;
}
const icons = await source("icons.js");
const actions = (await source("action-bar.js")).replace(/^import .*?;\s*$/gm, "");
const merge = await source("settings-merge.js");
const transactions = (await source("settings-transaction.js")).replace(/^import .*?;\s*$/gm, "");
const dialogs = await source("dialog.js");
const runtime = `(() => {\n${icons}\n${actions}\n${merge}\n${transactions}\n${dialogs}\n` .replace(/\bexport (?=(?:const|function)\b)/g, "")
  + 'document.getElementById("steward-refill-pattern").commons = Object.freeze({ createSemanticAction, createToolButton, createInatorIcon, setToolButtonState, createSettingsTransaction, createDialogSurface });\n})();';
let fragment = await readFile(resolve(base, "reports/refill-pattern.fragment.html"), "utf8");
const headerStart=fragment.indexOf('<header class="'),headerEnd=fragment.indexOf('</header>',headerStart)+9;
fragment=fragment.slice(0,headerStart)+dashboardMasthead(await readFile(resolve(base,'reports/assets/steward.svg'),'utf8'))+fragment.slice(headerEnd);
const appFooter=dashboardFooter();
if(fragment.includes('id="steward-footer"'))fragment=fragment.replace(/<footer\b[^>]*id="steward-footer"[\s\S]*?<\/footer>/,()=>appFooter);
else fragment=fragment.replace('</main>',()=>'</main>\n'+appFooter);
if(!fragment.includes('id="steward-family-style"'))fragment+='\n<style id="steward-family-style"></style>\n';
const awaitFamilyStyle=await readFile(resolve(base,'site/kit/masthead.css'),'utf8');
fragment=fragment.replace(/<style id="steward-family-style">[\s\S]*?<\/style>/,()=>'<style id="steward-family-style">\n'+dashboardMastheadStyles(awaitFamilyStyle)+'\n</style>');
if(!fragment.includes('id="steward-family-runtime"'))fragment+='\n<script id="steward-family-runtime"></script>\n';
const familyRuntime=await readFile(resolve(base,'site/kit/kit.js'),'utf8');
fragment=fragment.replace(/<script id="steward-family-runtime">[\s\S]*?<\/script>/,()=>'<script id="steward-family-runtime">\n(()=>{\n'+familyRuntime+'\n})();\n</script>');

fragment = fragment.replace(/<style id="steward-commons-style">[\s\S]*?<\/style>/, `<style id="steward-commons-style">\n${await styles("action-bar.css")}\n${await styles("dialog.css")}\n</style>`)
  .replace(/<script id="steward-commons-runtime">[\s\S]*?<\/script>/, `<script id="steward-commons-runtime">\n${runtime}\n</script>`);
const mastheadStyle = await readFile(resolve(base, "reports/assets/steward-masthead.css"), "utf8");
fragment = fragment.replace(/<style id="steward-masthead-style">[\s\S]*?<\/style>/, `<style id="steward-masthead-style">\n${mastheadStyle}\n</style>`);
const settingsStyle = await readFile(resolve(base, "reports/assets/settings-panel.css"), "utf8");
fragment = fragment.replace(/<style id="steward-settings-style">[\s\S]*?<\/style>/, `<style id="steward-settings-style">\n${settingsStyle}\n</style>`);
const settingsPanel = await readFile(resolve(base, "reports/assets/settings-panel.js"),"utf8");
fragment = fragment.replace(/<script id="steward-settings-runtime">[\s\S]*?<\/script>/, `<script id="steward-settings-runtime">\n${settingsPanel}\n</script>`);
const exportRuntime=await readFile(resolve(base,'reports/assets/dashboard-export.js'),'utf8');
fragment=fragment.replace(/<script id="steward-export-runtime">[\s\S]*?<\/script>/,()=>`<script id="steward-export-runtime">\n${exportRuntime}\n</script>`);
const tokenRuntime=await readFile(resolve(base,'reports/assets/refill-tokens.js'),'utf8');
fragment=fragment.replace(/<script id="steward-refill-tokens-runtime">[\s\S]*?<\/script>/,()=>`<script id="steward-refill-tokens-runtime">\n${tokenRuntime}\n</script>`);
const sectionIcons=await readFile(resolve(base,'reports/assets/section-icons.js'),'utf8');
fragment=fragment.replace(/<script id="steward-section-icons-runtime">[\s\S]*?<\/script>/,()=>`<script id="steward-section-icons-runtime">\n${sectionIcons}\n</script>`);
const responsiveStyle=await readFile(resolve(base,'reports/assets/responsive.css'),'utf8');
fragment=fragment.replace(/<style id="steward-responsive-style">[\s\S]*?<\/style>/,()=>`<style id="steward-responsive-style">\n${responsiveStyle}\n</style>`);
const hoursRuntime=await readFile(resolve(base,'reports/assets/engagement-hours.js'),'utf8');
fragment=fragment.replace(/<script id="steward-hours-runtime">[\s\S]*?<\/script>/,()=>`<script id="steward-hours-runtime">\n${hoursRuntime}\n</script>`);
const datesRuntime=await readFile(resolve(base,'reports/assets/chart-dates.js'),'utf8');
fragment=fragment.replace(/<script id="steward-chart-dates-runtime">[\s\S]*?<\/script>/,()=>`<script id="steward-chart-dates-runtime">\n${datesRuntime}\n</script>`);
const swarmRuntime=await readFile(resolve(base,'reports/assets/swarm-panel.js'),'utf8');
fragment=fragment.replace(/<script id="steward-swarm-runtime">[\s\S]*?<\/script>/,()=>`<script id="steward-swarm-runtime">\n${swarmRuntime}\n</script>`);
const navigationRuntime=(await readFile(resolve(base,'reports/assets/dashboard-navigation.js'),'utf8')).replace('REFILL_AVAILABILITY_FUNCTION',()=>refillAvailability.toString()).replace('DASHBOARD_ALERTS_FUNCTION',()=>dashboardAlerts.toString());
fragment=fragment.replace(/<script id="steward-navigation-runtime">[\s\S]*?<\/script>/,()=>`<script id="steward-navigation-runtime">\n${navigationRuntime}\n</script>`);
const navigationStyle=await readFile(resolve(base,'reports/assets/dashboard-navigation.css'),'utf8');
fragment=fragment.replace(/<style id="steward-navigation-style">[\s\S]*?<\/style>/,()=>`<style id="steward-navigation-style">\n${navigationStyle}\n</style>`);
const refillSnapshot = await readRefills().catch(()=>({assessment:null,planFit:{status:"unavailable",assessment:null},pace:{status:"unavailable"},state:{updated_at:null,included_usage:{},banked_resets:{available_count:null}}}));
const monitoring = (await readFile(resolve(base,"reports/assets/monitoring-card.js"),"utf8")).replace("REFILL_AVAILABILITY_FUNCTION",()=>refillAvailability.toString()).replace("INITIAL_MONITORING_ASSESSMENT",JSON.stringify({assessment:refillSnapshot.assessment,planFit:refillSnapshot.planFit,pace:refillSnapshot.pace,forecast:refillSnapshot.forecast,state:{updated_at:refillSnapshot.state.updated_at,included_usage:refillSnapshot.state.included_usage,banked_resets:refillSnapshot.state.banked_resets}}).replaceAll("<","\\u003c"));
fragment = fragment.replace(/<script id="steward-monitoring-runtime">[\s\S]*?<\/script>/, `<script id="steward-monitoring-runtime">\n${monitoring}\n</script>`);
const mark = await readFile(resolve(base, "reports/assets/steward.svg"), "utf8");
fragment = fragment.replace(/<!-- steward-mark -->[\s\S]*?<!-- \/steward-mark -->/, `<!-- steward-mark -->${mark.trim()}<!-- /steward-mark -->`);
await writeFile(resolve(base, "reports/refill-pattern.fragment.html"), fragment);
const escape = text => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#x27;");
const standalonePath = resolve(base, "reports/refill-pattern.html");
const standalone = await readFile(standalonePath, "utf8");
const start = standalone.indexOf("&lt;div id=&quot;steward-refill-pattern&quot;");
const end = standalone.indexOf("\n\n&lt;script&gt;\n(() =&gt; {\n  let positioningReady", start);
if (start < 0 || end < 0) throw new Error("Standalone fragment boundaries are missing.");
await writeFile(standalonePath, standalone.slice(0, start) + escape(fragment.trim()) + standalone.slice(end));
await writeFile(resolve(base, "reports/commons-source.json"), JSON.stringify({
  source: "@inator/ui", files: sources,
  note: "Generated from the Commons source files. Run node bin/sync-dashboard.mjs to refresh the embedded shared runtime and styles; do not edit those generated blocks.",
}, null, 2) + "\n");
console.log("Synced Commons controls, Steward mark, and standalone dashboard.");
