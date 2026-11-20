# Spec: `actions` (automation-review, Phase 6: F3–F5)

Status: **draft, awaiting owner check-in** (written 2026-11-20). Module of [CAPABILITY-MAP.md](CAPABILITY-MAP.md)
(§9 "Dispatching Fix or Jira" moved into scope 2026-11-20). Depends on `review-contract`, `handoff`, `hand-check`
("F1" evidence), `outcomes`, `scheduler` ("F2").

## Objective

Every finding says whether it **needs a ticket** and whether it **needs a script fix**, and later **which ticket or PR
answered it**, in the run folder's own files, so the report shows it now and the scorecard can read it later. Two
unattended sessions act on it: **C** files an approved defect, **D** opens a draft PR for a script fix.

Owner decisions (2026-11-20): Jira = approve, then file; unattended fix = locator / interaction-step changes only, as a
**draft** PR; assertion, timeout, retry and skip changes stay proposals until the owner approves each; hand repro ends
conclusive with evidence (SPEC-hand-check "F1").

## F3: indicators and write-back

### Derived, never stored on the Decision

The Decision is immutable (first call = scored triage). Indicators are a pure view:

`actionsFor({ decision, hand, approvals, outcomes, results, profile }) → { ticket, fix }`, each `{ state, ref?, reason? }`.

| `ticket.state` | When |
|---|---|
| `not-needed` | class is not POSSIBLE PROD, or the hand verdict is PASS / FAIL SCRIPT |
| `pending-hand` | POSSIBLE PROD with no conclusive hand verdict yet |
| `awaiting-approval` | hand FAIL PRODUCT, no `Approval { for: 'jira' }` |
| `approved` | approval recorded, not filed yet (session C picks it up) |
| `filed` / `linked` | a `jira-linked` outcome: `ref` = the key (`linked` = an existing ticket found for the TC) |
| `failed` | the last filing attempt failed (`reason`); retried on the next fire |

| `fix.state` | When |
|---|---|
| `not-needed` | not SCRIPT and no hand FAIL SCRIPT; ENV and unresolved POSSIBLE PROD are never fix candidates (SPEC-handoff) |
| `held` | a candidate with `couldBeProduct: true` (the doubt goes to the owner, no unattended fix) |
| `needed` | SCRIPT with resolved spec, build and error, or a POSSIBLE PROD whose hand verdict is FAIL SCRIPT |
| `proposal-only` | session D found no change it may make unattended; the plan with its proposals is in the fix result |
| `draft-pr` | a `fix-opened` outcome: `ref` = the PR URL, with the count of proposals left for the owner |
| `failed` | the last fix attempt failed (`reason`) |
| `fixed` | reserved for the scorecard (`fix-green`: merged and green 14 days), later |

### Where it shows

- `review-summary.json`: `cases[].actions = { ticket, fix }` (additive field; the contract validator checks the enums).
- `report.html`: summary table gains an **Action** column after Hand check (`Class | Job | Test IDs | Hand check | Action | Notes`; the scorecard parser finds columns by header). The cell shows short labels (`ticket: awaiting approval`, `ticket: BCIN-1234`, `fix: draft PR #567`, `fix: held — doubt`); keys and PRs are links to the Jira / GitHub hosts only. Each card
gets an "Actions" row with the same values and the evidence path (`hand/<slug>/REPRO.md`).
- Every writer below re-renders the report (earlier version kept in `versions/`, as today).

### Facts, one writer each

- `jira-linked` (reserved kind, now written): `value { key, url, mode: 'filed' | 'linked-existing', approval, evidence: [paths] }`,
`source { kind: 'areview-file', ref: <session id> }`. Writer: `run.sh file` (F4).
- `fix-opened` (new kind): `value { pr, branch, repo: 'web-dossier', specs: [...], proposals: [{ kind, flag?, summary }], draft: true }`, `source { kind: 'areview-fix', ref: <session id> }`. Writer: `run.sh fix-record` (F5).
- Attempt results (success or failure, run-local): `handoff/<jira|fix>/<slug>.result.json`, written by the same two verbs.
Outcome events carry facts only; failures stay in the run folder.
- Indicators read outcomes by `caseKey`, so a later run that carries the same open call shows the same ticket / PR.

## F4: session C, approve then file

- **Approval:** `run.sh approve --run <dir> --case <id> --for jira --note "<owner words>"` (exists). A scorecard button is
later. No approval, no filing.
- **Ready** = `ticket.state = approved`, across this profile's runs of the last 30 days.
- **Trigger:** `scheduled.sh` runs session C after B, and on any hourly fire when `schedule due` reports ready cases
(new field `fileReady`), even when no review is due. Timeout 30 min.
- **Who writes what:** the session's agent writes the ticket text (repo rule: agents write documents) from the jira packet,
`hand/<slug>/REPRO.md` and the screenshots, into `handoff/jira/<slug>.ticket.json`
`{ summary, description, steps, expected, actual, environment }`. Then it runs the deterministic verb
`run.sh file --run <dir> --case <id>`, which:
  1. validates the ticket JSON (no placeholders, no password, no secrets);
  2. searches Jira for an open ticket naming the TC id (`skills/jira-cli/scripts/search-jira.sh`, JQL from the profile's

     project); found → records `linked-existing`, files nothing, writes nothing to that ticket;
  3. otherwise creates the ticket through the jira-cli wrappers with the profile's `handoff.jira` fields, attaches the

     screenshots, and records `filed`;
  4. appends `jira-linked`, writes the result file, re-renders.
