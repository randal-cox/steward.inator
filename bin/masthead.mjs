import {masthead,footer,rooted} from '../site/kit/pages.mjs';
import {projectLinks} from '../site/project-links.mjs';

export const dashboardViews = {refills:'Refills',swarm:'The Swarm',conversation:'Conversations',engagement:'Time engagement',threads:'Thread health'};

export function dashboardControls(){
 return `<details class="menu steward-tools-menu" id="steward-tools-menu">
 <summary>Tools</summary>
 <div class="steward-tools-panel">
  <div class="steward-horizon"><button id="time-range-toggle" type="button" aria-expanded="false" aria-controls="time-range-options"><span>Time range</span><strong id="time-range-value">30 days</strong></button>
   <div id="time-range-options" class="range-popover" hidden><div class="range-presets"><button class="btn delta-range" type="button" data-days="14" aria-pressed="false">14 days</button><button class="btn delta-range" type="button" data-days="30" aria-pressed="true">30 days</button><button class="btn delta-range" type="button" data-days="months3" aria-pressed="false">3 months</button></div><form id="custom-range-form"><label for="custom-range-days">Days</label><input id="custom-range-days" class="form-control" type="number" min="1" max="3650" step="1" value="30" required><button id="apply-custom-range" class="btn" type="button">Apply</button></form></div>
  </div>
  <div class="steward-tools">
   <button id="export-dashboard-pdf" type="button" class="btn">Export PDF</button>
   <div class="steward-refresh"><button id="refresh-dashboard" type="button" class="btn">Refresh</button><span id="dashboard-refresh-status" role="status"></span><div id="dashboard-refresh-help" class="refresh-help" role="tooltip"><p>Checks your balance and refreshes charts.</p></div></div>
   <button id="open-steward-settings" type="button" class="btn">Settings</button>
  </div>
 </div>
</details>`;
}

export function dashboardMasthead(mark,controls=dashboardControls()){
 const identity={name:'steward.inator',tagline:'Keeping Codex in Line since 2026',mark:'data:image/svg+xml;base64,'+Buffer.from(mark).toString('base64'),home:'#main',nav:Object.entries(dashboardViews).map(([key,label])=>({href:'#steward-view-'+key,label})),navLabel:'Dashboard views',cite:false};
 return rooted(masthead(identity),'').replace('class="mast"','class="mast steward-header"').replace('class="brand"','class="brand steward-brand"').replace('<span><strong>','<span class="steward-brand-copy"><strong>').replace('<small>','<small class="steward-brand-subtitle">').replace('</nav>',controls+'</nav>');
}

export function dashboardFooter(){return rooted(footer({name:'steward.inator',about:projectLinks}),'').replace('class="foot"','class="foot steward-footer" id="steward-footer"');}

export function dashboardMastheadStyles(css){return css.replace(/--([a-z][a-z0-9-]*)/gi,'--masthead-$1').replaceAll(':root','#steward-refill-pattern');}
