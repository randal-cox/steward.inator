import { mergeSettingsDraft } from "./settings-merge.js";

/** Detached JSON drafts. commit must atomically compare the expected revision
 * with durable storage and persist before returning; publish never runs first.
 * Cancellation revokes preparation/publication, not an already committed write.
 */
export function createSettingsTransaction({ read, readLatest = read, commit, validate = () => true, publish = () => {}, onChange = () => {} }) {
  let baseline, draft, controller, busy = false, error = null, generation = 0;
  const clone = value => structuredClone(value);
  function state() {
    const active = Boolean(controller && !controller.signal.aborted);
    let valid = false;
    try { valid = active && validate(clone(draft)) === true; } catch { /* Invalid drafts stay editable. */ }
    return Object.freeze({ active, busy, valid, dirty: active && JSON.stringify(baseline.value) !== JSON.stringify(draft), canSave: active && !busy && valid && JSON.stringify(baseline.value) !== JSON.stringify(draft), error });
  }
  const changed = () => { const value = state(); onChange(value); return value; };
  const requireActive = () => { if (!state().active || busy) throw new Error("The settings draft is not editable."); };
  const api = {
    begin() {
      controller?.abort(); controller = new AbortController(); generation++; busy = false; error = null;
      try { baseline = clone(read()); if (!baseline || baseline.deleted) throw new Error(); draft = clone(baseline.value); }
      catch { controller.abort(); error = "Settings could not be opened. Reload the record and try again."; }
      return changed();
    },
    get value() { return clone(draft); },
    get state() { return state(); },
    update(value) { requireActive(); draft = clone(value); error = null; return changed(); },
    cancel() { controller?.abort(); generation++; busy = false; error = null; return changed(); },
    child(select, replace) {
      requireActive(); const parentGeneration = generation, opening = clone(draft), childOpening = clone(select(opening));
      let value = clone(childOpening), active = true;
      return {
        get value() { return clone(value); },
        update(next) { if (!active) throw new Error("The child draft is closed."); value = clone(next); },
        cancel() { active = false; },
        save() { requireActive(); if (!active || parentGeneration !== generation) throw new Error("The parent draft changed lifetime."); const merged = mergeSettingsDraft(childOpening, value, select(draft)); if (!merged.ok) return merged; draft = clone(replace(clone(draft), merged.value)); active = false; error = null; changed(); return { ok: true }; }
      };
    },
    async save() {
      if (!state().canSave) return { ok: false, reason: "not-saveable" };
      const captured = controller, token = generation; busy = true; error = null; changed();
      try {
        const latest = clone(await readLatest());
        if (captured.signal.aborted || token !== generation) return { ok: false, reason: "closed", persisted: false };
        if (!latest || latest.deleted) throw new Error("The settings record was deleted.");
        const merged = mergeSettingsDraft(baseline.value, draft, latest.value);
        if (!merged.ok) { error = "These settings changed elsewhere. Review the conflicting fields."; return { ok: false, reason: "conflict", conflicts: merged.conflicts }; }
        if (validate(clone(merged.value)) !== true) throw new Error("The merged settings are invalid.");
        const saved = await commit({ expectedRevision: latest.revision, value: clone(merged.value), signal: captured.signal });
        if (token !== generation || captured.signal.aborted) return { ok: false, reason: "closed", persisted: true };
        baseline = clone(saved); draft = clone(saved.value);
        try { publish(clone(saved)); }
        catch { error = "Settings were saved, but the view could not refresh. Reload to see the saved revision."; return { ok: false, reason: "publish-failed", persisted: true }; }
        return { ok: true, record: clone(saved) };
      } catch { if (token === generation && !captured.signal.aborted) error = "Settings could not be saved. Your draft is available to retry."; return { ok: false, reason: "save-failed" }; }
      finally { if (token === generation) { busy = false; changed(); } }
    }
  };
  return api;
}
