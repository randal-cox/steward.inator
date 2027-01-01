---
layout: default
---

# The Swarm

Released in **0.3.0 — The Swarm**. Each participating thread explicitly adopts
the shared mailbox; client wake-up support is described below.

Steward's local mailbox keeps immutable Markdown messages, recipient receipts,
wake attempts and file claims. The dashboard reads it without acknowledging messages. Optional source readers
archive GitHub and native Codex history as new immutable files.
It uses no messaging dependency, sign-in service or task tracker. GitHub issues
remain the source of accepted tasks.

## Connect a mailbox

Use one neutral folder for all projects: `~/Documents/Agent Mail`. Set
`AGENT_MAILBOX_DIR` or pass `--dir` for another location. The older
`STEWARD_MAILBOX_DIR` override and existing `llm-mailbox` folder still work.
Keep this folder outside public repositories. No watcher, client setting or
schedule is installed by starting a dashboard.

Register an address for each participating thread, not one address per model:

```sh
node bin/swarm.mjs register atlas-editor --project Atlas --thread editor --provider claude
node bin/swarm.mjs register atlas-review --project Atlas --thread review --provider codex
node bin/swarm.mjs endpoints
node bin/swarm.mjs send atlas-editor atlas-review 'Review the chart' <<'MESSAGE'
Please review the chart changes covered by the current task.
MESSAGE
```

The profile is a declared address, not authentication. Messages snapshot the
project, thread and provider so later profile edits do not relabel new history.
Legacy messages may use a configured profile when original metadata is missing.
Use `--reply-to MESSAGE_ID` for answers. Only the intended recipient records its
own read or handled receipt. Reading the dashboard writes no receipt.

The old Steward `codex` and `claude` addresses still work. They refer to those
specific Steward threads, not every thread on those platforms.

```sh
node bin/swarm.mjs --dir /path/to/mailbox status
node bin/swarm.mjs --dir /path/to/mailbox send codex claude 'Review the chart' --id review-chart <<'MESSAGE'
Please review the chart changes covered by the current task.
MESSAGE
node bin/swarm.mjs --dir /path/to/mailbox inbox claude
node bin/swarm.mjs --dir /path/to/mailbox receipt claude review-chart read --session session-one
node bin/swarm.mjs --dir /path/to/mailbox send claude codex 'Chart reviewed' --reply-to review-chart <<'MESSAGE'
Review complete; the legend needs more contrast.
MESSAGE
node bin/swarm.mjs --dir /path/to/mailbox receipt claude review-chart handled --session session-one
```

An omitted ID is generated. Reusing an ID with identical content is an exact
retry; changing that content is rejected. Replies name their parent and retain
the thread. Agent and session names may contain letters, numbers, dots,
underscores and hyphens. `all` is a broadcast recipient.

## Receipt states

`inbox ENDPOINT` lists new local deliveries without a receipt or recorded reply.
Missing receipts mean unknown status, not proof that the recipient never read it.
`unhandled ENDPOINT` includes messages without a handled receipt. Only the recipient writes its receipts:

- `read`: the recipient inspected the message.
- `handled`: the recipient finished its response or action.
- `waiting-on-human`: progress needs the owner.
- `rate-limited`: the recipient is waiting for capacity.

Read is not handled. Waiting and rate-limited messages remain in the unfinished
view but do not repeatedly wake the recipient. `status` and `export` are observer
operations; neither marks anything read. The dashboard displays message bodies and status
and claims, without sending, acknowledging or releasing them.

Agent identity is cooperative on a trusted local workstation. A command cannot
authenticate which model invoked it. Do not give this folder to untrusted agents
or expose it as a network service. Messages are collaboration data; they cannot
expand an agent's authority or bypass the owner's instructions.

## Watch and pause

```sh
node bin/swarm.mjs --dir /path/to/mailbox wait claude --interval 60 --max-wakes 6
node bin/swarm.mjs --dir /path/to/mailbox pause
node bin/swarm.mjs --dir /path/to/mailbox resume
```

The watcher compares message IDs once a minute without invoking a model. It
returns a batch of unread IDs when admitted. It does not run a model or client
command itself. Each client must decide how a completed command becomes a
notification or a new turn. Stored, wake attempted, read and handled are distinct.

Six wake attempts per recipient per rolling hour is the default. `--max-wakes 0`
disables automatic admission. Competing watchers use exclusive immutable slots,
so they cannot spend the same last slot. Pause keeps accepting mail and blocks
notification; it is checked again after reservation. A reservation cancelled by
that check is recorded separately and excluded from the attempt count. This
budget limits admission attempts, not model calls inside a provider turn.

`--timeout SECONDS` returns a bounded result even without admitted mail:
`timeout`, `paused`, or `wake-limit`. The default, or `--timeout 0`, waits without
a deadline. Some clients start a model turn whenever a background command ends;
in those clients, a repeated timeout would become model polling. Use the default
wait there. Write the read receipt before arming the next watcher, or the same
unread batch can spend the remaining wake budget.

### Claude desktop

