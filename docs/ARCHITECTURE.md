---
layout: default
---

# Architecture and code map

## Flow

```mermaid
flowchart LR
  A[Account readings] --> L[Append-only ledgers]
  B[Local metadata and counters] --> C[Bounded readers and caches]
  L --> D[Deterministic derivation]
  C --> D
  L --> J[Occasional agent judgment]
  J --> S[Saved plan-fit JSON]
  D --> V[Loopback dashboard]
  S --> V
```

The server binds to `127.0.0.1:8767`. A sandboxed iframe hosts the dashboard. A narrow MessagePort bridge in its outer wrapper makes same-origin local requests. The production endpoints expose aggregate results and configuration, not a general filesystem reader. Chat navigation is routed through the local server rather than opening application schemes as browser tabs.

## Code map

| Files | Responsibility |
|---|---|
| `bin/steward-settings.mjs` | Validated configuration, Codex inventory, scope and thread selection |
| `bin/context-readings.mjs` | Newest usable context reading and compaction handling |
| `bin/activity-cache.mjs`, `bin/dashboard-data.mjs` | Timestamp aggregation, cached metadata and saved account calculations |
| `bin/refill-availability.mjs` | Tested relative daily-capacity calculation; same function embedded into the browser |
| `bin/conversation-volume.mjs` | Human/assistant word counts, main-thread grouping and duplicate handling |
| `bin/project-size.mjs`, `bin/project-metrics.mjs` | Bounded folder/source measurements and staleness |
| `bin/token-usage.mjs` | Counter deltas, cache/output separation, model buckets and multi-period scanning |
| `bin/token-cost.mjs` | Dated standard-rate comparison, explicit unpriced coverage |
| `bin/refill-token-report.mjs` | Confirmed periods, atomic report cache and cached timeline |
| `bin/precompute-refill-tokens.mjs` | Warm missing periods; run in a separate bounded worker |
| `bin/project-icons.mjs` | Project-owned icon discovery and content-hash encoding cache |
| `bin/thread-health-server.mjs` | Production loopback API and background cache refresh |
| `bin/demo-server.mjs`, `bin/demo-data.mjs` | Separate synthetic demonstration; no account/history access |
| `bin/dashboard-pdf.mjs` | Static dashboard capture via an isolated Chrome renderer |
| `bin/open-chat.mjs` | macOS Codex navigation, not message sending |
| `bin/prepare-dashboard-service.mjs` | Generate a local macOS LaunchAgent template; does not install it |
| `reports/refill-pattern.fragment.html` | Authored markup and inline chart/controller code |
| `reports/assets/*.js`, `*.css` | Settings, cards, PDF capture, project costs, icons and badge styles |
| `bin/sync-dashboard.mjs` | Build marked embedded blocks and the standalone wrapper |
| `vendor/` | Required Commons UI/discovery subset with upstream license and fingerprints |
| `adapters/claude-statusline.mjs` | Tested reference normalizer; not wired into production |

## Caches and failure boundaries

Activity caches contain event timestamps/hashes rather than prompt prose. File metadata invalidates changed scans; large work is bounded. Folder measurements have freshness and partial states. Closed refill reports are reused; a worker updates current reports every five minutes. A changed/late import can require deleting the relevant derived cache and rebuilding it.

The chart's top-five selection is calculated over the visible range. Other is the sum of the remaining priced project estimates, not unaccounted provider billing. The refill-period table remains available as a separate disclosure and a chart click selects it.

## Build boundary

`npm run build` reads the authored fragment, maintained assets and vendored Commons files. It embeds a neutral unavailable account state when no local ledger exists. Generated HTML is source-distributed for inspection, but personal live exports must not be committed. The public fragment starts with empty data arrays; actual content arrives through the loopback API.

The repository has no automatic account credential discovery, cloud deployment, purchasing, message submission or startup installation. Production account observations still require an integration appropriate to the assistant host. The browser is a view and local-control surface, not the owner of provider credentials.
