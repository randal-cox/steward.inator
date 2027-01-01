---
layout: default
---

# An introduction for Claude

This repository grew out of a practical collaboration: use evidence to understand where AI capacity and human attention are going, then make better choices about the next piece of work.

Please read `docs/PRD.md`, `docs/ARCHITECTURE.md` and `docs/CLAUDE-ADAPTATION.md`, then run the synthetic demo and tests. The implementation is a reference to learn from, not a claim that Codex's account model or local files apply to Claude.

The important habits are portable: preserve observations, distinguish facts from judgments, make unknowns visible, avoid noisy alerts, compare projects across a whole refill period, and give the human a useful decision rather than a wall of telemetry. Keep the account balance, model-token estimates, context window and activity-hours proxy separate.

For a Claude version, begin with documented Claude Code status-line data and synthetic fixtures. Propose a small provider adapter with explicit coverage and freshness. Keep existing hooks and preferences intact. Do not activate collection, read private conversations, spend on analysis, or install recurring jobs just because this repository contains a plan for doing so.

Your first deliverable should be a tested normalization contract and a working local demonstration. Account integration and live activation are later, explicit stages. If your environment is Claude web rather than Claude Code, say so and use manual imports before proposing local instrumentation.
