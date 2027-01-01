---
layout: default
---

# Live account refresh

The Refresh button checks the signed-in Codex balance once, saves the observation,
and then returns refill charts from the saved state. Ordinary page loads and
background project/activity updates use saved account data. Plan-fit judgment
remains the scheduled Steward assessment; Refresh does not manufacture a new one.

The reader launches the installed Codex app-server over stdio, initializes it,
issues one `account/rateLimits/read`, and terminates. It creates no chats, sends no
model requests, redeems no reserves, and installs no daemon. It uses Codex’s own
sign-in. Set `STEWARD_CODEX_BIN` when Codex is not on PATH or in its standard macOS
app location. Requires a Codex version exposing that app-server method, including
reset-credit details. Account IDs must match the existing observation history.
Raw readings stay in the private ledger and are never returned to the dashboard.

Account checks time out after 20 seconds with no retry loop. Manual requests
coalesce with other manual checks, never silently join a saved-data-only refresh.
Activity collection runs concurrently; refill derivations wait for persistence.
Failures are visible in the dashboard and do not invent a new account reading.

Observations and events are append-only; current state is atomically replaced.
Refills stay provisional until monitoring-policy confirmation. The deterministic
normal-interval check conservatively requires eight hours since the first reading;
consumption after an observed zero can confirm earlier. Repeated button clicks alone
do not confirm refills. A provisional cadence point is orange and connected, and
its balance is drawn on its own reset anchor without overwriting the prior cycle.

Tests use synthetic account responses. The Claude account adapter is separate;
this change reads only Codex’s signed-in account.
