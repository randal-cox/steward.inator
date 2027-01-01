---
layout: default
---

# Evidence contract

Local runtime paths are ignored by Git. Examples below are synthetic shapes, not a user's records.

## Observation ledger

`data/usage-observations.jsonl` is append-only. Required identity and provenance fields include `id`, `observed_at` (UTC), `source`, `evidence_status` and the plan/window identity. The existing Codex shape includes:

```json
{
  "id": "example-observation-1",
  "observed_at": "2030-01-01T12:00:00.000Z",
  "source": "example-provider",
  "evidence_status": "machine-observed",
  "plan_type": "example",
  "included_used_percent": 40,
  "included_remaining_percent": 60,
  "window_duration_minutes": 10080,
  "resets_at": "2030-01-05T12:00:00.000Z",
  "purchased_credit_balance": null,
  "purchased_credit_usd": null,
  "banked_full_resets": null
}
```

The production Codex reader supports its current single-primary-window account shape. A Claude integration needs a versioned multi-window extension with stable `provider`, `account_scope`, `window_id` and source freshness fields. Do not overload the existing fields with whichever Claude window happens to be most convenient.

Keep raw provider evidence locally when appropriate, but strip secrets and avoid requesting or recording credentials. Normalized adapters should retain only necessary metadata. If an observation is unreadable, record the failure separately and do not fabricate balances or refresh a judgment's evidence timestamp.

## Events and policies

`data/allowance-events.jsonl` records apparent/confirmed resets, tier changes, reserve grants/redemptions/expiry and source conflicts. It includes supporting observation IDs, time precision, event source and lower-bound flags. Confirmations append new records; they do not erase the apparent record.

`data/policy-events.jsonl` records interpretation changes and any provider credit-to-currency conversion. Never apply an OpenAI credit conversion to a different provider, or revise old observations after a conversion changes.

## Derived state

`state/current.json` records the accepted cycle, most recent balance and `derived_from` IDs. Pending evidence cannot silently replace an accepted baseline. `state/plan-fit.json` is agent judgment with schema version, observation timestamp, verdict, concise headline/summary, reasons, recommendation, confidence, uncertainty and an explicit method.

Use a temporary file and atomic rename for replacement. Verify persisted JSON and evidence IDs. If persistence fails, report that failure; do not claim the check is saved.

## Tokens and project identity

The token report's input includes cached input; cached tokens are subtracted to obtain fresh input. Output includes any reported reasoning subset. These are Codex adapter semantics and must be revalidated for Claude. Cumulative totals require deltas and reset handling; copied/forked counters require deduplication.

Project scope, stable identity, display name and historical aliases are different concepts. The current public UI keeps names separate; a future alias configuration must preserve the raw identity and explain any merged chart series.

## Icons

Commons uses `inator.json` → `controlRoom.icon` as a canonical pointer. Artwork remains in the owning project; `/project-icon.svg` can resolve to `public/project-icon.svg`. Existing local paths and root HTML favicons can be discovered. Steward supports bounded, contained, self-contained SVG/PNG display as images and caches by content hash. Missing/unsupported icons use a shared glyph.

## Local agent mailbox

The separately configured, ignored mailbox holds immutable Markdown messages,
per-recipient append-only receipt events, immutable wake reservations and
claim/release generations. These are coordination records, separate from account
usage evidence. Observer snapshots contain message metadata and claim state, not
message bodies, and write no receipts. Read, handled, waiting-on-human and
rate-limited are explicit recipient states. A wake reservation is not evidence
of a model turn, read or action. See [The Swarm](THE-SWARM.md) for the file format,
legacy timestamp fallbacks and client limits.
