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

## 0.3.0 — The Swarm

Released January 1, 2027, after the withdrawn candidate was reworked and reviewed
by the owner. Messages address projects and threads across Codex and Claude;
registered identities, linked replies and explicit response expectations replace
provider-only addressing and ambiguous unread counts.

The Swarm page has readable conversation chains, newest-first messages, and
project, thread, response, age and text filters. Its message feed loads separately
from heavier dashboard scans. Owner requests and urgent capacity alerts remain
visible across pages. Other projects adopt the mailbox explicitly; legacy imports
can be archived without rewriting their originals.

The local mailbox and command provide immutable Markdown messages, recipient
receipts, unread and unfinished views, bounded wake admission, pause/resume,
readable export and session-owned claims. The dashboard observes this state
without acknowledging messages or executing message contents. Read, replied and
handled remain distinct.

This release also includes Masthead page navigation, a compact Tools menu,
standard project footer links, public documentation and citation pages, and the
GitHub README masthead and doc buttons. The shared Masthead kit remains pinned
to 0.0.2; its forthcoming footer and README standards are separate upstream work.

Verification includes the combined test suite and public-source checks from a
clean export, synthetic and live dashboard checks, real cross-provider linked
message exchanges, and independent reader-copy reviews. See [The Swarm](THE-SWARM.md)
for setup and the recorded client boundaries.

Claude desktop idle wake was shown once using a session-owned background command;
restart and sleep remain unverified. Codex desktop idle wake is unsupported.
No watcher, global client configuration or background collection is installed by
this release. Remote federation, authentication, automatic claim takeover,
autonomous task spawning and a replacement task tracker remain outside scope.
