import { execFile } from "node:child_process";
import { promisify } from "node:util";
const exec = promisify(execFile);

// Only navigate to an existing chat in the configured dashboard scope.
export async function openCodexChat(threadId, threads, launch = exec) {
  if (typeof threadId !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(threadId) || !threads.some(row => row.id === threadId)) {
    throw new Error("This chat is no longer in the dashboard. Refresh and try again.");
  }
  await launch("/usr/bin/open", ["-b", "com.openai.codex", "codex://threads/" + threadId], { timeout: 5000 });
}
