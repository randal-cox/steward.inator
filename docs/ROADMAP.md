---
layout: default
---

# Release milestones

## 0.1.0 — Sharing

- Public source with fresh history and MIT licensing.
- Reusable dashboard/readers/calculations and bundled Commons subset.
- Synthetic demo, data/evidence contract, PRD and architecture.
- Introduction and staged adaptation recommendations for Claude.
- Tested Claude Code status-line normalizer without automatic activation.

This milestone shares the existing reference. It does not claim a completed
Claude dashboard integration, a universal installer or phone-ready layouts.

## 0.2.0 — Stand Together

One repository now supplies both Codex and Claude dashboards. Shared views include
responsive layouts, separate and combined activity hours, configurable rolling
averages, refill forecasts, project use, persistent settings and compact dates.

The Claude adapter reads local Claude Code history and cumulative cloud reports,
keeps unknown counts distinct from zero, and models weekly and short allowance
windows separately. Account readings require a Claude session; no collector or
schedule is installed by starting the dashboard. See [Running both](RUNNING-BOTH.md)
for the synthetic demo and local setup.

Release acceptance covers the combined test suite, public-source privacy checks,
independent adapter review and both synthetic dashboards at desktop, split-screen
and phone widths. Live collection remains a separate owner-controlled choice.

## 0.3.0 — The Swarm (unreleased)

The initial release was withdrawn after owner review. This milestone remains
open. Required work includes project/thread identities, a prominent owner-action
area, readable and filterable messages, newest-first order, response-aware
filtering and accurate status for historical messages without receipts.

The current prototype's local mailbox module and command provide immutable linked messages,
recipient receipts, unread and unfinished views, coalesced wake admission,
pause/resume, export and session-owned claims. Steward observes pending work
and claims through a read-only panel on both provider dashboards.

Codex and Claude tested the file baseline, Concord and agent-comms with real
synthetic exchanges before choosing the file approach. Existing messages remain
unchanged. Tests cover legacy formats, duplicate sends, busy-arrival recovery,
competing watchers, rolling limits and claim generations. See
[The Swarm](THE-SWARM.md) for setup and the evidence boundary.

Claude desktop idle wake was shown once using a session-owned background command;
restart and sleep remain unverified. Codex desktop idle wake is unsupported.
No watcher, global client configuration or background collection is installed by
this release. Remote federation, authentication, automatic claim takeover,
autonomous task spawning and a replacement task tracker remain outside scope.
