# Running Codex and Claude together

The estimated-hours chart offers **Codex**, **Claude**, **Both**, and **Combined** when both
activity sources are connected. It remembers your selection. A single-provider
installation keeps its existing chart without an extra switch.

## Connect the activity sources

In one installation, the Codex dashboard discovers a peer snapshot at
`state/provider-activity/claude.json`. It also supports the Claude adapter's
version-1 derived archive at `state/claude/history.json` and reported cloud
activity at `data/claude/cloud-usage.jsonl`. This reads cached timestamps; it
does not poll accounts, start a background job, or copy source conversations.

For separate installations or worktrees, point both servers' `STEWARD_ACTIVITY_DIR`
at one shared local folder and restart them. Refresh each dashboard to publish
that provider's activity. Refresh in one app does not remotely refresh the other.

An existing Claude adapter can instead be connected by placing `sources.json`
in that folder:

```json
{
  "claude": {
    "archive": "/path/to/claude-steward/state/claude/history.json",
    "cloudReports": "/path/to/claude-steward/data/claude/cloud-usage.jsonl"
  }
}
```

This leaves the Claude ledgers in place. A valid peer snapshot takes precedence
over the archive. Keep the exchange and its local configuration outside Git;
`state/` is ignored by default. Only pair installations you intend to share with.

Provider authors can import `createActivityExchange` from
`bin/provider-activity.mjs`, create it with their provider name and shared folder,
and call it after collecting engagement. Supply the returned `activityHours`
in the dashboard response. The exchange contains only occupied 15-minute bins,
timezone, collection time and coverage—not messages, titles, project paths or
account balances.

## Read the hours chart

**Both** shows the two provider lines, their combined total and a rolling average
for each. **Combined** shows only the total and its average. Each occupied
15-minute interval contributes a quarter hour. The combined total unions the
bins first, so simultaneous activity counts once. Adding the separate provider
totals can therefore exceed the combined result.

For the combined total and its rolling average, missing provider days contribute
zero, so earlier activity remains visible on either dashboard. Each separate provider line keeps
its missing dates as gaps. This is a chart presentation rule; source snapshots still
retain missing values rather than recording fabricated zero observations.
A sync notice appears when the other snapshot is over 24 hours old. The archive
compatibility reader marks coverage partial because retained history and cloud
reports may leave gaps. It unions reported cloud intervals so a later partial
report cannot erase earlier recorded activity.

These are activity estimates, not a timesheet. Codex follows the dashboard's
tracked-project scope; archive compatibility includes the human activity retained
by the Claude adapter. Work in meetings or other tools is outside these records.

## Choose the trend window

The hours chart defaults to a 60-day average. Its Average selector offers 14, 30
and 60 days, or Custom for 2–365 days. The setting is remembered and applies to
each displayed provider and combined series. It is independent of the global
time range, and uses earlier loaded days when available. Today is excluded from
the averaging window. If there is not enough retained history, choose a shorter
window; the chart does not invent activity before the available records.

## Refill forecasts

The shared **Estimated run-out** card uses `bin/allowance-forecast.mjs`.
It compares readings within one accepted allowance cycle, using a known zero
baseline only when the provider confirms it. Its main interval spans about a day
(or at least three hours in a younger cycle); a recent 1–6 hour interval is shown
separately in Details. Exact intervals accompany the result.

Backwards counters, unconfirmed cycles, due resets and stale balances withdraw
the forecast. Codex allows 24-hour-old balances for its twice-daily collector;
an hourly Claude collector can choose six hours. Account balances, capacity and
plan recommendations remain separate for each provider.
