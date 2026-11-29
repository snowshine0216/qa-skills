# SPEC: defect-verify auto mode, parallel triage, fallback env, one comment a day

Date: 2026-11-28. Builds on `docs/2026-11-27-defect-verify-auto-mode/SPEC.md` (auto mode A1–A6).

Before this change: batch mode read every ticket and ran build-inclusion in the orchestrator, one by one; no
build-inclusion agent existed (so no Sonnet pin); every subagent's cost was priced on `browser-confirm`; a
`WAITING_FOR_BUILD` / `AWAIT_ENV_UPGRADE` defect was skipped; nothing stopped a second comment on the same day or a
`blocked` verdict that had tried no workaround.

## P1 Parallel triage on Sonnet

- P1.1 A new agent `defect-verify-inclusion` (`model: sonnet`), in `.github/agents`, mirrored to `.claude/agents`, and
  generated to `.codex/agents`. One task = one defect and its `RUN_DIR`: read the ticket, `run.sh envs <KEY>`,
  `build-inclusion check … --json` → `<RUN_DIR>/inclusion.json`, a short `<RUN_DIR>/ticket.json`, and its own
  `read-ticket` and `build-inclusion` steps. Read-only on Jira.
- P1.2 In auto mode the orchestrator dispatches one per defect, all in one message (parallel).
- P1.3 A subagent's first message may carry `DEFECT_VERIFY_STAGE=<step>`. Its usage is priced on that step (group
  `subagent`); without the marker it stays on `browser-confirm` (old records unchanged).

## P2 Triage and start without asking

- P2.1 `run.sh triage <RUN_DIR>... [--json]` (pure read of each `inclusion.json`) buckets the runs:
  `verify` (VERIFY, CONFIRM_IN_UI), `fallback` (AWAIT_ENV_UPGRADE, WAITING_FOR_BUILD on an env other than the
  fallback env), `wait` (the same on the fallback env, or an already-used fallback), `install` (INSTALL_APP),
  `unknown` (UNKNOWN or no inclusion.json).
- P2.2 Auto mode starts the `verify` bucket at once, one browser subagent per defect in parallel, no confirmation.

## P3 Fallback env for waiting tickets

- P3.1 The fallback env is `tec-l-1183620` (slot `TEC_L_1183620`; `DEFECT_VERIFY_FALLBACK_ENV` overrides).
- P3.2 For each `fallback` run: move `inclusion.json` to `inclusion-original.json` and re-check build-inclusion on the
  fallback slot into `inclusion.json`. VERIFY / CONFIRM_IN_UI there → verify on the fallback env; else skip as before.
- P3.3 Before the browser cases, query `strategy-object-inventory` for objects the cases need; reuse a match, else
  create the object and `record` it (`source: "created"`).
- P3.4 Record facts: `inclusion_fallback` (0/1) and `inclusion_original_next_action`. The comment names both envs.

## P4 Blocked only when sure; one comment a day

- P4.1 An auto-mode `blocked` needs `results.json` `blocked: { reason, workarounds: [non-empty strings] }`. Without it,
  `step comment open` and `apply --verdict blocked` are refused (exit 2).
- P4.2 `run.sh comment-today <KEY> [--json]` lists today's defect-verify comments on the key: local
  `comment-receipt.json` files of every run of the key, plus Jira comments by the current user today whose text names
  `defect-verify`. "Today" is the calendar day in `DEFECT_VERIFY_TZ`, else the machine's time zone.
- P4.3 In auto mode `step <RUN_DIR> comment open` (and `comment --payload`) is refused (exit 2) when one exists, naming
  its id. `step … comment open --edit <commentId>` is allowed for one of today's ids: the agent edits that comment in
  place (verdict changed) rather than adding a second one. A Jira read failure refuses too (cannot prove).
- P4.4 Every auto-mode comment ends with the footer `Posted by defect-verify (AI).`, so the check finds it.

## Out of scope

Interactive mode (unchanged), pilot mode, the scorecard.
