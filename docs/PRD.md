---
layout: default
---

# steward.inator — product requirements and implementation lessons

Status: version 0.3.0, The Swarm. Codex and Claude share the dashboard and local project/thread messaging. The Codex workstation implementation supplied the original reference; installation remains local and provider-specific.

## 1. Purpose and audience

Steward helps an individual doing intensive AI-assisted project work answer four questions:

1. How much ordinary capacity remains, and how constrained is the rest of this cycle?
2. Which projects account for the biggest estimated use, and how does that change across cycles?
3. How much activity is happening, at what times, and does it overlap protected personal time?
4. Which long conversations need attention before continuity becomes difficult?

The product supports deliberate choices. It does not maximize token consumption for its own sake, measure human productivity, infer the quality of an answer from token volume, or autonomously purchase credits/change plans.

## 2. The central separation

There are three systems, with different authority:

- **Evidence collection:** one account reading or one bounded local scan, with source and timestamp. It records what was actually available.
- **Deterministic derivation:** deltas, per-cycle aggregation, context percentages, availability, caches and visualizations.
- **Agent judgment:** an occasional saved assessment of plan fit, anomalies, burst risk and recommendations.

A dashboard Refresh operates on the second layer and reloads saved outputs from the other two. It never silently turns a button press into an expensive agent analysis or a fresh account polling loop.

## 3. Evidence and continuity requirements

Maintain separate append-only ledgers for observations, inferred events and interpretation policy. Record UTC timestamps and a separate display timezone. Unknown is `null`, not zero. Preserve conflicting sources and lower bounds.

Derived state can be replaced atomically, but it names its exact input record IDs. A chat transcript is conversational context, not the sole durable record or an independently continuous person. Reboots, compaction and thread changes must not erase the monitoring history.

A reset is not established by a solitary surprising percentage. Confirm using repeated consistent readings across a normal interval, corroborating account evidence, or subsequent consumption under the same new baseline. Classify user-redeemed reserves separately from scheduled and automatic early refills. Never count an interrupted cycle as a completed low-use week.

## 4. Refills and urgency

Show remaining allowance together with relative daily availability:

`availability % = (remaining % / days to scheduled reset) / (100 / cycle days) × 100`

For a seven-day cycle, 18% remaining over four days means 4.5% per day, against a cycle-average 14.29% per day: 31.5% availability. The same 18% five minutes before reset is surplus capacity. This is a planning ratio, not a daily provider limit or a workload forecast.

Use the last checked balance and current time. Show the balance age. Update the ratio each minute. Withdraw it if evidence is stale, the boundary is invalid/unconfirmed, or the reset time passes. Passing the clock boundary cannot confirm a refill. Exclude purchased credits and reserve resets from ordinary availability.

Initial display bands are UX policy: below 50% critical; 50–80% constrained; 80–125% balanced; 125–200% surplus; above 200% substantial surplus. They are adjustable, not calibrated probabilities. Surplus should not be presented as impending exhaustion or a command to do unnecessary work.

Refill efficiency is allowance consumed before replacement. Preserve exact exhaustion readings and distinguish last-known lower bounds. A dot's issue date and its eventual consumption refer to different times: the hover must make the period clear. Early refills are welcome but unreliable planning inputs.

Keep the overall plan-fit assessment separate. Emphasize the current cycle roughly half and recent comparable same-tier history roughly half, qualitatively. A brief burst alone does not establish a permanent upgrade need. Quiet weeks interrupted by early refills do not establish downgrade evidence.

## 5. Project attribution

Read local cumulative token counters across main threads and subagents. Compute increments, skip unchanged snapshots, handle counter restarts, deduplicate copied counter events and do not count inherited history twice. Establish an earlier baseline before charging an in-window cumulative total.

Keep fresh input, cached input and output separate. Reasoning output is a subset of output when the provider reports it that way; do not add it twice. Provider-specific field meanings must be documented and tested before using a common model.

Rank projects by a dated model-rate estimate, not raw input volume. Unknown models remain unpriced; do not assign them a made-up zero rate or imply the priced-share denominator covers everything. Free safety reviews are excluded where the provider documents that treatment. The current reference rate table is a dated comparison, not a historical bill.

Subscription price is not a token wallet. A standard-rate credit equivalent can reveal rough placement without proving actual allowance shares. Speed, product/tool charging, remote work and other devices can change the picture. Computer-control token markers do not recover time-billed sessions.

