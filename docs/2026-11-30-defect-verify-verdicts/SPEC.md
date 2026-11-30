# SPEC: defect-verify verdict vocabulary, fallback toggle, not-testable, awaiting-owner

Date: 2026-11-30. Builds on `docs/2026-11-27-defect-verify-auto-mode/SPEC.md` and
`docs/2026-11-28-defect-verify-auto-parallel/SPEC.md`.

Before this change:
- The scorecard prints the raw record verdicts (`FIXED`, `NOT_FIXED`, `SKIPPED`, `BLOCKED`) with no legend, colour or
  count.
- Its "Next action" column is the build-inclusion `nextAction`, so a BLOCKED defect reads `VERIFY` there.
- An auto batch always falls back to tec-l-1183620.
- A defect the AI cannot test by nature is marked `blocked`, and every run retries it.
- A pass left open for its owner (auto-close off, 3.6.0) has no state of its own. It reads `pass · window-open`, the
  same as a pass that is already closed.

## Verdict vocabulary (one table, used by both skills)

| Record `agent_verdict` | Skill verdict | Jira label | Jira write | Meaning | Retried? |
|---|---|---|---|---|---|
| `FIXED` | `pass` | `ai-verify-pass` | comment + label (+ close if auto-close) | every case passed on an env that has the fix | no |
| `NOT_FIXED` | `failed` | `ai-verify-failed` | comment + label | the defect still reproduces | yes, on the next fix |
| `BLOCKED` | `blocked` | `ai-verify-blocked` | comment + label | **the check was attempted and could not run** (credentials, fixture, data, inclusion UNKNOWN) after the workarounds were tried | yes, once a person unblocks it |
| `NOT_TESTABLE` *(new)* | `not-testable` | `ai-verify-not-testable` *(new)* | comment + label | the AI can never verify it (native mobile, Workstation desktop, third-party tool, hardware, needs human judgement) | **no**: the queue hides it |
| `SKIPPED` | — | none | none | **not attempted**: the fix is not on the env yet (AWAIT_ENV_UPGRADE / WAITING_FOR_BUILD) | yes, automatically |
| `NO_ENV` *(V5)* | — | none | none | **not attempted**: no env with the ticket's repro host is configured (`QA_ENV_<SLOT>` keys) and the fallback is off | yes, once the env slot is configured |

Jira-settle states for a `pass` (scorecard, read from Jira status):

| Settle | When |
|---|---|
| `reopened` | pass label, reopened: checked first, whatever the status (a miss) |
| `awaiting-owner` *(new)* | pass label, status still Ready For Validation or Validation In Progress, any case (auto-close off) |
| `owner-rejected` *(new)* | pass label, status moved to a non-Done status (known category) other than those two |
| `window-open` / `held` | pass label, status Done (unchanged 30-day rules) |

## V1 Scorecard shows the vocabulary

- V1.1 The Latest-verdict column shows a coloured chip with words: Fixed (ok), Not fixed (fail), Blocked (block),
  Not AI-testable (muted), Skipped · fix not in env (pending). The Jira-settle column also uses chips. A legend under
  the table defines each verdict in one line, including the BLOCKED vs SKIPPED difference.
- V1.2 Above the table, a verdict mix strip counts the defects by latest verdict, with Awaiting owner as its own count.
- V1.3 Rename the column "Next action" to **Build inclusion**, which is what it holds. Add a **Next step** column
  derived from the verdict and settle: owner to close (awaiting-owner), re-verify on next fix (NOT_FIXED), unblock:
  <reason> (BLOCKED; the reason is the latest run's `context.blocked_reason`, from `results.json` `blocked.reason`
  cut to 80 characters, and plain "unblock" without one), re-check when <env> upgrades (SKIPPED), none (FIXED held,
  NOT_TESTABLE).
- V1.4 Jira reader: `ai-verify-not-testable` is a verify kind (`not-testable`) and is in `AI_LABELS`.
  `verifiedDefects` gains the two settle states above, using the stored `status` / `statusCategory`.
- V1.5 Metrics (METRICS-CATALOG updated to match):
  - `verify.decided` and `verify.fallback` leave `not-testable` out of their population, because it is out of the AI's
    scope.
  - New `verify.not-testable`: not-testable ÷ all verify labels (k/n, Wilson CI, lower is better).
  - `verify.precision` counts a pass as pending (no hit) while its settle is `awaiting-owner`, and as a miss on
    `owner-rejected`.
  - `verify.coverage` is unchanged: a not-testable label counts as covered.

## V2 Fallback env toggle (default off)

- V2.1 `DEFECT_VERIFY_FALLBACK=true` turns the tec-l-1183620 fallback on, and the default is off.
  `DEFECT_VERIFY_FALLBACK_ENV` still picks the env when it is on.
- V2.2 With the fallback off, `triage` puts AWAIT_ENV_UPGRADE / WAITING_FOR_BUILD in `wait`, never in `fallback`.
  Its JSON reports `fallbackEnabled`. The defect is SKIPPED: no comment, no label, and the next run re-checks it.
