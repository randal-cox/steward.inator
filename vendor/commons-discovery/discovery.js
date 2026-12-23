import { readFile, readdir, realpath, stat } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";

async function metadata(file) {
  try { return JSON.parse(await readFile(file, "utf8")); }
  catch (error) { if (error.code === "ENOENT") return null; throw error; }
}

// Discover the project's declared identity, not an arbitrary image from a scan.
// Local files only, bounded reads, and no symlink escape from the project root.
export async function readDiscoveryIcon(item) {
  if (!item.root || !item.icon) return null;
  try {
    const root = await realpath(item.root);
    const file = await realpath(path.resolve(root, item.icon));
    if (!file.startsWith(`${root}${path.sep}`)) return null;
    const info = await stat(file);
    if (!info.isFile() || info.size > 1024 * 1024) return null;
    return await readFile(file);
  } catch { return null; }
}

export async function discoverProjectIcon(root, manifest) {
  const references = [];
  if (typeof manifest?.controlRoom?.icon === "string") references.push(manifest.controlRoom.icon);
  try {
    const canonicalRoot = await realpath(root);
    const entry = await realpath(path.join(root, "index.html"));
    if (entry.startsWith(`${canonicalRoot}${path.sep}`) && (await stat(entry)).size <= 256 * 1024) {
      const html = await readFile(entry, "utf8");
      for (const tag of html.match(/<link\b[^>]*>/gi) || []) {
        const attributes = Object.fromEntries([...tag.matchAll(/([\w-]+)\s*=\s*(["'])(.*?)\2/g)].map((match) => [match[1].toLowerCase(), match[3]]));
        if (/(?:^|\s)(?:icon|apple-touch-icon)(?:\s|$)/i.test(attributes.rel || "") && attributes.href) references.push(attributes.href);
      }
    }
  } catch { /* No HTML entry is normal for some products. */ }
  for (const reference of references) {
    if (/^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(reference)) continue;
    let relative;
    try { relative = decodeURIComponent(reference.split(/[?#]/)[0]).replace(/^\//, ""); } catch { continue; }
    if (!relative || relative.split(/[\\/]/).includes("..")) continue;
    for (const icon of [relative, path.join("public", relative)]) {
      if (await readDiscoveryIcon({ root, icon })) return icon;
    }
  }
  return null;
}

// This is installation evidence, not a claim about code already loaded in a
// browser or an old server process. Never execute a discovered project's code.
export async function commonsVersions(root) {
  if (!root) return [];
  const packages = new Map();
  const pkg = await metadata(path.join(root, "package.json")).catch(() => null);
  for (const [name, declared] of Object.entries({ ...pkg?.devDependencies, ...pkg?.dependencies })) {
    if (/^@inator\/[a-z0-9-]+$/.test(name)) packages.set(name, { name, declared, installed: null });
  }
  const directory = path.join(root, "node_modules", "@inator");
  const entries = await readdir(directory).catch(() => []);
  for (const name of entries.filter((name) => /^[a-z0-9-]+$/.test(name))) {
    const installed = await metadata(path.join(directory, name, "package.json")).catch(() => null);
    if (installed?.name === `@inator/${name}` && typeof installed.version === "string") {
      packages.set(installed.name, { ...packages.get(installed.name), name: installed.name, installed: installed.version, localBuild: typeof installed.inatorLocalBuild === "string" ? installed.inatorLocalBuild : null });
    }
  }
  return [...packages.values()].sort((a, b) => a.name.localeCompare(b.name));
}

export function discoveryRoot(installations) {
  const roots = installations.filter((item) => item.productId === "inator");
  const selected = roots.find((item) => item.preferred) || (roots.length === 1 ? roots[0] : null);
  if (!selected?.root) throw new Error("Register or select the canonical inator installation before autodiscovery.");
  return selected.root;
}

export async function discoverSiblingProjects({ inatorRoot, installations = [], readRegistrations }) {
  const canonicalRoot = await realpath(inatorRoot);
  const parent = path.dirname(canonicalRoot);
  const registeredRoots = new Map(await Promise.all(installations.map(async (entry) => [entry.root, await realpath(entry.root).catch(() => path.resolve(entry.root))])));
  const entries = await readdir(parent, { withFileTypes: true });
  const candidates = [];
  for (const entry of entries.filter((entry) => entry.isDirectory() && !entry.name.startsWith(".")).sort((a, b) => a.name.localeCompare(b.name))) {
    const root = path.join(parent, entry.name);
    if (root === canonicalRoot) continue;
    let manifest;
    try { manifest = await metadata(path.join(root, "inator.json")); }
    catch { manifest = { invalid: true }; }
    if (!manifest && !/\.inator$/i.test(entry.name)) continue;
    const productId = String(manifest?.product?.id || manifest?.product?.name || entry.name);
    const item = { productId, name: String(manifest?.product?.name || entry.name), root, commons: await commonsVersions(root), website: entry.name === "www.inator", registrations: [], discoveryId: createHash("sha256").update(root).digest("hex").slice(0, 24), icon: await discoverProjectIcon(root, manifest) };
    try {
      if (!manifest) throw new Error("No inator.json migration manifest.");
      if (manifest.invalid) throw new Error("The inator.json manifest cannot be read.");
      item.registrations = await readRegistrations(root);
      if (!item.registrations[0]?.ui?.url) throw new Error(item.website ? "Website; no Control Room launch endpoint configured." : "No Control Room launch endpoint configured.");
      item.ready = true;
    } catch (error) { item.ready = false; item.reason = error.message; item.registrations = []; }
    candidates.push(item);
  }
  // Copies must not quietly become preferred installations, or cause a second
  // launcher to claim the same port. Leave ambiguous copies as reminders.
  for (const item of candidates) {
    const registered = installations.filter((entry) => entry.productId === item.productId);
    const sameRoot = registered.some((entry) => registeredRoots.get(entry.root) === item.root);
    if ((!sameRoot && registered.length) || (!registered.length && candidates.filter((other) => other.productId === item.productId).length > 1)) {
      item.ready = false;
      item.reason = "Duplicate product identity; use Add Inator to choose the intended installation.";
      item.registrations = [];
    }
  }
  return { parent, scannedAt: new Date().toISOString(), candidates };
}
