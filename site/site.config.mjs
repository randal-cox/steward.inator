export default {
 name:'steward.inator',tagline:'Keeping Codex in Line since 2026',mark:'site/mark.svg',icon:'site/icon.svg',
 styles:['site/steward.css'],docs:true,
 nav:[{href:'docs/GETTING-STARTED.html',label:'Get started'},{label:'Docs',items:[{href:'docs/RUNNING-BOTH.html',label:'Codex and Claude',note:'Run both providers together'},{href:'docs/THE-SWARM.html',label:'The Swarm',note:'Project and thread messages'},{href:'docs/ARCHITECTURE.html',label:'Architecture',note:'How Steward works'},{href:'docs/PRD.html',label:'Design and lessons',note:'The product and its decisions'}]}],
 cite:{page:'site/cite.html'},
 about:[{href:'https://github.com/randal-cox/steward.inator',label:'GitHub'},{href:'site/built-with.html',label:'Built with'},{href:'site/license.html',label:'License'}],
 license:{page:'site/license.html',text:'LICENSE',summary:'license-summary.html'},
 uses:{page:'site/built-with.html',notices:'site/notices.txt',say:'Steward uses these shared projects. Charts in the dashboard currently load from jsDelivr.',projects:[
 {name:'Masthead.inator',href:'https://github.com/randal-cox/masthead.inator',by:'Randal Cox',version:'0.0.2',license:'MIT',logo:'site/logos/masthead.svg',text:'site/masthead.LICENSE',what:'The shared website and dashboard masthead.'},
 {name:'Commons',href:'https://github.com/randal-cox/steward.inator/tree/main/vendor/commons-ui',by:'Randal Cox',version:'Pinned source subset',license:'MIT',text:'vendor/commons-ui/LICENSE',what:'Dashboard controls, icons and dialogs.'}
 ]},
 pages:[{path:'index.html',home:true,title:'steward.inator — See where your AI work goes',description:'Understand AI capacity, project costs, work patterns and agent conversations.',body:'home.html'}]
};
