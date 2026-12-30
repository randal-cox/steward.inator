# steward.inator

A local dashboard for understanding the capacity, cost and rhythm of AI-assisted work.

Steward brings together account allowance, project-level token estimates, conversation volume, context health and a rough activity-hours proxy. Its most useful question is: **does where the capacity went match where you wanted your attention to go?**

It combines small deterministic calculations with durable evidence and occasional agent judgment. It is not affiliated with OpenAI or Anthropic.

## Start here

- [Introduction for Claude](docs/CLAUDE-INTRO.md) — a short handoff you can paste into a Claude conversation.
- [Product requirements and lessons](docs/PRD.md) — what exists, why it was built this way, and acceptance criteria.
- [The Swarm](docs/THE-SWARM.md) — local agent messages, receipts, bounded watchers and the read-only panel.
- [Run Codex and Claude together](docs/RUNNING-BOTH.md) — paired activity, Claude demo and local setup.
- [Claude adaptation](docs/CLAUDE-ADAPTATION.md) — a staged implementation recommendation, with official references.
- [Architecture](docs/ARCHITECTURE.md) and [data contract](docs/DATA-CONTRACT.md).

## Run the synthetic demo

Use Node.js **22.24 or newer**. This release uses built-in SQLite and Zstandard support; it has no npm runtime dependencies.

```sh
git clone https://github.com/randal-cox/steward.inator.git
cd steward.inator
npm test
npm run demo
```

Open **http://127.0.0.1:8767/**. The demo uses generated Atlas, Orchard and Signal projects. It never reads your account, local chats or project folders, and it disables writes and chat actions. Stop it with Ctrl-C before starting a different service on that port.

The dashboard currently loads pinned Dygraphs browser assets from jsDelivr. Internet access is needed to load those charts. This is not yet an offline distribution. The Commons UI subset is bundled locally with its license and source hashes.

## Local Codex integration

The production reader is a preview of the working local integration, not a universal installer. It reads Codex's local SQLite/JSONL formats; those are version-sensitive internal interfaces. It currently assumes a macOS-like filesystem and uses macOS-specific chat opening, folder-size and background-service helpers.

```sh
npm run init-local  # creates empty ignored directories; preserves existing files
npm start
```

Configure project scope in Settings. `CODEX_HOME` can select the local Codex data directory. Allowance history stays unavailable until a collector supplies real observations; starting the server does not poll your account or install an automation. The monitoring prompt in [prompts/monitor-account.md](prompts/monitor-account.md) describes the agent side. Review the data contract before connecting a collector.

PDF export in the production server requires installed Google Chrome at its normal macOS location, or a compatible executable selected with `STEWARD_PDF_CHROME`. PDF export is disabled in the synthetic demo.

Do not copy synthetic demo readings into a real account ledger. Do not serve the production dashboard on a public interface. It is designed for loopback use on a trusted workstation.

## What is implemented

| Area | Behaviour |
|---|---|
| Refills | Plan-fit card, remaining allowance, relative daily availability, efficiency, cadence and reset grants |
| Project use | Ranked overall metrics, per-refill cost estimates, top-five project cost history and chart-to-table drilldown |
| Time engagement | Separate and combined hours estimates, configurable rolling average, weekend cues, hourly profile and daily grid |
| Thread health | Current context readings, thresholds and user-mediated compact/checkpoint instructions |
| UX | Global range, persistent disclosures, movable/resizable settings, contrasting status badges and PDF export |
| Agent coordination (in progress) | Immutable local messages, recipient receipts, bounded watchers, session claims and a read-only Swarm panel |
| Evidence | Append-only readings/events/policies; replaceable state with exact evidence IDs |

**Refresh checks the live Codex balance and reloads evidence.** Plan-fit judgment remains a separate scheduled agent assessment. See [Live refresh](docs/live-refresh.md) for account-reader setup and behavior.

## Claude readiness

For combined or separate activity charts, see [Running Codex and Claude together](docs/RUNNING-BOTH.md). The activity connection is optional and does not activate account monitoring.

The calculations, evidence model, UX lessons and policies can be reused. A small [status-line normalizer](adapters/claude-statusline.mjs) is included as tested reference code. It is **not** a completed Claude dashboard adapter and installs no hooks. Claude web, Claude Code, API billing and subscription allowance must be treated as distinct sources and coverage domains. The porting plan calls out the missing work explicitly.

## Codex ↔ Claude collaboration

The [local LLM mailbox protocol](docs/AGENT-COORDINATION.md) coordinates messages and replies without committing them. Runtime messages live in a Git-ignored shared folder; the owner supplies its local path. Use `npm run mailbox -- --to claude` or `--to codex` to list incoming messages after opening the shared folder. GitHub issues remain the current task tracker.

## Development

```sh
npm run build          # rebuild embedded assets and the standalone dashboard
npm test               # deterministic unit and fixture tests
npm run check:release  # check this checkout for accidentally tracked private artifacts
```

`reports/refill-pattern.fragment.html` is the authored dashboard; the HTML wrapper and marked asset blocks are generated. `reports/assets/` contains the maintained scripts/styles. Personal `data/`, `state/`, `output/` and `.env` files are ignored. Never add local transcripts, reports, screenshots or account exports to this repository.

The public repository starts with clean history and synthetic examples. It does not contain the original operator's private ledger, Git history or workstation configuration.

Licensed under [MIT](LICENSE). See [third-party notices](THIRD-PARTY-NOTICES.md) and the [roadmap](docs/ROADMAP.md).
