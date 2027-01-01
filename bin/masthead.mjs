import {masthead,rooted} from '../site/kit/pages.mjs';
export function dashboardMasthead(mark,controls){
 const identity={name:'steward.inator',tagline:'Keeping Codex in Line since 2026',mark:'data:image/svg+xml;base64,'+Buffer.from(mark).toString('base64'),home:'#main',nav:[],cite:false};
 return rooted(masthead(identity),'').replace('class="mast"','class="mast steward-header"').replace('class="brand"','class="brand steward-brand"').replace('<span><strong>','<span class="steward-brand-copy"><strong>').replace('<small>','<small class="steward-brand-subtitle">').replace('</header>',controls+'</header>');
}
export function dashboardMastheadStyles(css){return css.replace(/--([a-z][a-z0-9-]*)/gi,'--masthead-$1').replaceAll(':root','#steward-refill-pattern');}
