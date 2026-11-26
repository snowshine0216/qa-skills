# Spec: qa-test-plan / qa-test-run Jira handoff (V1)

Status: approved by owner choices 2026-11-26.
Owner decisions 2026-11-26: the "frozen" upload happens at the skeleton stop (step 9); the second upload happens at
the final `Status: approved`; each upload is one zip.

## Objective

1. **qa-test-plan, skeleton stop.** When the skeleton and briefing are ready for owner review, zip the feature folder,
   attach it to the feature's Jira issue, and comment on that issue with the QA owner mentioned.
2. **qa-test-plan, approved.** When the owner sets `Status: approved`, zip the folder again, attach it, and comment.
3. **qa-test-run, start.** Once an approved plan passes the step 1 gates, move the issue to `Validation In Progress`
   and comment with the QA owner mentioned about the status change.
4. **qa-test-run, finish.** When the run is finished, ask the user whether to attach the run folder. Only on a yes,
   zip the run folder and attach it.

## Assumptions

1. The Jira key is the plan header's `Jira:` key, else the feature folder's base key (`BCIN-1140-web` → `BCIN-1140`).
2. QA owner = the issue's `QA Owner` user field, `customfield_10520` on StrategyAgile (`JIRA_QA_OWNER_FIELD`
   overrides). When it is empty, the comment is posted without a mention and the CLI says so.
3. Every Jira call goes through `skills/jira-cli/scripts/` (repo rule): `jira-run.sh issue view --raw`,
   `attach-jira.sh`, and two new wrappers: `comment-jira.sh` (REST POST with an ADF body, because
   `jira issue comment add` is plain text and drops mentions) and `transition-jira.sh` (picks the transition by its
   destination status: StrategyAgile Feature transitions are named `1`..`6`, so `jira issue move` cannot reach
   `Validation In Progress`; found in the 2026-11-26 live check on SANDBOX-424). ADF comes from `lib/jira/adf.mjs`.
4. Packages are written beside the data they package and never inside it:
   - plan: `<feature-dir>/jira/<KEY>-qa-plan-<event>-<YYYYMMDD-HHMM>.zip`;
   - run: `output/qa-test-run/<folder>/jira/<KEY>-qa-run-<RUN_ID>.zip` (outside `runs/`, so `validate-run` is
     untouched).
   Both leave out `jira/`, `receipts/` and `trace.jsonl` (session bookkeeping, so a stamp never changes a package),
   dotfiles and `.env` files; a run also leaves out `node_modules/` and `capture/` (raw network logs hold auth
   tokens). A package with a file that looks like a secret, or over 100 MB, is refused and nothing is sent.
5. Each package directory keeps `uploads.jsonl` (`event`, `digest`, `file`, `at`). The same event with the same
   content digest is not uploaded twice; a changed folder is, under a time-stamped name. A failed comment is
   retried alone. `start` records `start:<RUN_ID>` there too, so a resumed run never re-comments and a lost
   comment after a successful move is retried.
6. A Jira failure never blocks planning or testing: the CLI exits 1 with a one-line reason, and the skill records it
   and continues.
7. `--dry-run` prints the planned actions and makes no Jira call and writes nothing.

## Commands

```bash
node skills/qa-test-plan/scripts/jira-update.mjs <feature-dir> --event frozen|approved [--dry-run]
node skills/qa-test-run/scripts/jira-update.mjs start <runDir> [--dry-run]
node skills/qa-test-run/scripts/jira-update.mjs upload <runDir> [--dry-run]
```

Gates (refuse with exit 2, nothing sent): `frozen` needs `Status: skeleton`, `briefing.md` and `draft.frozen.md`;
`approved` needs `Status: approved`; `start` and `upload` need the run's plan at `Status: approved`; `upload` also
needs `Run state: finished`. `start` leaves an issue already `Validation In Progress` (without this run's record) or
closed (Done, Validated, Rejected, Closed) alone.

## Out of scope

- A comment for the run upload (not asked for).
- Editing the QA owner or any other field; transitions other than `Validation In Progress`.

## Verification

- Unit tests for the pure parts (names, ADF bodies, owner lookup, package entries, ledger dedupe).
- Orchestration tests with an injected Jira runner; CLI smoke tests in `--dry-run`.
- `bash skills/jira-cli/tests/comment-jira.sh` with a fake curl (token only on stdin).

## Live check (2026-11-26, SANDBOX-424, a throwaway Feature with the tester as QA Owner)

- `frozen`: attached `SANDBOX-424-qa-plan-frozen-*.zip`, comment with a real mention; a re-run was `unchanged`.
- `approved` before approval: refused (exit 2); after `Status: approved`: attached and commented.
- `start`: first attempt failed on `jira issue move` (numbered transitions); after `transition-jira.sh`, moved
  To Do → Validation In Progress with a mention; a second `start` was `unchanged`.
- `upload`: refused while running; after `finished`, attached the run zip with `capture/` left out; a re-run was
  `unchanged`. Read back: 3 attachments, 3 comments, status Validation In Progress.

