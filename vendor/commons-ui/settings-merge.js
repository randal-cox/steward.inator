// Three-way merge for JSON-shaped settings documents. Products supply the
// opening baseline, detached draft and latest saved document. No persistence,
// application state or domain semantics belong here.
const absent = Symbol("absent");
const record = value => value !== null && typeof value === "object" && !Array.isArray(value);
const copy = value => value === absent ? absent : structuredClone(value);
const equal = (a, b) => {
  if (Object.is(a, b)) return true;
  if (a === absent || b === absent || a === null || b === null || typeof a !== "object" || typeof b !== "object") return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every(key => Object.hasOwn(b, key) && equal(a[key], b[key]));
};
const identified = values => values.every(record) && values.every(value => typeof value.id === "string" && value.id.length) && new Set(values.map(value => value.id)).size === values.length;

export function mergeSettingsDraft(baseline, draft, current) {
  const conflicts = [];
  const conflict = path => { conflicts.push(path); return absent; };
  const merge = (base, edit, latest, path) => {
    if (equal(base, edit)) return copy(latest);
    if (equal(base, latest) || equal(edit, latest)) return copy(edit);
    if (record(base) && record(edit) && record(latest)) {
      const keys = new Set([...Object.keys(base), ...Object.keys(edit), ...Object.keys(latest)]);
      const entries = [];
      for (const key of keys) {
        const value = merge(Object.hasOwn(base, key) ? base[key] : absent, Object.hasOwn(edit, key) ? edit[key] : absent, Object.hasOwn(latest, key) ? latest[key] : absent, [...path, key]);
        if (value !== absent) entries.push([key, value]);
      }
      return Object.fromEntries(entries);
    }
    if ([base, edit, latest].every(Array.isArray) && [base, edit, latest].every(identified)) {
      const ids = values => values.map(value => value.id);
      const baseIds = ids(base), editIds = ids(edit), latestIds = ids(latest);
      // Keep current ordering when the editor only changed item fields. Both
      // sides changing membership/order ambiguously requires human resolution.
      const order = equal(baseIds, editIds) ? latestIds : equal(baseIds, latestIds) || equal(editIds, latestIds) ? editIds : null;
      if (!order) return conflict([...path, "$order"]);
      const maps = [base, edit, latest].map(values => new Map(values.map(value => [value.id, value])));
      const merged = new Map();
      for (const id of new Set([...baseIds, ...editIds, ...latestIds])) {
        const value = merge(...maps.map(map => map.has(id) ? map.get(id) : absent), [...path, id]);
        if (value !== absent) merged.set(id, value);
      }
      return order.filter(id => merged.has(id)).map(id => merged.get(id));
    }
    return conflict(path);
  };
  const value = merge(baseline, draft, current, []);
  return conflicts.length ? { ok: false, conflicts } : { ok: true, value, conflicts: [] };
}