A per-refill selector defaults to the accepted current cycle. Closed periods end at the next confirmed actual refill, including early replacements. A top-five chart ranks the visible date range dynamically, adds Other, exposes its major contributors and opens the corresponding table when clicked. Identity aliases across renamed projects should become explicit configuration, not silently merge unrelated work.

## 6. Conversation and project metrics

Show a sortable, content-sized table with rank, project, human words, assistant words, main-thread count, folder size, authored-source size and active days. Allow horizontal scrolling and wrapping headings.

Words are a volume proxy, not effort. Imported specifications can dominate human word counts. Main threads and subagents are different entities. Folder size includes dependencies and generated assets; authored-source size intentionally excludes common build/vendor outputs. Report incomplete filesystem scans and stale size measurements.

## 7. Time engagement

Aggregate human-message timestamps across the configured scope. Use local calendar days, newest first. Global range choices apply; do not show empty months before available history. Preserve zero-activity days inside known coverage.

Estimate daily activity hours by counting each occupied 15-minute interval once and dividing by four. This fixed resolution is independent of heatmap bin size. The proxy can overcount a short message and miss reading, meetings, other tools and work away from the computer. It is neither a timesheet nor measured active-work duration.

Show a 14-completed-day moving average, keeping today's partial total out of that average. Do not invent missing pre-coverage days. Use matching weekend cues on rows and the hours chart. Offer a family-time overlay and persist the user's selected times.

The preferred disclosure order is estimated hours, daily hourly profile, then daily grid. Context health is the last major section, after the more actionable project and capacity views.

## 8. Context health and user-mediated actions

Read the newest valid context measurement, with source freshness and unknown states. Context occupancy is not cumulative billed tokens. Compaction may invalidate a pre-compaction reading until a fresh measurement arrives; never retain a high old value as if it were current.

Offer mutually exclusive Compact and Checkpoint/new-thread choices, optional extra instructions, and one Copy instructions and open chat action. The user pastes and sends. Do not represent copied text as an executed compact command, automatically submit messages, or open application deep links as blank dashboard tabs.

## 9. Interface requirements

- Sticky masthead with a compact global range control, Refresh, Settings and PDF export.
- Settings in a movable/resizable dialog with a blurred backdrop and detached drafts; Save right of Cancel.
- Separate disclosures for refill charts and project reports; persist preferences without one panel overwriting another.
- Muted section icons; project-owned canonical identity images; meaningful attention icons.
- Filled status badges: white on red for critical, dark on amber for caution, white on green for balanced, with text and icons carrying meaning too.
- Reader-facing copy must explain a decision or state. Remove maintenance narration and repetitive caveats; keep detailed methods in documentation.
- Export the current dashboard as if all disclosures were open, restoring screen state afterward. No separately invented analytical PDF.

## 10. Performance and privacy

Cache expensive history scans, folder sizes and closed-cycle reports. Precompute missing cycles in one scan; refresh the current cycle separately. Serve existing snapshots immediately while a worker updates them. Bound reads, concurrency and execution time. State completion should mean durable persistence, not just a successful read.

Bind locally. Do not expose raw transcripts or credentials through the dashboard. Parse only metadata needed for each calculation; avoid reading conversation prose for token accounting. Keep private state, screenshots, caches, account IDs and real examples out of public history. A fresh public export is safer than deleting private files in the latest commit while leaving them in prior commits.

## 11. Implementation stages and acceptance

| Stage | Deliverable | Acceptance |
|---|---|---|
| Reference/library | Source, calculations, fixtures and synthetic demo | Tests pass without a signed-in account; demo touches no private histories |
| Provider integration | Bounded reader and normalized records | Known missing fields, reset semantics, cumulative counters and coverage tested |
| Local product | Correctly scoped dashboard and persisted caches | New install, restart, changed histories, empty data and partial failure checked |
| Activation | User-approved collection/schedule | One read per check, append/atomic persistence verified, quiet notifications verified |

Claude readiness is a plan and a tested reference normalizer in this release, not a claim that those later stages are complete. The short path is to reuse the view/derivation layer and implement one small Claude-specific boundary before adding new infrastructure.

## 12. Lessons worth preserving

The most useful changes made distinctions visible: allowance remaining versus future daily capacity; relative project share versus absolute cycle size; a saved judgment versus a Refresh; cumulative counters versus true increments; paid work status versus actual workload; a surprise refill versus a dependable entitlement.

Make uncertainty usable. A clear lower bound, missing-field state or stale timestamp usually serves the human better than an elaborate score built from assumptions. Outside reviewers and an account-spend postmortem can challenge the initial narrative about which project was expensive.
