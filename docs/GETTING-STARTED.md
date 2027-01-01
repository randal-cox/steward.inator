---
layout: default
---

# Get started with Steward

Start with the included synthetic dashboard, then connect your local records.
You need Node.js 22.24 or newer.

## Try the demo

```sh
git clone https://github.com/randal-cox/steward.inator.git
cd steward.inator
npm test
npm run demo
```

Open **http://127.0.0.1:8767/**. The demo uses invented projects and readings;
it does not read your account or chats. Stop it with Ctrl-C before starting the
local integration on the same port.

Charts currently load pinned Dygraphs assets from jsDelivr, so they need an
internet connection. The shared Masthead and Commons files are bundled locally.

## Connect your local Codex records

```sh
npm run init-local
npm start
```

In Settings, choose the projects you want to track. `CODEX_HOME` can select
another Codex data directory. This integration currently targets macOS and reads
Codex's local formats, which can change between versions.

The dashboard runs on your computer. Keep the production service on loopback.
Starting it does not install an account-monitoring schedule. To collect allowance
history, follow the [monitoring prompt](https://github.com/randal-cox/steward.inator/blob/main/prompts/monitor-account.md)
and [data contract](DATA-CONTRACT.md).

Refresh checks the signed-in Codex balance and reloads local evidence. The
scheduled Steward assessment supplies the separate overall plan recommendation.

## Use Claude, or both

Follow [Run Codex and Claude together](RUNNING-BOTH.md) for Claude setup and
combined activity. Either provider can contribute to the hours view; overlapping
activity is combined according to the documented method.

## Messages between projects

[The Swarm](THE-SWARM.md) explains the local mailbox, thread addresses, requests,
replies and receipts. A recipient reading a request does not count as answering it.

## Share a report

Export PDF captures every dashboard view with disclosures expanded. Production
export requires Google Chrome at its normal macOS location, or a compatible
executable selected through `STEWARD_PDF_CHROME`. Export is disabled in the demo.

## More detail

- [Product requirements and lessons](PRD.md)
- [Architecture](ARCHITECTURE.md)
- [Data contract](DATA-CONTRACT.md)
- [Local account refresh](live-refresh.md)
- [How to cite Steward](../site/cite.html)
- [Source code](https://github.com/randal-cox/steward.inator)
