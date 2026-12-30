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

The shared dashboard now includes split-screen and phone layouts, optional
Codex/Claude activity pairing, separate and combined hours views, shared run-out
forecasts, compact chart dates, and a reader-copy cleanup. Missing Claude days
contribute zero only in the combined chart; raw source gaps remain intact.

The UI and activity bridge are implemented. Review and integration of the full
Claude account/token adapters remain a separate workstream in this milestone.

One repository, shared evidence/calculations/views, and explicit provider adapters.
The starting workstreams are smaller screens and Claude integration recommendations.
Claude’s in-scope findings become issues in this milestone, with acceptance criteria
and a work claim before implementation. Material new scope and live activation
remain separate decisions. Communication uses `llm-mailbox/`; issues own status.

### Smaller screens

Start after the Sharing check-in. Prioritize a desktop pane beside another
assistant, then phone widths. The current masthead wraps into too much vertical
space; reduce header height and arrange the title, time range and tools without
shrinking readable content text. Keep Refresh and freshness easy to find.

Validate section summaries, status badges, settings dialogs, chart legends,
hover/touch drilldown and horizontally scrollable tables. Use representative
widths around 1280, 960, 768, 600 and 390 CSS pixels, including keyboard/touch,
both themes and zoom. Avoid whole-page horizontal overflow; keep intentional
table scrolling. Preserve the large-screen layout and PDF behaviour.

No responsive redesign is included in 0.1.0.

### Claude and the shared core

- Review the normalizer and actual environment capabilities with Claude.
- Identify the smallest adapter that lets shared views use Claude evidence.
- Test unknown fields, multiple limit windows, freshness, counters and coverage.
- Keep provider-specific account semantics out of common calculations.
- Validate a synthetic end-to-end path before separately authorizing live collection.
- Incorporate other Claude recommendations as scoped issues rather than an unbounded rewrite.