- V2.3 The inclusion agent's prompt carries `FALLBACK_SLOT=` only when the fallback is on; the orchestrator reads
  the toggle before dispatch with the read-only `run.sh fallback --json` (`{ enabled, slot }`, slot null when off). With it off, the agent
  never substitutes the slot, and an env that is not `ready` becomes `unknown` → BLOCKED only after the guard (P4.1).
- V2.4 The blocked guard's workaround list no longer requires "the fallback env" when the fallback is off.

## V3 Not-testable verdict (agent decides, terminal)

- V3.1 `apply --verdict not-testable` adds `ai-verify-not-testable` and never transitions the ticket.
- V3.2 `results.json` must carry `not_testable: { category, reason }`. `category` is one of `unsupported-surface`,
  `needs-hardware`, `needs-human-judgement`, `third-party`, `other`, and `reason` is not empty. Without it,
  `comment open` and `apply --verdict not-testable` are refused (exit 2), in the same way as the blocked guard.
- V3.3 In auto mode the comment greets and mentions the QA owner and says why the AI can't test it.
- V3.4 `list` (both queues) leaves out tickets labelled `ai-verify-not-testable`, so they are never retried.
- V3.5 The record verdict is `NOT_TESTABLE`, with `context.not_testable_category`. The trace expects the same stages
  as any other verdict, by mode: an auto-mode run has no `approve-cases` or `approve-verdict` (this applies to FIXED,
  NOT_FIXED and BLOCKED too); an interactive run has every stage. `browser-confirm` may be `skipped`.

## V4 Awaiting owner + Teams notice (toggle, default on)

- V4.1 An auto-mode pass that is not closed writes `apply.json` `outcome: applied` with `awaiting_owner: true`. The
  record's `context.awaiting_owner` is 1, and the scorecard shows Awaiting owner from Jira (V1.4), so an owner's close
  updates it on the next collect.
- V4.2 New verb `run.sh notify-owners <RUN_DIR>... [--dry-run]` builds one Teams card from the runs whose `apply.json`
  has `awaiting_owner`. The card holds one line per defect (key link, summary, owner name, env, build) and an
  "Open in Jira" action each. It posts through `lib/teams/client.mjs` to `TEAMS_WEBHOOK_URL`, and `--dry-run` prints
  the payload. The card is `lib/teams/templates/verify-awaiting-owner.mjs` (pure). Over the Teams payload limit
  (`MAX_PAYLOAD_BYTES`) the notice splits into several cards in order (`--dry-run` prints a JSON array); a defect too
  large even alone is not posted and records `notified: false`.
- V4.3 `DEFECT_VERIFY_TEAMS_NOTIFY` controls the notice: **off by default since 3.8.0**; only `true` turns it on. When it
  is on but there is no webhook, the verb prints a warning and exits 0. It never fails the run.
- V4.3a (3.8.0) An auto-mode pass whose assignee is on the auto-close list (xuyin's Jira account; override
  `DEFECT_VERIFY_AUTO_CLOSE_ASSIGNEES`) is closed by `apply` without `DEFECT_VERIFY_AUTO_CLOSE=true`, so it has no
  `awaiting_owner` and no card. An unreadable assignee leaves the pass open with a warning.
- V4.4 The owner is named in text. A real Teams @mention needs the owner's email, and Jira usually hides it, so there
  is a mention only when the `owner` verb returned an email.
- V4.5 Each notified run records `context.owner_notified` (0/1). Auto batch step 8 runs `notify-owners` once per
  batch, after `end`; it is the only batch call (the per-run call is for a single defect only). A run whose
  `notify.json` already has `notified: true` is skipped and reported as already notified (idempotent).
- Not in scope: Teams buttons that write back (needs a bot / Power Automate flow).

## V5 No ready env is NO_ENV (defect-verify 3.7.1)

- V5.1 With no `ready` env row and the fallback off, the inclusion agent writes `inclusion.json`
  `{"nextAction":"UNKNOWN","reason":"no ready env"}` (`NO_READY_ENV_REASON` in `taskMetrics.mjs`) and `ticket.json`
  `"slot": null`. A run with no verdict and that inclusion is recorded by `end` as `agent_verdict: NO_ENV` with
  `context.skip_reason: NO_ENV`, so its cost reaches the scorecard instead of being dropped. Before V5 it wrote no record.
- V5.2 No comment, no label, never `blocked`. The trace expects the same stages as SKIPPED (`read-ticket`,
  `build-inclusion`).
- V5.3 The scorecard shows the chip "No env · not configured" (pending tone), a legend line, its own mix count, and
  the Next step "configure the env slot" (with `: <slots>` when the record has `context.no_env_slots`).
- Not in scope: `context.no_env_slots` is not written yet; `end` does not read `ticket.json`.

## Acceptance

- Every new rule above has a failing test first (vitest, existing test folders).
- `bash skills/harness-scorecard/scripts/run.sh --self-test` and `npm test` pass.
- The dashboard Defect verify tab shows the chips, legend, mix strip and Next step, with Playwright desktop and mobile
  screenshots under `output/playwright/`.
- Both SKILL.md files and METRICS-CATALOG describe the new verdict, toggles and verb. defect-verify is bumped to 3.7.0.