- **Tools of session C:** `Read`, `Edit(<run>/handoff/jira/**)`, `Bash(run.sh file *)`, `Bash(run.sh status *)`. The agent never
calls jira-cli itself.
- **Never:** file without the approval; rewrite, transition or comment on an existing ticket; file a case whose hand verdict is
not FAIL PRODUCT.

## F5: session D, unattended script fix as a draft PR

- **Candidates:** `fix.state = needed`, newest first, capped by `handoff.fix.maxPerRun` (default 2). Profile
`handoff.fix.mode: 'unattended-draft'` enables it (`plan-only` stays the default; switching a profile is the owner's call).
- **Trigger:** after A (judge SCRIPT calls) and again after B (hand FAIL SCRIPT). Timeout 120 min. One fix at a time.
- **qa-wdio-fix-jobs unattended mode** (needs an ADR: the skill is `disable-model-invocation: true` and human-invoked today):
  - steps 1–2 (extract, diagnose, source inventory, reuse evidence) as today;
  - step 3 (plan halt): no human halt; the plan's authorization is limited to **locator and interaction-step changes**.
  Every assertion change and every change the safety scan would flag (`wait_or_sleep_added`, `timeout_increased`,
  `retry_added`, `test_skipped`, `product_code_touched`) goes into the plan as a proposal and is not implemented;
  - steps 4–5: `validate` and `scan` are mandatory; any scan flag on the candidate → no PR, `proposal-only`;
  - local headless run of the TCs (step 5 command) must pass before the PR (open point Q3);
  - a **draft** PR in web-dossier from a branch `areview/<profile>/<tc>` in a fresh web-dossier worktree; the PR body is the
  agent-written plan plus the proposals list;
  - then `run.sh fix-record --run <dir> --case <id> --pr <url> --plan <fix_plan.json>` checks the PR is a draft
  (`gh pr view --json isDraft`), appends `fix-opened`, writes the result file and re-renders.
- **Never:** merge, mark ready for review, or push to a protected branch; implement a proposal; fix ENV, held or unresolved
cases.

## Scheduler changes (SPEC-scheduler "F2" names them)

- `scheduled.sh`: A → (D if fix candidates) → B → (D for new hand FAIL SCRIPT) → (C if file-ready). Each session is its own
`claude -p` with its own allow-list from the profile (`schedule.tools.file`, `schedule.tools.fix`); same pinned model.
- `validateScheduleLine`: `session` ∈ `A | B | C | D | null`.
- Prompts: `skills/automation-review/scheduled/prompts/session-{c,d}.md`, exact commands, test-pinned like A and B.

## Open points for the owner

- **Q1 Jira fields:** project, issue type, components, labels, priority, assignee for filed defects (per profile).
  -  i think it needs to be confirmed with the owner itself, however, label must be ai-discovered. 
- **Q2 Existing ticket found:** link only (this draft), or also add a comment with the new evidence?
  - link + add a comment 
- **Q3 Before the draft PR:** require a local headless green run of the TCs (slower, needs Library access from this Mac)?
Also trigger the CI rerun with the fix branch?
  -  yes
- **Q4 Profiles:** switch both `afternoon` and `reporteditor` to `unattended-draft`, or start with one? Cap per run 2?
  - not sure the meaning, can you explain more?

## Testing strategy

- Pure: `actionsFor` table (every row above); contract validation of `cases[].actions`, `jira-linked`, `fix-opened`; render of
the Action column and card row; scorecard hand-report / summary parsers still read the table.
- `run.sh file`: fake jira-cli on PATH (search hit → linked, no create; miss → create + attach; failure → result file, no
outcome); refuses without approval; refuses a ticket JSON with a placeholder or a password.
- `run.sh fix-record`: fake `gh` (draft → recorded; not draft → refused).
- qa-wdio-fix-jobs unattended mode: plan authorization excludes assertion and flagged kinds; a flagged scan → `proposal-only`.
- `scheduled.sh`: sessions C and D ordering and skips with a fake `claude`.
- Live: one approved FAIL PRODUCT filed (or linked) and shown in the re-rendered report; one SCRIPT finding → draft PR shown.

## Boundaries

- Always: approval before filing; draft PRs only; one writer per fact; evidence paths in every ticket and PR.
- Ask first: a new action kind; filing without approval; non-draft PRs; raising `maxPerRun`.
- Never: rewrite an existing ticket; merge; implement an assertion / timeout / retry / skip change without the owner's approval
of that change.

## Success criteria

1. Every case in `review-summary.json` has `actions`, and the report's Action column agrees with it.
2. An approved FAIL PRODUCT ends `filed` or `linked` with the key in the report, without a person at the keyboard.
3. A SCRIPT finding in an `unattended-draft` profile ends `draft-pr` or `proposal-only`, never with an unapproved assertion or

   flagged change in the PR.