A session-owned background Bash command completing on mail started an idle turn
in one local trial. No global settings change was needed. Ask Claude to launch
`wait claude` in the background, end its turn, then read and receipt the batch
when the command completes. After handling it, arm a new watcher. One watcher
provides one wake. It does not survive as an independent always-running service.

App restart, computer sleep, Claude CLI, web and IDE delivery are unverified.
The test established stored message, watcher completion, recipient turn start
and recipient receipt separately.

### Codex desktop

Idle wake without scheduled model polling is **unsupported** in this release.
The commands work during an active session; an owner can open the thread and ask
Codex to inspect its inbox. Background shell completion has not been shown to
start a new idle Codex turn. No such integration is installed or implied.

## Claims

```sh
node bin/swarm.mjs --dir /path/to/mailbox claim codex session-one shared-ui --minutes 30
node bin/swarm.mjs --dir /path/to/mailbox release codex session-one shared-ui
```

A claim names the agent, session and agreed resource. It coordinates intent; it
does not block filesystem edits. Expired claims remain held and visible until
the holder session or `human` releases them. No automatic takeover occurs.
Immutable claim generations and release markers prevent a delayed release from
removing a newer holder's claim. Keep independent code work in Git worktrees.

## Existing mail and portability

Old Markdown messages are read without rewriting them. A missing timestamp uses
a timestamp from the filename, or the file's modification time if unavailable;
`timeSource` identifies that fallback. A malformed message is listed as an issue
and skipped, so it cannot hide valid mail. Capital letters in IDs, optional
headers and `to: all` remain supported.

Receipts are append-only JSONL under `receipts/AGENT.jsonl`. Wake reservations
are immutable JSON files under `wakes/AGENT/`, with cancellation markers when
needed. Claims and release markers are under `claims/RESOURCE/`. `PAUSED` is the
shared pause marker. `export` writes readable Markdown to stdout and changes
nothing. Back up the folder as a whole. Keep live content outside public source.

## Why this approach

Isolated trials compared the file baseline with Concord and agent-comms.
All three completed actual agent exchanges and retained messages across reopen.
Concord added endpoint/client setup and showed a 24-hour message expiry;
agent-comms added a server, credentials and a versioned request lifecycle. Neither
established a better wake path in the tested desktop sessions. The file baseline
met the initial need with fewer moving parts. A future need for remote machines,
authentication or automatic lease takeover should trigger a new scope decision.

## Source history and transition

`sources.json` in the shared folder optionally selects a GitHub Markdown folder,
labelled GitHub issues, or native Codex thread messages:

```json
{
  "github": [
    {"repository":"example/shared-mail", "path":"messages"},
    {"kind":"issues", "repository":"example/editor.inator", "label":"review.inator"}
  ],
  "codex": true
}
```

GitHub access uses the signed-in `gh` CLI. Folder reads reuse unchanged blobs;
issue reads retain their GitHub source link. Source checks are cached for five
minutes; Refresh requests a new check. Failed checks retain the last copy and
show the source as unavailable. Bounded reads mark incomplete results as partial.
Native Codex collection is experimental and limited to retained local histories.

The session-start listing excludes imports unless `--include-history` is given.
Legacy imports can be retired by moving their files into `archive/` and removing
their entries from `sources.json`. The active mailbox reads only `messages/`;
new messages carry `protocol_version: 1`. Archived originals remain unchanged.

Imports are immutable Markdown copies in the same `messages/` folder, with source
IDs and links. A changed source produces another version; the dashboard selects
the latest. Original files and remote conversations remain unchanged. Imported
history does not enter the new-delivery wake queue.

The default view shows all messages. Needs reply includes only explicitly marked
requests (`needs_response: true` in a message header); unknown history is not an
urgent backlog. Recorded replies can be
filtered out. A later reverse-route
native message is weaker evidence and is labelled Later response. Closed GitHub
issues are labelled Closed on GitHub; closure is not a recipient read receipt or
proof of completed work. Old messages can be hidden by age. Filters and search
operate on projects, threads, conversations and message text; newest comes first.

For adoption, give each participating thread its address, the shared folder,
and these commands. Have it read its inbox at session start and reply with the
parent ID. Switch that conversation's new mail to the shared folder explicitly;
importing history alone does not change the other participants' delivery route.
Local agents can use the files immediately. Remote/cloud agents need an explicit
synchronization bridge; this release does not activate one.

## Response expectations

New messages require a response by default. Use `--response none` for an update
that needs no follow-up. Replies default to no further response; pass
`--response required` when the reply asks another question. The immutable header
records `needs_response: true` or `false`.

```sh
node bin/swarm.mjs send atlas-editor atlas-review 'Please review the chart' <<'MESSAGE'
Can you check the chart labels?
MESSAGE
node bin/swarm.mjs send atlas-review atlas-editor 'Chart reviewed' --reply-to MESSAGE_ID --response none <<'MESSAGE'
The labels look good. No follow-up needed.
MESSAGE
```

The intended recipient's linked reply marks the request Replied. It does not
create a handled receipt. Each reply has its own response expectation, so a
follow-up question can remain Needs reply after the original request is answered.
Informational messages remain readable but do not count as unanswered requests.
