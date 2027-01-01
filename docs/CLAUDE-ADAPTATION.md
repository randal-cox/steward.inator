---
layout: default
---

# Adapting Steward to Claude

Verified against the official references below on 2026-12-23. These recommendations concern Claude Code first. A Claude web-only workspace needs a different collection path; do not promise it access to local files or CLI telemetry.

## Start at a documented boundary

Claude Code's configurable status-line command receives session JSON. Its documented fields include context utilization, session token totals and, when present, five-hour and seven-day usage percentages and reset times. Values may be absent or null. This is a promising low-cost collection boundary, not a guarantee that every installation or account exposes every field. [Status-line reference](https://code.claude.com/docs/en/statusline)

The included `adapters/claude-statusline.mjs` demonstrates normalization of a supplied payload. It emits only selected metadata and neither installs a command nor accesses a provider endpoint. Test it with:

```sh
node adapters/claude-statusline.mjs < examples/claude-statusline.synthetic.json
```

Before integration, capture a user-authorized representative payload, remove identifying values, pin its schema as a fixture, and check how readings change across a turn, compaction, session continuation and reset. Do not start by scraping undocumented credential/session stores.

## Keep the allowance models separate

Claude's consumer documentation distinguishes session and weekly limits. Account-specific constraints and features can vary; inspect the actual reported windows. Model each applicable window separately, showing remaining percentage and reset time. A weekly number must not hide an exhausted short window. [Usage and length limits](https://support.claude.com/en/articles/11647753-how-do-usage-and-length-limits-work)

Do not import OpenAI's reserve-reset behavior, credit conversion, pricing table or early-refill history as Claude facts. Reserve and purchased-credit fields stay unknown until a verified source supplies them. Subscription price is still not an allocation of API dollars to each project.

Claude Code's `/usage` exposes plan/session information and can indicate cached last-known data when fetching limits fails. Treat that provenance as part of a reading. `/insights` analyzes local sessions and consumes usage; it is a separate optional analysis, not a free dashboard refresh. [Usage and cost guidance](https://code.claude.com/docs/en/costs)

For project cost placement, retain provider-native fresh-input, cache-read, cache-write and output categories. Validate whether any reported total includes the cache categories before summing them. Treat session-reported cost as a reported estimate until its billing meaning is verified for the account. A Claude rate table needs its own source, date, model aliases and tests; the Codex table is not reusable pricing.

## Put each responsibility in the right mechanism

Use `CLAUDE.md` for project context and evidence rules. A skill can package a repeatable, user-invoked review procedure. It should read the saved evidence and produce a structured judgment, not pretend to be a scheduler or account API. [Skills](https://code.claude.com/docs/en/skills)

If deterministic collection is needed at lifecycle boundaries, evaluate opt-in hooks. The current hook reference includes session, prompt, tool, subagent and compaction events. Preserve existing hooks, cap work per invocation, avoid recursion and make failure non-destructive. Do not run a costly model assessment on every turn. [Hook reference](https://code.claude.com/docs/en/hooks)

A status-line process and a hook can receive overlapping observations. Choose one owner for each stream, attach stable IDs and deduplicate before deriving usage. Never add cumulative token totals together as though they were request costs. Raw fields and adapter version should be available for an audit without retaining prompt prose.

## Suggested first implementation

1. Run the synthetic demo and tests. Accept the evidence contract and naming of each proxy.
2. Implement one explicit Claude Code provider adapter around documented metadata. Persist a small local append-only event stream; leave balances/reserves unknown when unavailable.
3. Add per-session context and project activity to the dashboard through a provider boundary. Do not make the UI read Claude files directly.
4. Add subscription window readings only after validating their freshness/reset behavior. Build a baseline for each tier and window; never compare unlike limits as equal capacity.
5. Add project token estimates using a verified category/rate mapping. Validate main-session/subagent inclusion and continuation to prevent double counting.
6. Integrate scheduled judgment only after collection and persistence are accepted. Use recent comparable history and current demand, with quiet notifications by default.

Acceptance should include missing fields, zero versus unknown, repeated payloads, old data, future timestamps, counter restarts, both limit windows, compaction, imported sessions and no-cost demo operation. Test the calculations without credentials first. Test live activation separately and with the user's explicit approval.

## What remains human work

The owner decides which projects matter, when a new conversation is appropriate, whether a holiday means less work, and whether extra capacity is worth buying. Claude can help interpret evidence, but the dashboard must not manufacture a productivity score or pressure the owner to use every expiring token.
