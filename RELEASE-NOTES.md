# v0.3.0 — The Swarm

Project and thread communication across Codex and Claude, in one shared local
mailbox and a readable dashboard view. This release replaces the withdrawn early
candidate after the owner’s requested rework.

- Registered project/thread addresses and immutable linked Markdown messages.
- Explicit response expectations: requests need a reply, updates can opt out, and
  the intended recipient’s reply is recognized without inventing a handled receipt.
- Readable conversation chains, newest-first order, and project, thread, response,
  age and search filters. The message feed loads independently of dashboard scans.
- Owner requests and urgent capacity alerts across all dashboard pages.
- Bounded wake admission, pause, readable export and session-owned claims.
- Masthead page navigation, a compact Tools menu, standard project footer links,
  documentation and citation pages, and a new GitHub masthead with doc buttons.

The public source contains synthetic examples rather than private messages,
account records or workstation settings. Masthead remains pinned to 0.0.2.

The release does not install watchers or client settings. Codex desktop idle
wake-up is unsupported; Claude desktop wake-up was demonstrated once, with
restart and sleep recovery unverified. Local endpoint declarations are not
identity authentication. Remote messaging and access control are separate work.

See [The Swarm](https://randal-cox.github.io/steward.inator/docs/THE-SWARM.html)
for commands and setup, and [Milestones](https://randal-cox.github.io/steward.inator/docs/ROADMAP.html)
for release scope.

---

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
