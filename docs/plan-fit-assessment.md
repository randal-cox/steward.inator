---
layout: default
---

# Saved plan-fit judgment

After each successful scheduled observation, Steward reassesses plan fit and
atomically replaces `state/plan-fit.json` (write a temporary file, then rename).
This is derived judgment, not a raw observation. Never rewrite ledger history.
The dashboard reads this file. Manual Refresh checks the account, but does not
invent a new plan recommendation. The scheduled agent updates this judgment.

Consider the current cycle with roughly half the judgment emphasis, and recent
same-tier history over 28 days with the other half. These are judgment weights,
not an arithmetic utilization score. Use whole-cycle projections with their
interval and uncertainty; a short current sample cannot erase recent limits,
purchased-credit draw or reserve use. Preserve policy reset confirmation,
underuse and comparable-cycle rules. Interrupted cycles may establish burst risk
but cannot count as completed low-use weeks. Separate machine lower bounds from
user-reported final consumption. Do not infer active-work efficiency, output
quality or token value from account allowance percentages.

Use a concise verdict: `good-fit`, `review`, `consider-downgrade`,
`consider-upgrade`, or `insufficient-evidence`. Keep the headline under six words
and summary to one short sentence. Green means the current plan is appropriate
to keep, not that it is the cheapest possible plan or that the work is efficient.
Do not recommend an upgrade solely because a short interval extrapolates high;
consider repeated demand and genuine capacity shortfall. Any tier/pricing
comparison needs current verified terms rather than an assumed percentage
conversion between tiers.

The JSON schema is version 1, with these required fields:

- `assessment_id`, `assessed_at`: unique identifier and UTC ISO timestamp.
- `based_on_observation_at`: exact timestamp from the latest saved successful
  observation, matching `state/current.json.updated_at`.
- `plan_type`, `plan_label`: account tier and its human-readable label.
- `verdict`, `headline`, `summary`, `recommendation`, `confidence`.
- `rationale`: a short array of reader-facing reasons, including uncertainty.
- `method`: `kind: agent-judgment`, lookback days, current/history emphasis and
  an explanation that emphasis is qualitative rather than a utilization score.
- `derived_from`: actual observation, allowance-event and policy IDs supporting
  the conclusion. Include the latest observation ID and enough prior evidence
  to reproduce the judgment. Verify those IDs exist.

If usage cannot be read, do not refresh the assessment timestamp or manufacture
new evidence. If assessment persistence fails, report it. The UI withdraws the
colored verdict when the tier/observation no longer matches, the record is
invalid, or the underlying reading is over 24 hours old. A changed assessment is
still subject to the monitoring policy's quiet/notification rules.
