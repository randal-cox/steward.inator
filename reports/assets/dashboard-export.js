(() => {
  const root=document.getElementById('steward-refill-pattern');
  const status=root.querySelector('#pdf-export-status');
  const button=root.commons.createToolButton({label:'Export PDF',icon:root.commons.createInatorIcon('export'),onClick:exportPdf});
  button.id='export-dashboard-pdf';root.querySelector('#export-dashboard-pdf').replaceWith(button);
  const frame=()=>new Promise(resolve=>requestAnimationFrame(resolve));
  async function exportPdf() {
    if(root.exporting)return;
    if(root.querySelector('#refresh-dashboard').disabled){status.textContent='Wait for Refresh to finish, then export.';return;}
    root.exporting=true;button.disabled=true;status.textContent='Preparing PDF…';
    const details=[...root.querySelectorAll('details')].map(el=>({el,open:el.open}));
    const panels=[...root.querySelectorAll(':scope > main > [data-steward-section]')].map(el=>({el,hidden:el.hidden}));
    const originalWidth=root.style.width,originalMaxWidth=root.style.maxWidth;
    try {
      await root.prepareRefillTokens?.();
      for(const {el} of details)if(!el.closest('.steward-header'))el.open=true;
      root.querySelector('#steward-tools-menu').open=false;
      for(const {el} of panels)el.hidden=false;
      // Capture full tables even when the report is opened on a phone.
      root.style.width=Math.max(960,Math.ceil(root.getBoundingClientRect().width))+'px';
      root.style.maxWidth='none';
      await frame();await frame();await new Promise(resolve=>setTimeout(resolve,150));
      const clone=root.cloneNode(true);
      for(const el of clone.querySelectorAll('script,.inator-dialog-backdrop,.steward-fix-panel,.range-popover,.steward-navigation'))el.remove();
      for(const el of clone.querySelectorAll('*'))for(const attr of [...el.attributes])if(attr.name.startsWith('on'))el.removeAttribute(attr.name);
      const canvases=root.querySelectorAll('canvas');
      clone.querySelectorAll('canvas').forEach((el,index)=>{const img=document.createElement('img');img.src=canvases[index].toDataURL('image/png');img.style.cssText=el.style.cssText;img.width=el.width;img.height=el.height;el.replaceWith(img);});
      const inputs=root.querySelectorAll('input,select,textarea');
      clone.querySelectorAll('input,select,textarea').forEach((el,index)=>{
        const original=el.id?root.querySelector('#'+CSS.escape(el.id)):inputs[index];if(!original)return;
        if(el.tagName==='SELECT')for(const option of el.options)option.toggleAttribute('selected',option.value===original.value);
        else {el.setAttribute('value',original.value);if(el.tagName==='TEXTAREA')el.textContent=original.value;}
      });
      const width=Math.ceil(root.getBoundingClientRect().width),height=Math.ceil(root.getBoundingClientRect().height);
      const styles=[...document.querySelectorAll('style')].map(el=>el.textContent).join('\n');
      const theme=document.documentElement.dataset.theme==='light'?'light':'dark';
      const print=`@page{size:${width+32}px ${height+48}px;margin:16px}html{color-scheme:${theme}!important}body{margin:0;padding:0}*{-webkit-print-color-adjust:exact;print-color-adjust:exact}#steward-refill-pattern{width:${width}px;max-width:none}#steward-refill-pattern .steward-header{position:static}#export-dashboard-pdf,#pdf-export-status,.refresh-help{display:none!important}details{display:block}summary{break-after:avoid}tr,svg,.monitoring-card,#refill-efficiency,#refill-deltas,#banked-grants,#rhythm-line{break-inside:avoid}thead{display:table-header-group}.conversation-table-scroll{overflow:visible!important}`;
      const html='<html data-theme="'+theme+'"><head><title>Steward dashboard</title><style>'+styles+'</style><style>'+print+'</style></head><body>'+clone.outerHTML+'</body></html>';
      window.dispatchEvent(new CustomEvent('steward:export-pdf',{detail:{html}}));
      status.textContent='Exporting PDF…';
    }catch(error){status.textContent='Could not capture the dashboard. Try again.';button.disabled=false;}
    finally {
      root.style.width=originalWidth;root.style.maxWidth=originalMaxWidth;
      for(const {el,open} of details)el.open=open;
      for(const {el,hidden} of panels)el.hidden=hidden;
      await frame();await frame();root.exporting=false;
    }
  }
  window.addEventListener('steward:export-pdf-result',event=>{
    button.disabled=false;status.replaceChildren();
    if(event.detail.error){status.textContent=event.detail.error;return;}
    status.textContent='Saved to '+(event.detail.savedTo||'Steward output/pdf')+'.';
  });
})();
