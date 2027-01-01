import test from 'node:test';import assert from 'node:assert/strict';import{readFile}from'node:fs/promises';import{createHash}from'node:crypto';import{fileURLToPath}from'node:url';import{dashboardMasthead,dashboardMastheadStyles,dashboardFooter,dashboardViews}from'./masthead.mjs';import{checkSite}from'../site/kit/build.mjs';import{footer}from'../site/kit/pages.mjs';import{projectLinks}from'../site/project-links.mjs';
test('the bundled Masthead kit matches its pinned source',async()=>{const source=JSON.parse(await readFile(new URL('../site/masthead-source.json',import.meta.url)));for(const [file,hash]of Object.entries(source.files))assert.equal(createHash('sha256').update(await readFile(new URL('../site/kit/'+file,import.meta.url))).digest('hex'),hash,file);});
test('dashboard embedding preserves app controls and isolates shared theme tokens',()=>{const h=dashboardMasthead('<svg/>','<button id="refresh-dashboard">Refresh</button>');assert.match(h,/class="mast steward-header"/);assert.match(h,/id="refresh-dashboard"/);assert.doesNotMatch(h,/How to cite|aria-label="Site"/);const css=dashboardMastheadStyles(':root {--muted: #000;color:var(--muted)}');assert.match(css,/#steward-refill-pattern/);assert.doesNotMatch(css,/:root|--muted\b/);});
test('documentation builds cleanly and attributes Randal Cox with his verified ORCID',async()=>{assert.deepEqual(await checkSite(fileURLToPath(new URL('..',import.meta.url))),[]);const cite=await readFile(new URL('../site/cite.html',import.meta.url),'utf8');assert.match(cite,/0009-0002-3427-7190/);assert.match(cite,/Randal/);assert.match(cite,/Cox/);});
test('dashboard pages use shared Masthead links with all actions inside Tools',()=>{
 const html=dashboardMasthead('<svg/>'),tools=html.slice(html.indexOf('<details'),html.indexOf('</details>'));
 for(const key of Object.keys(dashboardViews))assert.match(html,new RegExp('href="#steward-view-'+key+'"'));
 for(const id of ['time-range-toggle','export-dashboard-pdf','refresh-dashboard','open-steward-settings']){assert.ok(tools.includes('id="'+id+'"'));assert.equal(html.split('id="'+id+'"').length,2);}
 assert.match(html,/aria-label="Dashboard views"/);assert.doesNotMatch(html,/role="tablist"/);
});
test('the app footer uses the pinned shared renderer and real standard project destinations',()=>{
 const html=dashboardFooter();assert.equal(html.replace('class="foot steward-footer" id="steward-footer"','class="foot"'),footer({name:'steward.inator',about:projectLinks}));
 assert.deepEqual(projectLinks.map(l=>l.label),['Milestones','What’s new','Built with','License','GitHub','Report a problem','How to cite']);
 assert.equal(new Set(projectLinks.map(l=>l.href)).size,projectLinks.length);
 for(const link of projectLinks)assert.equal(new URL(link.href).protocol,'https:');
});
