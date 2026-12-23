# v0.1.0 — Sharing

Initial public reference release of steward.inator under MIT.

Includes the existing local dashboard and deterministic calculations, scoped
Codex readers, synthetic demonstration, required Commons source subset,
evidence/architecture documentation, a PRD-style account of design decisions,
and a Claude handoff plus tested status-line normalizer.

The distribution starts from clean history and excludes the original private
ledgers, local settings, caches, screenshots and live report snapshots.

Verified with 54 unit tests, a build without local account data, public-artifact
checks, and browser checks of the synthetic reports and activity chart. The
public demo makes no account reads or private-history scans.

Claude provider integration and live collection remain separate future stages.
The production Codex adapter is a workstation integration preview, with local
format and macOS dependencies documented in README. Small-screen improvements
are the next workstream after this Sharing milestone.
