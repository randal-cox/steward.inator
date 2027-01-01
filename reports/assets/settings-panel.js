(() => {
  const root = document.getElementById("steward-refill-pattern");
  const form = root.querySelector("#steward-settings-form");
  const content = root.querySelector("#steward-settings-content");
  const footer = form.querySelector("#steward-settings-actions");
  const cancel = footer.querySelector("#cancel-steward-settings");
  const status = root.querySelector("#steward-settings-status");
  const save = root.querySelector("#save-steward-settings");
  const field = name => form.elements.namedItem(name);
  let surface;
  const announceDialog = open => window.dispatchEvent(new CustomEvent("steward:dialog-state",{detail:{open}}));
  const requests = new Map();
  let next = 0, record = null, transaction, loading = false, appliedRecord = null;
  const request = body => new Promise((resolve,reject) => {
    const requestId = ++next;
    const timer = setTimeout(() => {requests.delete(requestId);reject(new Error("Settings request timed out. Try again."));},12000);
    requests.set(requestId,{resolve,reject,timer});
    window.dispatchEvent(new CustomEvent("steward:settings-request",{detail:{requestId,body}}));
  });
  window.addEventListener("steward:settings-result",event => {
    const {requestId,result,error} = event.detail;
    const pending = requests.get(requestId);
    if (!pending) return;
    clearTimeout(pending.timer);requests.delete(requestId);
    if (error || result?.error) pending.reject(new Error(error || result.error));
    else pending.resolve(result);
  });
  function appearance(value) {
    const theme = value.appearance.theme;
    const resolved = theme === "system" ? matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light" : theme;
    document.documentElement.dataset.theme = resolved;
    document.documentElement.style.setProperty("color-scheme",resolved,"important");
    window.dispatchEvent(new CustomEvent("steward:appearance",{detail:{theme:resolved}}));
  }
  root.applyConfiguration = nextRecord => {
    if (nextRecord.revision < (root.settingsRevision ?? -1)) return;
    appliedRecord = nextRecord;
    root.settingsRevision = nextRecord.revision;
    root.contextThresholds = nextRecord.value.context;
    appearance(nextRecord.value);
  };
  window.addEventListener("openai:set_globals",() => {if(appliedRecord) appearance(appliedRecord.value);});
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change",() => {if(appliedRecord) appearance(appliedRecord.value);});
  function fill(value) {
    field("scopeKind").value=value.scope.kind;
    for (const box of form.querySelectorAll("input[name=sectionIds]")) box.checked=value.scope.sectionIds.includes(box.value);
    field("roots").value=value.scope.roots.join("\n");
    for (const box of form.querySelectorAll("input[name=extraProjects]")) box.checked=value.scope.extraProjectIds.includes(box.value);
    field("strategy").value=value.threads.strategy;field("nameTemplate").value=value.threads.nameTemplate;
    field("theme").value=value.appearance.theme;field("timeZone").value=value.appearance.timeZone;
    field("review").value=value.context.reviewPercent;field("urgent").value=value.context.urgentPercent;
    scopeFields();
  }
  function scopeFields() {
    const sectionMode=field("scopeKind").value==="section";
    form.querySelector("#settings-sections").hidden=!sectionMode;
    form.querySelector("#settings-folders").hidden=sectionMode;
    field("roots").disabled=sectionMode;
    if(!record) return;
    const sections=new Set([...form.querySelectorAll("input[name=sectionIds]:checked")].map(x=>x.value));
    const covered=new Set(sectionMode ? record.sections.filter(s=>sections.has(s.id)).flatMap(s=>s.projectIds) : record.projects.filter(p=>p.roots.some(path=>field("roots").value.split("\n").map(x=>x.trim().replace(/\/$/,"")).filter(Boolean).some(r=>path===r||path.startsWith(r+"/")))).map(p=>p.id));
    for(const box of form.querySelectorAll("input[name=extraProjects]")) {box.closest("label").hidden=covered.has(box.value);box.disabled=covered.has(box.value);}
    form.querySelector("#no-other-projects").hidden=[...form.querySelectorAll("input[name=extraProjects]")].some(x=>!x.disabled);
  }
  const checked = name => [...form.querySelectorAll('input[name="'+name+'"]:checked:not(:disabled)')].map(x=>x.value);
  function draft() {
    return {schemaVersion:1,
      scope:{kind:field("scopeKind").value,sectionIds:checked("sectionIds"),roots:field("roots").value.split("\n").map(x=>x.trim()).filter(Boolean),extraProjectIds:checked("extraProjects")},
      threads:{strategy:field("strategy").value,nameTemplate:field("nameTemplate").value},
      appearance:{theme:field("theme").value,timeZone:field("timeZone").value.trim() || "auto"},
      context:{reviewPercent:Number(field("review").value),urgentPercent:Number(field("urgent").value)}};
  }
  async function load() {
    if (loading) return;
    loading = true;
    status.textContent="Loading…";
    try {
      record = await request();
      for(const [id,name,items] of [["section-choices","sectionIds",record.sections],["project-choices","extraProjects",record.projects]]) {
        form.querySelector("#"+id).replaceChildren(...items.map(item=>{const label=document.createElement("label");label.className="steward-choice";const box=document.createElement("input");box.type="checkbox";box.name=name;box.value=item.id;label.append(box,document.createTextNode(item.name));return label;}));
      }
      root.timeZone=record.timeZone;
      root.applyConfiguration(record);
      fill(record.value);
      transaction = root.commons.createSettingsTransaction({
        read:()=>record,readLatest:()=>request(),
        commit:({expectedRevision,value})=>request({expectedRevision,value}),
        validate:value=>form.checkValidity() && (value.scope.kind!=="section" || value.scope.sectionIds.length>0),
        publish:saved=>{record=saved;root.timeZone=saved.timeZone;root.applyConfiguration(saved);root.refreshDashboard?.();},
        onChange:state=>{cancel.disabled=state.busy;save.disabled=!state.canSave;status.textContent=state.error || "";},
      });
      transaction.begin();
    } catch(error) {status.textContent=error.message;}
    finally {loading=false;}
  }
  for (const event of ["input","change"]) form.addEventListener(event,()=>{
    scopeFields();
    if(transaction?.state.active && !transaction.state.busy) transaction.update(draft());
  });
  async function saveSettings(event) {
    event.preventDefault();
    if(!transaction || !form.reportValidity()) return;
    const result=await transaction.save();
    if(result.ok) {status.textContent="Saved";surface.close("save",{force:true});}
  }
  save.addEventListener("click",saveSettings);
  form.addEventListener("submit",saveSettings);
  cancel.addEventListener("click",()=>{if(!transaction?.state.busy) surface.close("cancel");});
  surface=root.commons.createDialogSurface({title:"Steward settings",resizable:true,className:"steward-settings-dialog",bodyContent:form,footerContent:[...footer.children],controllerOptions:{
    closeOnBackdrop:false,
    isDirty:()=>Boolean(transaction?.state.busy),
    onDirtyClose:()=>{status.textContent="Saving…";},
    onClose:()=>{if(record){fill(record.value);transaction?.begin();}announceDialog(false);}
  }});
  surface.backdrop.classList.add("steward-settings-backdrop");
  // A moved dialog must remain reachable after narrowing the window or rotating a phone.
  window.addEventListener("resize",()=>{
    surface.dialog.style.removeProperty("--inator-dialog-x");
    surface.dialog.style.removeProperty("--inator-dialog-y");
  });
  const close=document.createElement("button");close.type="button";close.className="btn steward-dialog-close";close.setAttribute("aria-label","Close settings");close.dataset.dialogClose="";close.textContent="×";surface.heading.append(close);
  footer.remove();content.remove();
  const toggle = root.commons.createToolButton({label:"Settings",icon:root.commons.createInatorIcon("parameters"),onClick:()=>{
    if(record){fill(record.value);transaction?.begin();}
    announceDialog(true);surface.open(root.querySelector('#steward-tools-menu > summary')||toggle);if(!transaction) load();
  }});
  toggle.id="open-steward-settings";
  root.querySelector("#open-steward-settings").replaceWith(toggle);
  load();
})();
