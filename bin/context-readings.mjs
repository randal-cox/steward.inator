import { open, stat } from "node:fs/promises";
import { createReadStream } from "node:fs";
import { createZstdDecompress } from "node:zlib";

const tailBytes = 2_000_000;
const compressedCache = new Map();
async function contextTail(path) {
  let file;
  try { file = await open(path, "r"); }
  catch (error) {
    if (error.code !== "ENOENT") throw error;
    const compressedPath = path + ".zst";
    const fingerprint = await stat(compressedPath);
    const cached = compressedCache.get(compressedPath);
    if (cached?.size === fingerprint.size && cached.mtimeMs === fingerprint.mtimeMs) return cached.reading;
    const input = createReadStream(compressedPath);
    const content = input.pipe(createZstdDecompress());
    input.on("error", error => content.destroy(error));
    let tail = Buffer.alloc(0);
    try {
      for await (const chunk of content) {
        tail = chunk.length >= tailBytes ? chunk.subarray(chunk.length-tailBytes) : Buffer.concat([tail.subarray(Math.max(0,tail.length-(tailBytes-chunk.length))),chunk]);
      }
      const reading = parseContext(tail.toString("utf8"));
      // Cache only derived counts/status, never the transcript tail.
      compressedCache.set(compressedPath,{size:fingerprint.size,mtimeMs:fingerprint.mtimeMs,reading});
      return reading;
    } finally { content.destroy();input.destroy(); }
  }
  try {
    const {size} = await file.stat();
    const length = Math.min(size,tailBytes);
    const buffer = Buffer.alloc(length);
    const {bytesRead} = await file.read(buffer,0,length,size-length);
    return parseContext(buffer.toString("utf8",0,bytesRead));
  } finally { await file.close(); }
}

export async function newestContext(path) {
  try { return await contextTail(path); }
  catch { return null; }
}

function parseContext(text) {
      let awaitingReading = null;
      for (const line of text.trimEnd().split("\n").reverse()) {
        if (!line.includes('"token_count"') && !line.includes('"compacted"')) continue;
        try {
          const record = JSON.parse(line);
          if (record.type === "compacted") {
            return {used:null,limit:awaitingReading?.limit ?? null,observedAt:record.timestamp,status:"compacted"};
          }
          if (record.payload?.type !== "token_count") continue;
          const info = record.payload.info;
          const used = info?.last_token_usage?.input_tokens;
          const limit = info?.model_context_window;
          if (!Number.isFinite(used) || used < 0 || !Number.isFinite(limit) || limit <= 0) continue;
          // A post-compaction zero is a reset placeholder, not measured empty context.
          if (used === 0) {
            awaitingReading ??= {used:null,limit,observedAt:record.timestamp,status:"awaiting-reading"};
            continue;
          }
          return awaitingReading ?? {used,limit,observedAt:record.timestamp};
        } catch {}
      }
      return awaitingReading;
}
