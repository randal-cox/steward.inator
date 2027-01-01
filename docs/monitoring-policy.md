---
layout: default
---

# Monitoring policy template

Customize provider semantics and thresholds before activating account collection.

Read account state once per scheduled check. Record source, observation time,
window duration/reset boundary, plan identity, and known balances or reserves.
Missing fields remain null. Do not add a retry loop around provider retries.

Keep wall-clock cycle pace, consecutive-observation burn and known active-work
bursts distinct. Sleep, travel and absence are not evidence of improved work
quality or efficiency.

A discontinuity is apparent until repeated consistent readings, independent
account corroboration, or subsequent consumption under a stable new baseline
confirm it. Preserve conflicts and old observations. Reserve redemption,
expiry and automatic replacement are different events. A clock crossing a
reset boundary is not confirmation.

Notify on material actionable capacity pressure, purchases/balance changes,
confirmed resets, meaningful conflicts, unreadable accounts or persistence
failure. Stay quiet for materially unchanged evidence. Do not recommend a plan
change on a short burst alone. Interrupted cycles are not completed low-use
weeks; a changed tier establishes a new comparison baseline.

The dashboard availability ratio is remaining daily capacity divided by the
cycle-average daily capacity. It is not a provider daily cap or a prediction.
The initial bands are below 50% critical, 50–80% limited, 80–125% balanced,
125–200% surplus and above 200% excess. Show balance age and withdraw the metric
when the source is stale or the reset boundary is invalid. Review these UX
thresholds with the owner before treating them as alert policy.

Save agent judgment separately from observations. Verify exact evidence IDs and
atomic persistence. New readings do not automatically authorize purchases,
reserve redemption, plan changes, messages or a new recurring schedule.
