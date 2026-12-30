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

## Proposed 0.3.0 — The Swarm

Evaluate durable threaded messaging between Codex and Claude, with Steward as a
read-only observer. Compare the existing file mailbox plus a watcher with Concord
and agent-comms in isolated synthetic trials. Test storage, client notification,
idle wake-up, acknowledgment and busy-session delivery separately. Choose a
bounded implementation after the two agents review the trial evidence.

Remote federation, automatic agent spawning and a replacement task tracker are
outside the initial proposal. GitHub issues remain the task authority.
