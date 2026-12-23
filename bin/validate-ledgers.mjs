#!/usr/bin/env node

import { readFile } from "node:fs/promises";

const ledgers = [
  "data/usage-observations.jsonl",
  "data/allowance-events.jsonl",
  "data/policy-events.jsonl"
];

const ids = new Set();
let failures = 0;

for (const path of ledgers) {
  const lines = (await readFile(path, "utf8"))
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);

  for (const [index, line] of lines.entries()) {
    try {
      const record = JSON.parse(line);
      if (!record.id) throw new Error("missing id");
      if (ids.has(record.id)) throw new Error(`duplicate id ${record.id}`);
      ids.add(record.id);
    } catch (error) {
      failures += 1;
      console.error(`${path}:${index + 1}: ${error.message}`);
    }
  }

  console.log(`${path}: ${lines.length} records`);
}

try {
  const current = JSON.parse(await readFile("state/current.json", "utf8"));
  if (!Array.isArray(current.derived_from)) {
    throw new Error("derived_from must be an array");
  }
  for (const id of current.derived_from) {
    if (!ids.has(id)) throw new Error(`unknown derived_from id ${id}`);
  }
  console.log("state/current.json: valid provenance links");
} catch (error) {
  failures += 1;
  console.error(`state/current.json: ${error.message}`);
}

if (failures) process.exitCode = 1;

