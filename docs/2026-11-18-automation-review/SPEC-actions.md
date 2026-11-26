# Spec: `actions` (automation-review, Phase 6: F3–F5)

Status: **approved 2026-11-20** (owner answers Q1–Q5 folded in below). Module of [CAPABILITY-MAP.md](CAPABILITY-MAP.md)
(§9 "Dispatching Fix or Jira" moved into scope 2026-11-20). Depends on `review-contract`, `handoff`, `hand-check`
("F1" evidence), `outcomes`, `scheduler` ("F2").

## Objective

Every finding says whether it **needs a ticket** and whether it **needs a script fix**, and later **which ticket or PR
answered it**, in the run folder's own files, so the report shows it now and the scorecard can read it later. Two
unattended sessions act on it, both only after the owner approves the case: **C** files the defect, **D** opens a draft PR
for the script fix.

Owner decisions (2026-11-20):
- **On by default:** review (session A) and hand repro (session B) run unattended on each profile's schedule settings
  (enabled by default; `run.sh schedule set --enable|--disable` or the Schedule panel). They write only into the run folder
  (hand setup creates a test custom app and deletes it after each attempt).
- **Approve, then act:** nothing leaves the run folder without an `Approval` for that case: Jira = approve, then file
  (Q1, Q2); script fix = approve, then fix (Q5).
- **Unattended fix scope:** locator / interaction-step changes only, as a **draft** PR; assertion, timeout, retry and skip
  changes stay proposals until the owner approves each.
- **Both profiles** (`afternoon`, `reporteditor`) run approved fixes unattended; **at most 3 fixes per fire** (Q4).
- Hand repro ends conclusive with evidence (SPEC-hand-check "F1").
- Manual paths stay: `run.sh run`, `run.sh hand` / `hand-resume`, and qa-wdio-fix by hand work in any mode and write the
  same run folder.

## Switches (who turns what on)

| Switch | Controls | Changed by |
|---|---|---|
| Grok bot task (`grok-bot.md`) | whether anything runs unattended (hourly fire of `scheduled.sh`) | owner, in Grok |
| `schedule` settings per profile | whether a review is due (days, time, enabled) | `run.sh schedule set`, Schedule panel |
| `handoff.fix.mode` per profile | `plan-only`: an approved fix waits for a person to run qa-wdio-fix; `approved-draft`: session D runs it | profile JSON (owner) |
| `Approval` per case | whether this case's ticket / fix may happen | `run.sh approve --for jira|fix` (scorecard button later) |

Both profiles: `handoff.fix = { mode: 'approved-draft', maxPerRun: 3 }`.

## F3: indicators, fix approval and write-back

### Derived, never stored on the Decision

The Decision is immutable (first call = scored triage). Indicators are a pure view:

`actionsFor({ decision, hand, approvals, outcomes, results, profile }) → { ticket, fix }`, each `{ state, ref?, reason? }`.

| `ticket.state` | When |
|---|---|
| `not-needed` | class is not POSSIBLE PROD, or the hand verdict is PASS / FAIL SCRIPT |
| `pending-hand` | POSSIBLE PROD with no conclusive hand verdict yet |
| `awaiting-approval` | hand FAIL PRODUCT, no `Approval { for: 'jira' }` |
| `approved` | approval recorded, not filed yet (session C picks it up; `reason` set when `handoff.jira` is not configured) |
| `filed` / `linked` | a `jira-linked` outcome: `ref` = the key (`linked` = an existing ticket found for the TC, commented on) |
| `failed` | the last filing attempt failed (`reason`); not retried automatically: approving again retries ("Clarified in F4") |

| `fix.state` | When |
|---|---|
| `not-needed` | not SCRIPT and no hand FAIL SCRIPT; ENV and unresolved POSSIBLE PROD are never fix candidates (SPEC-handoff) |
| `held` | a candidate with `couldBeProduct: true` (the doubt goes to the owner; cannot be approved for fix) |
| `awaiting-approval` | SCRIPT with resolved spec, build and error, or a POSSIBLE PROD whose hand verdict is FAIL SCRIPT; no `Approval { for: 'fix' }` |
| `approved` | fix approval recorded, no attempt yet (session D picks it up in `approved-draft`; `reason: 'plan-only'` otherwise) |
| `proposal-only` | session D found no change it may make unattended; the plan with its proposals is in the fix result |
| `draft-pr` | a `fix-opened` outcome: `ref` = the PR URL, with the count of proposals left for the owner |
| `failed` | the last fix attempt failed (`reason`); **not** retried automatically (an hour each): approving again retries |
| `fixed` | reserved for the scorecard (`fix-green`: merged and green 14 days), later |

### Fix approval

- `run.sh approve --run <dir> --case <id> --for fix --note "<owner words>"`: new `for` value next to `diagnose | jira |
  hand-action` (target `fix`). Refused unless `fix.state` is `awaiting-approval` or `failed`, so a held, ENV or
  unresolved case cannot be approved for an unattended fix.
- `--for jira` is refused unless `ticket.state` is `awaiting-approval` or `failed` (hand FAIL PRODUCT is the gate).

### Where it shows

- `review-summary.json`: `cases[].actions = { ticket, fix }` (additive field; the contract validator checks the enums).
- `report.html`: summary table gains an **Action** column after Hand check (`Class | Job | Test IDs | Hand check | Action | Notes`;
  the scorecard parser finds columns by header). The cell shows short labels (`ticket: awaiting approval`, `ticket: BCIN-1234`,
  `fix: awaiting approval`, `fix: draft PR #567`, `fix: held — doubt`); keys and PRs are links to the Jira / GitHub hosts
  only. Each card gets an "Actions" row with the same values, the evidence path (`hand/<slug>/REPRO.md`) and the approve
  command to copy when a state is `awaiting-approval`.
- Every writer below re-renders the report (earlier version kept in `versions/`, as today).

### Facts, one writer each

- `jira-linked` (reserved kind, now written): `value { key, url, mode: 'filed' | 'linked-existing', commented: boolean,
  approval, evidence: [paths] }`, `source { kind: 'areview-file', ref: <session id> }`. Writer: `run.sh file` (F4).
- `fix-opened` (new kind): `value { pr, branch, repo: 'web-dossier', specs: [...], ciBuild?, proposals: [{ kind, flag?, summary }],
  draft: true }`, `source { kind: 'areview-fix', ref: <session id> }`. Writer: `run.sh fix-record` (F5).
- Attempt results (success or failure, run-local): `handoff/<jira|fix>/<slug>.result.json`, written by the same two verbs.
  Outcome events carry facts only; failures stay in the run folder.
- Indicators read approvals and outcomes by `caseKey`, so a later run that carries the same open call shows the same
  ticket / PR and does not ask for approval again.

### Clarified in F3 (implementation decisions the spec left open)

- `jira-linked` keeps the key in `value.jira` (the field the reserved shape and its readers already use), not `value.key`;
  `value.approval` is the `approvedAt` of the `Approval { for: 'jira' }` the filing acted on.
- `actionsFor` takes the case (`kase`: its decision, plus spec / build / error for the fix gate) rather than the bare decision.
- `held` applies to SCRIPT decisions only: a POSSIBLE PROD decision carries `couldBeProduct: true` by construction, and a hand
  FAIL SCRIPT resolves that doubt. A SCRIPT without a resolved spec, build or error is fix `not-needed` with the gate's reason.
- "By caseKey" is bounded by the open-call window, the same rule for approvals and outcomes so reports stay historical: a call
  reviewed 0..30 days before or on this run's date counts (an approval's call is its caseId, same profile; an outcome's call is
  the caseId it `settles`, else its observation date). A later run's approval or outcome never shows on an earlier run's
  report; F4 / F5 set `settles` to the case they acted on, so a ticket filed the day after the review still shows on that run.
- Attempt result files are `{ status, reason?, at }` (`jira`: filed | linked | failed; `fix`: draft-pr | proposal-only | failed);
  an unreadable one or an unknown status reads as `failed`; a reason is trimmed and a blank one dropped. A result is the last
  word only when no approval is newer than it; a result without `at` (an unreadable file) is older than every approval, so
  approving again always retries.
- `approve --for jira | fix` refuses an unreadable `approvals.jsonl` / `outcomes.jsonl` (`INVALID_APPROVALS` /
  `INVALID_OUTCOMES`): read as empty it could hide a filed ticket or a draft PR. A render still goes on with the notice.
- The retired profile / packet fix mode `implement` (never set) is replaced by `approved-draft`.
- `approve --cluster --for jira|fix` approves only the siblings whose state is approvable; the others are listed as `skipped`.
- Links: Jira keys to `https://strategyagile.atlassian.net/browse/<key>`, PRs only when on `github.com`.
- A handoff regeneration (`approve`) keeps every non-packet entry under `handoff/jira/` and `handoff/fix/` byte-identical
  (`*.result.json`, `*.ticket.json`, other files and folders); stale packets still go.
- `approve` re-renders the report in place after recording (state kept, earlier page in `versions/`). **Clarified
  2026-11-26 (#1266):** it then refreshes the publish copy, as do `outcome add` and `file` (the same checksum-safe copy as
  `hand-resume`: a differing copy kept as `.prior.html`, the copy re-read against `report.sha256`); the JSON line carries
  `publish` `{ path, sha256, action }` (`skipped` for `--dry-run` runs and `publish.copy: false`). A failed copy is exit 2
  `PUBLISH_FAILED` with the approval / outcome / filing and the new page kept (a `file` attempt that already failed keeps its
  own error; the copy's is `publishError`). `run.json` is not written for it: the copy is checked against `report.sha256`,
  never `run.json` `publish`, so the next publish (`hand-resume`, `resume`) passes without it. An unreadable `approvals.jsonl` / `outcomes.jsonl` renders as empty with a red "Actions." notice at the top.
- `approve --for jira | fix` is taken on a `handed-off`, `awaiting-hand` or `re-rendered` run (the per-case action gate
  decides), so a hand FAIL PRODUCT is approvable on the run that found it; `diagnose` and `hand-action` keep the `handed-off`
  rule. Past the handoff the smallest safe option is used: the approval is recorded and the report re-rendered in place, but
  `handoff/` is not rebuilt and `run.json` is not written (the hand check's packets, `hand/`, its manifest and recorded sha256
  stay as `hand` left them). The re-render keeps the state: a `re-rendered` run keeps its hand results (as `hand-resume`
  renders it), an `awaiting-hand` run renders as the handed-off page. A failed re-render there is `RENDER_FAILED` with the
  approval kept and `run.json` untouched.

## F4: session C, approve then file

- **Ready** = `ticket.state = approved` with `handoff.jira` configured, across this profile's runs of the last 30 days.
- **Jira fields (Q1):** per profile `handoff.jira { project, issueType, components, priority, assignee, labels, custom, buildNumber }`, confirmed by
  the owner with each project's owner. `labels` always contains `ai-discovered` (the validator adds it if missing and refuses
  a profile that removes it). Until `project` and `issueType` are set, nothing is filed: the case stays `approved` with
  `reason: 'handoff.jira not configured'`. No field is guessed.
- **Required custom fields (owner decision 2026-11-21):** BCIN Defects require Regression (`customfield_10040`), Release
  (`customfield_10422`) and Build Number (`customfield_10044`). `handoff.jira.custom` maps a jira-cli custom field name
  (the operator's jira-cli config name lower-cased and hyphenated, `/^[a-z0-9][a-z0-9-]*$/`) to a fixed non-empty string;
  `handoff.jira.buildNumber` names the custom field that receives the case's Library build
  (`server.libraryVersion`, a dotted number). Both profiles: `custom { regression: "Yes", release: "26.12" }`,
  `buildNumber: "build-number"`. jira-cli 1.7's `issue create --custom` cannot send Release (a version field must be
  `{ "name": … }`; it serializes only string, option, number, project and array fields), so `run.sh file` creates
  through REST (`skills/jira-cli/scripts/create-jira.sh`, `POST /rest/api/3/issue`, same jira-env credentials as
  `attach-jira.sh`). Each custom name is mapped to its field id and datatype through the operator's jira-cli config
  (`issue.fields.custom` name / key / `schema.datatype` of `JIRA_CONFIG_FILE`, else `~/.config/.jira/.config.yml`)
  and serialized per datatype: option `{ value }`, version `{ name }`, string, number. An unknown name, another
  datatype or an unreadable config refuses before any Jira call (`FILE_FAILED`, the reason names the field). A
  configured `buildNumber` with an unresolved Library build refuses the same way (the result names
  `server.libraryVersion`; no pending marker). A refused create's reason is Jira's error body as `id: message`
  entries (`jira issue create failed: customfield_10422: …`, at most 300 characters); other jira-cli failures keep the
  detail after its `Error:` line.
- **Trigger:** `scheduled.sh` runs session C on any hourly fire when `schedule due` reports ready cases (new field
  `fileReady`), after A and B when those run, even when no review is due. Timeout 30 min.
- **Who writes what:** the session's agent writes the ticket text (repo rule: agents write documents) from the jira packet,
  `hand/<slug>/REPRO.md` and the screenshots, into `handoff/jira/<slug>.ticket.json`
  `{ summary, description, steps, expected, actual, environment, comment }` (`comment` = the short new-evidence note used when an
  existing ticket is found). Then it runs the deterministic verb `run.sh file --run <dir> --case <id>`, which:
  1. validates the ticket JSON (no placeholders, no password, no secrets);
  2. searches Jira for an open ticket naming the TC id (`skills/jira-cli/scripts/search-jira.sh`, JQL from the profile's
     project); found → **links and adds one comment (Q2)** with the new evidence (`comment`, run date, REPRO.md summary,
     screenshots) through the jira-cli comment wrapper, records `linked-existing` with `commented: true`; no other change to
     that ticket; a case already commented on for this run is not commented on again;
  3. otherwise creates the ticket through the jira-cli skill's REST create wrapper (`create-jira.sh`) with the
     profile's `handoff.jira` fields (a configured assignee resolved to its account id by `resolve-jira-user.sh`),
     attaches the screenshots, and records `filed`;
  4. appends `jira-linked`, writes the result file, re-renders.
- **Tools of session C:** `Read`, `Edit(<run>/handoff/jira/**)`, `Bash(run.sh file *)`, `Bash(run.sh status *)`. The agent never
  calls jira-cli itself.
- **Never:** file without the approval; edit fields of, transition or reassign an existing ticket (one evidence comment is the
  only write); file a case whose hand verdict is not FAIL PRODUCT.

### Clarified in F4 (implementation decisions the spec left open)

- **Ready is `approved` only.** A `failed` filing is not picked up again by the next fire (the F3 table's "retried on the next
  fire" would start an hourly session for a permanent failure, such as a case without hand evidence): the owner approves
  again (`approve --for jira` accepts `failed`), which makes the case `approved` and ready. Same rule as F3's "approving again
  always retries".
- **One entry per TC.** A TC approved on several runs of the window (a later run carries the open call) is listed once:
  the newest run that holds its hand evidence (`hand/<slug>/REPRO.md`), else the newest. Nothing is ready while
  `approvals.jsonl` or `outcomes.jsonl` is unreadable (read as empty it could hide a filed ticket).
- **Refusals write nothing.** Usage, not a run, a case of another run, `handoff.jira` without project / issue type
  (`JIRA_NOT_CONFIGURED`), an unreadable registry and a ticket state other than `approved` (`NOT_APPROVED`) are exit 1 with no
  result file and no Jira call. Every attempt past that gate writes the result file: a ticket JSON that is missing or fails
  its checks, or a case without hand evidence, is `failed` (exit 1 `FILE_FAILED`); a Jira call that fails is `failed`
  (exit 2 `JIRA_FAILED`).
- **No second comment.** A `jira-linked` outcome makes the case `linked` / `filed`, which neither `file` nor `approve`
  accepts, so a case already commented on (for this run or a later run carrying the call) is never commented on again.
- **Ticket checks.** Every field is non-empty text; `summary` is one line of at most 255 characters. Refused anywhere in
  the ticket and in the composed comment / description: an angle-bracket placeholder, TODO / TBD / FIXME, a double-brace
  token, a written password (`password:`, `pwd=` …), a local file path (`/Users/…`, `/tmp/…`, jira-cli's denylist) and any secret value of the case file or of a reachable
  `hand/secrets/` file (the hand scrub rules: long values anywhere, short ones as a whole token). Errors name the field,
  never the value.
- **Search.** JQL `project = "<project>" AND statusCategory != Done AND (summary ~ "\"<tc>\"" OR description ~ "\"<tc>\"")`
  through `search-jira.sh --project <project>`; jira-cli's "No result found" (exit 1) is a miss. Several hits: the oldest
  (lowest number) is the one linked.
- **Bodies.** jira-cli takes markdown for `issue comment add --template <file>` and converts it itself. The REST
  create takes ADF: the description markdown goes through `lib/jira/adf.mjs` (the converter of `build-adf.sh`; an
  underscore inside a word, as in run-folder paths, stays text). The description is the ticket's sections plus an evidence section
  that names the TC id (a later search finds the filed ticket) and the run-folder evidence paths; the comment is the
  agent's `comment`, the run date (the review date), the REPRO.md line (its `Actual` line, else its first line) and the
  screenshot names. Screenshots go to the issue (jira-cli has no attachment command: `skills/jira-cli/scripts/attach-jira.sh`,
  one REST upload, the token on curl's stdin only).
- **The write stands.** Once the comment is added or the ticket created, the outcome is recorded even if the screenshot
  upload then fails (the result keeps `filed` / `linked` with `reason: screenshots not attached (…)`): recording it is what
  keeps a retry from filing or commenting twice. `value.evidence` lists the REPRO.md and screenshot paths in the run folder.
- **`source.ref`** is the agent session that ran the verb (`claude:<CLAUDE_CODE_SESSION_ID>`, the run-receipt runtimes), else
  `run.sh file`.
- **Scheduler.** Session C also runs when the schedule is disabled (the switch table: the settings decide whether a review
  is due; the approval decides the filing), after an A / B failure and after a `no-playwright-cli` skip; the fire's exit
  code is the chain's first failure, else C's. A C line names the run of the first ready case and its state; the
  scorecard's `areview.on-schedule` counts only A / B lines, so a C line never meets a slot.
  `AUTOMATION_REVIEW_TEST_PROFILES_DIR` is a test seam of `schedule due`, `scheduled.mjs` and `scheduled.sh` only (no
  committed profile has `handoff.jira` yet).

### Amended 2026-11-23: a new ticket carries the test login (SPEC-duplicates-and-login L1)

Owner ask of 2026-11-23: a filed defect fills in the test user's password. This overrides "no password" in F4 step 3 for
the create only:

- On a **create**, `run.sh file` appends one line to the description's Environment section: `Login: <user> / <password>`
  from the case file's `account.user` and `account.password` (the spec's login, or the console's CI password standing in
  for it, `derived:account.ciPassword`); `Login: <user> (no password)` when the password is empty,
  `Login: <user> (password not known)` when unresolved, no line when the user is unresolved. Never `ciPassword` /
  `webServerPassword` as such, never any other secret field.
- The script adds it at send time (`lib/file/login.mjs`, a literal ADF paragraph, so the password is sent verbatim),
  after `ticket.json` and the composed bodies passed the checks above. The agent never sees or writes it: `ticket.json`
  still refuses any password or secret value (`FILE_FAILED`).
- Only the Jira create payload carries it: not the JSON line, `<slug>.result.json` (a refused create's Jira error is
  recorded with the password `[redacted]`), `<slug>.attempt.json`, the `jira-linked` outcome or anything else `file`
  writes. The report page's Login row and filled `{{login}}` prose show it as before (SPEC-report-render).
- The **linked** path (one evidence comment on an existing ticket) is unchanged: no login.

## F5: session D, approved script fix as a draft PR

- **Candidates:** `fix.state = approved` in a profile with `handoff.fix.mode: 'approved-draft'`, oldest approval first, at most
  `handoff.fix.maxPerRun` (**3**) per fire, one at a time.
- **Trigger:** any hourly fire when `schedule due` reports approved fixes (new field `fixReady`), after A, B and C. Each fix is its
  own `claude -p` session, timeout 90 min. The run lock holds while fixes run; later fires log "locked".
- **qa-wdio-fix-jobs unattended mode** (ADR: the skill is `disable-model-invocation: true` and human-invoked today; the owner's
  approval of the case stands in for the step-3 halt):
  - steps 1–2 (extract, diagnose, source inventory, reuse evidence) as today;
  - step 3 (plan halt): no human halt; the plan's authorization is limited to **locator and interaction-step changes**.
    Every assertion change and every change the safety scan would flag (`wait_or_sleep_added`, `timeout_increased`,
    `retry_added`, `test_skipped`, `product_code_touched`) goes into the plan as a proposal and is not implemented;
  - steps 4–5: `validate` and `scan` are mandatory; any scan flag on the candidate → no PR, `proposal-only`;
  - **local headless run of the TCs must pass (Q3)**, else no PR, `failed` with the run's evidence;
  - push branch `areview/<profile>/<tc>` from a fresh web-dossier worktree, **trigger the CI rerun on that branch (Q3)**
    (jenkins skill), open a **draft** PR in web-dossier whose body is the agent-written plan, the proposals list, the evidence
    paths and the CI build link. Session D does not wait for the CI result (the scorecard reads it later);
  - then `run.sh fix-record --run <dir> --case <id> --pr <url> --plan <fix_plan.json> [--ci-build <url>]` checks the PR is a
    draft (`gh pr view --json isDraft`), appends `fix-opened`, writes the result file and re-renders.
- **Never:** fix a case without its `Approval { for: 'fix' }`; merge, mark ready for review, or push to a protected branch;
  implement a proposal; fix ENV, held or unresolved cases.

**Amended 2026-11-21: fixes run from any session via `fix` / `fix-resume`.** Owner decision (verbatim): "fold in the
handoff -> this session should be able to fix scripts, it should never ever be confined to scheduled.sh and it can be
done anywhere any time." Session D stays one trigger of the same steps, never the only one; the limits below
(approved cases only, the agent writes and the CLI acts, locator and interaction-step changes only, a draft PR only)
hold for both. See "Amended 2026-11-21" at the end of F5 and ADR 0055 "Amendment (owner, 2026-11-21)".

### Amended after the F4 / F5 security audit and code review (2026-11-20)

These override the F4 / F5 text above and the first bullets of "Clarified in F5" where they differ.

- **The agent writes, the scheduler acts.** Sessions C and D have no shell. C's agent only writes
  `handoff/jira/<slug>.ticket.json`; after the session `scheduled.sh` runs `run.sh file --run <run> --case <id>` for every
  case of the pre-session `fileReady` (`scheduled.mjs finish-file`). D's agent only reads its case and writes the plan,
  `context/`, `work/PR.md` and the change in its worktree's specs / page objects; `scheduled.sh` runs `prepare-fix` (the
  worktree) before the session and `finish-fix` after it (qa-wdio-fix-jobs `validate` → `candidate` → `local-run` →
  `publish` with `--mode approved-draft --case <id>`, then `fix-record`). Every argument is derived in code from the
  caseId; the agent's tool list names no verb. Session C's tools: `Read` of the profile's runs and the skill, `Edit` of the
  ticket files; session D's: `Read` of its run, worktree and the skills, `Edit` of its worktree's
  `tests/wdio/specs|pageObjects/**` and its fix folder's `context/**`, plan and `PR.md`. Both carry deny rules in code
  (`.env`, `hand/secrets`, `node_modules`, `.git`, package files, wdio config and scripts, Bash, web tools).
- **Data root and run folder.** Every write verb takes the data root only from `QA_SKILLS_MAIN_ROOT` / the primary
  checkout and refuses a run folder that is not `<dataRoot>/output/automation-review/<profile>/<folder of runId>`
  (`RUN_NOT_IN_DATA_ROOT`); `run.sh file` and `fix-record` refuse another case than `AUTOMATION_REVIEW_SESSION_CASE`
  (`SESSION_CASE`).
- **A session that ends without a result** (exit ≠ 0 or timeout, or a chain the scheduler killed) leaves the case
  recorded `failed` ("session ended without a result (exit N|timeout)", "fix chain timed out"), and the fire counts it as a
  failure. Timeouts: D's agent 60 min (`AUTOMATION_REVIEW_SESSION_D_TIMEOUT_S`), the fix chain 90 min
  (`AUTOMATION_REVIEW_SESSION_D_CHAIN_TIMEOUT_S`), the local runs within it at most 50 min (3 × 15 min).
- **Ready grouping (reviewer #1).** Results are read by caseKey across the 30-day window (this run and earlier ones), so
  every run carrying a call agrees on its last attempt; the newest run carrying a TC decides whether it is ready. R1 failed
  after the approval + R2 carrying the same approval → not ready; approving again makes it ready.
- **Settled successes (reviewer #5).** The result file of a successful attempt is written before the outcome is appended
  and carries the key / PR; a `filed`, `linked` or `draft-pr` result newer than the approval settles the case
  (`reason: outcome not recorded` when the outcome is missing): never ready, filed or fixed again.
- **Scope (reviewer #4) and secrets.** approved-draft refuses any declared or changed path that is not a selected spec or
  a page object (config, `package.json`, wdio scripts → proposals). Ticket text, comment, PR prose and the candidate's patch
  refuse token shapes (`ATATT…`, `ghp_…`, `github_pat_…`, `xox…`) and the values of `*_TOKEN` variables; only real PNGs
  inside the case's `hand/<slug>/` folder are attached.
- **Fix key, push and CI.** Branch and worktree are keyed by caseKey (`areview/<profile>/<job>-<tc>`); the CI parameters
  are read before the push; the push uses `--force-with-lease` on the sha the previous automation push left; the PR must
  be in origin's own repository.
- **Local run hardening.** `local-run` (scheduler-run) requires the script-written `candidate.json` at HEAD, the
  recorded worktree `.git` pointer and `node_modules` hash, and runs with a scrubbed environment under the macOS
  sandbox (owner option A, 2026-11-20): reads of the home folder denied except the worktree, evidence, temp and node
  install; credential stores, `.env` files, hand secrets and the registry denied; writes only to the worktree, temp and
  evidence folder; network only to localhost and the egress proxy that admits the case's Library host (SBPL cannot filter
  by host or IP); keychain services denied (ADR 0055 "Residual risk" lists what stays open).
- **Test seams** (`AUTOMATION_REVIEW_TEST_*`) are honoured only under `AUTOMATION_REVIEW_TEST_SEAMS=1`, which
  `scheduled.sh` sets only with `--trigger terminal --test-seams` and refuses under `--trigger grok-bot`.

### Clarified in F5 (implementation decisions the spec left open)

- **The mode is explicit, the flag stays.** qa-wdio-fix-jobs keeps `disable-model-invocation: true` and its human path;
  session D calls new verbs that all require `--mode approved-draft` (`worktree`, `validate`, `candidate`, `local-run`,
  `publish`; ADR 0055). The limits are code: `validate` refuses a plan with an `assertion_changes` entry, a `delete` or a
  config change (they go to the plan's `proposals`); `candidate` and `publish` end the attempt `proposal-only` on any
  scan flag (the assertion flags included) and on any changed assertion line (`expect(…)`, `assert…(`, `.should`,
  `takeScreenshot…(`) in a changed test script, a conservative rule (a locator inside an `expect` line is a proposal too).
- **The session pushes nothing itself.** `publish` pushes, triggers the CI rerun and opens the draft PR, after it asked
  `run.sh fix-record --run <dir> --case <id> --check` (read-only; exit 0 only for an approved case of an `approved-draft`
  profile) and recomputed the whole gate from the files and the worktree, bound to the case: the branch must be
  `areview/<profile>/<tc>` of the plan's approved caseId and that TC one of the plan's selected cases. Session D's
  allow-list therefore has no git, no gh and no Jenkins trigger (narrower than "push, trigger, open" by the agent), and
  its `Edit` rules cover the worktree and, under `handoff/fix/<slug>/`, only `context/**`, the plan and `work/PR.md`: the
  scan, the local-run verdict, the gate and the result files are written by the scripts alone.
- **Local run.** Three clean headless runs of the committed candidate (the skill's 3/3 rule; stop at the first red), each
  `HEADLESS=1 npm run regression -- --baseUrl --params.credentials.username --params.credentials.password= --tcList` with
  the extracted base URL and tester; logs under `work/`. The sibling run of step 5 is not run unattended.
- **CI rerun.** The failed job itself, `Branch = areview/<profile>/<tc>`, `tcList` = the plan's TCs and the job's stored
  `ExtraArgs` / `ConfigFile` / `webServerUsername` (`jenkins.mjs job` → `parameters`), so no profile field is needed. A job
  without a `Branch` or `tcList` parameter, or a failed trigger, is `failed` with no PR (Q3: before the draft PR). The CI
  link is the build URL, else the queue item while it waits.
- **Where.** The fresh worktree is `output/automation-review/fix-worktrees/<profile>/<tc>/` (a leftover one of the same path
  is removed; the branch is reset to the fetched `origin/<base>`; `tests/wdio/node_modules` copied from the checkout); the
  qa-wdio-fix-jobs run folder is the run's `handoff/fix/<slug>/` (`context/`, `work/`), kept by `approve` like every
  non-packet entry there.
- **`fix-record`.** Refusals write nothing: not approved (`NOT_APPROVED`), not `https://github.com/<owner>/web-dossier/pull/<n>`
  (`BAD_PR`), an unreadable plan (`BAD_PLAN`), not a draft (`NOT_DRAFT`), a head other than `areview/<profile>/<tc>`
  (`BAD_BRANCH`), gh failing (exit 2 `GH_FAILED`). `value.branch` is the verified head; `specs` and `proposals` come from the
  plan. The result file of a draft PR is `{ status: draft-pr, pr, at }`; `--status proposal-only|failed --reason` writes
  `{ status, reason, at, plan?, proposals? }` and no outcome.
- **Ready is `approved` only** (as F4): a `failed` or `proposal-only` fix is not picked up again; the owner approves again.
  One entry per TC: the run whose case the approval names, else the newest; oldest approval first; at most
  `handoff.fix.maxPerRun`, and `scheduled.sh` caps at 3 on its own as well. The session helper refuses a `--case` that is
  not in `fixReady` at that moment.
- **Retry safety.** An open draft PR of the fix branch (an attempt whose `fix-record` did not run) is reused and its body
  replaced; an open non-draft PR of it is `failed`.
- **PR body.** The agent's `work/PR.md` (no password, no local path) plus the proposals, the evidence paths relative to the
  run folder and the CI link. No `ai-qa/v1` block: the scorecard reads `fix-opened` for these PRs.

### Clarified at Checkpoint F (2026-11-21)

- **Approve again after `proposal-only` (R1).** `approve --for fix` accepts `fix.state` `awaiting-approval`, `failed` or
  `proposal-only` (`--for jira` keeps `awaiting-approval` or `failed`). An approval newer than the `proposal-only` result makes
  the case `approved` (ready), the same rule as a `failed` one.

- **Deny rules for every session (R2).** Sessions C and D also deny `Read` / `Edit` of `<dataRoot>/output/automation-review/*/*/cases/**`
  and `…/handoff/qa-test/*.md` (both hold passwords). Sessions A and B get a base deny set in code: `.env*`, `hand/secrets/**`,
  `.npmrc`, `~/.config/gh/**`, `~/.ssh/**` (no Bash deny: their own `run.sh`, `hand-login.sh` and `hand-setup.sh` rules
  stand). Deny rules bind the Read / Edit / Grep / Glob tools, not processes a Bash rule starts, so `hand-login.sh` /
  `hand-setup.sh` still read `hand/secrets/` (the hand agent only passes the path). A rule placeholder must be one the
  session fills (`{dataRoot}` everywhere; `{runDir}`, `{worktree}`, `{fixDir}` only in `fix`): the profile validator
  refuses another, and `sessionTools` throws on a placeholder without a value instead of writing "undefined".

- **Facts of a success first (O1).** `actionsFor` looks up the `jira-linked` outcome (and a settled `filed` / `linked`
  result) before the class and hand-verdict gates, and `fix-opened` (and a settled `draft-pr` result) before the
  candidate and `held` gates: a later run whose hand verdict is outside `handWindowDays`, or that reclassifies the TC,
  shows the key / PR instead of "pending hand" or "not needed".
- **A reclassified approval is held, listed (O1).** The newest run carrying a TC still decides readiness (the amendment
  above). When an older run says ticket `approved` and the newest says `not-needed`, `pending-hand` or
  `awaiting-approval` (a reclassification, not an attempt), the case is not filed; `schedule due` lists it under
  `fileHeld` `[{ caseId, tcId, runId, newestRunId, newestState }]` so the owner sees it. A newest `failed`, `filed` or
  `linked` is the last word and is not listed. (Keeping it ready would file a ticket the latest evidence does not
  support; the newest-run rule exists for that reason.)
- **One read (O3).** `schedule due` reads the recent runs once for `fileReady`, `fileHeld` and `fixReady`, and that read
  opens `approvals.jsonl` / `outcomes.jsonl` once, not once per run.
- **Session C's case list (O2).** The prompt's ready list and `finish-file` both come from the pre-session `due.json`
  (`scheduled.mjs session --session C --due <due.json>`; unreadable → the session is refused), so the agent writes ticket
  files for exactly the cases the scheduler then files; a case approved after the gate ran waits for the next fire.
- **Any open ticket naming the TC is linked (L9, not adopted).** The audit suggested searching only `ai-discovered`
  tickets, so a ticket anyone opens naming the TC cannot draw the evidence comment. Not adopted: owner answer Q2 (an
  existing ticket → link + one comment) covers tickets people filed, and filing a second ticket for the same TC is the
  worse outcome. Residual risk: anyone with create rights in the project can receive the one comment and screenshots
  (the same evidence the report shows).
- **Links and mentions (M5).** The ticket text is agent-written from product-shaped input after the approval, so every
  field and composed body may link only to the Jira host, the case's Library host (its resolved `baseUrl`) and its Jenkins
  build host (user info and port ignored; `javascript:`, `data:`, `file:`, `mailto:` and other schemes refused), and may
  not mention an account (`[~accountid:…]`, `[~user]`, `@name`; a scoped package such as `@wdio/cli` and an e-mail
  address are not mentions). Errors: `<field>: links outside the allowed hosts`, `<field>: mentions a Jira account`.
- **More secret shapes (L8).** A written password also counts in prose: "password is|was X" unless X describes it
  (rejected, required, empty, not …, any -ed / -ing word; a digit or symbol always counts), and "password X" /
  "password "X"" when X is quoted or mixes letters with digits or symbols ("enter the password 3 times" passes). Local paths add `/var/folders/`, `~/`, `/Volumes/` and `/opt/`. The env secrets checked are the set
  values (8+ characters) of every `*_TOKEN`, `*_PASSWORD`, `*_SECRET` and `*_KEY` variable (`lib/tokenFindings.mjs`, also
  used by the qa-wdio-fix-jobs patch and PR checks).
- **No second comment after a crash (L10).** `run.sh file` writes `handoff/jira/<slug>.attempt.json`
  `{ at, approval, action: comment|create, key? }` right before its one Jira write. A marker with no approval after it and
  no result at or after it means an earlier attempt may have reached Jira and then died: the next attempt sends nothing,
  writes a `failed` result naming what to check ("may have commented on BCIN-n …" / "may have created a ticket in
  <project> …, then approve again to retry") and exits 1 `UNSETTLED_ATTEMPT`. The owner checks Jira and approves again,
  which lets the next attempt go. Chosen over reading the ticket's comments for a run marker: no new Jira read, and a
  person decides the one ambiguous case. The marker is per run folder: an attempt from another run carrying the same TC
  does not see it (open).

### Amended 2026-11-21: fixes run from any session via `fix` / `fix-resume`

Owner decision (verbatim, 2026-11-21): "fold in the handoff -> this session should be able to fix scripts, it should
never ever be confined to scheduled.sh and it can be done anywhere any time." This overrides "Trigger" above and every
line that makes session D the only way to fix: the interactive session runs the same steps through two run.sh verbs.

- **`run.sh fix --run <dir> --case <id>`**: the `fix-record --check` gate (fix state approved in an `approved-draft`
  profile; else exit 1, nothing written), then `prepareFix` (the `worktree` verb and `work/case.public.json`, as before
  session D; a failed worktree is recorded failed), then `handoff/fix/<slug>/manifest.json` with one
  `automation-review-fix` request (task: the fix prompt; output: `work/fix_plan.json`) and the start stamp
  `handoff/fix/<slug>/fix-session.json`. It prints `SPAWN_MANIFEST:` and `RESUME:` and stops: orchestrator dispatch.
- **One prompt source.** The rules live in `skills/automation-review/prompts/fix-rules.md`; session D's
  `scheduled/prompts/session-d.md` and the interactive `prompts/fix-interactive.md` are frames around them (result line
  `SCHEDULED-RESULT` / `FIX-RESULT`). The agent (`automation-review-fix`: Read, Write, Edit, Glob, Grep; no Bash) writes;
  the CLI acts.
- **`run.sh fix-resume --run <dir> --case <id> [--finalize]`**: a plan written since the start runs `finishFix` (validate →
  candidate → local-run → publish, then `fix-record`, as after session D), re-renders and refreshes the publish copy;
  no plan is exit 1 `OUTPUTS_MISSING`; `--finalize` records failed ("session ended without a result (no fix output)");
  an ending already recorded since the start is reported again.
- **Unchanged:** the approval, the code-held limits of qa-wdio-fix-jobs `--mode approved-draft`, draft PRs only (never
  merged or marked ready), the result file and `fix-opened`. `maxPerRun` caps session D per fire; the interactive verb
  fixes one named case. Open: the interactive verb holds no lock across the dispatch, so a scheduled session D on the
  same case at the same time is not excluded.

## Scheduler changes (SPEC-scheduler "F2" names them)

- `scheduled.sh` per fire: A (if due) → B (if handed off) → C (if `fileReady`) → D × up to 3 (if `fixReady`). Each session is its
  own `claude -p` with its own allow-list from the profile (`schedule.tools.file`, `schedule.tools.fix`); same pinned model.
- A not-due fire with nothing ready stays a fire-log line only.
- `validateScheduleLine`: `session` ∈ `A | B | C | D | null`.
- Prompts: `skills/automation-review/scheduled/prompts/session-{c,d}.md`, exact commands, test-pinned like A and B.

## Owner answers (2026-11-20)

- **Q1 Jira fields:** "i think it needs to be confirmed with the owner itself, however, label must be ai-discovered." → F4
  "Jira fields".
- **Q2 Existing ticket found:** "link + add a comment" → F4 step 2.
- **Q3 Before the draft PR:** local headless green run and CI rerun on the fix branch: "yes" → F5.
- **Q4 Profiles and cap:** "both now", "cap at 3 fixes per run at most" → Switches, F5.
- **Q5 Fix after approval** (proposed after the owner asked, confirmed "confirm Q5"): approve, then fix; review on by
  default; `approved-draft` mode → Objective, F3 "Fix approval", F5.

## Testing strategy

- Pure: `actionsFor` table (every row above, both modes); approve gate for `--for fix` / `--for jira`; contract validation of
  `cases[].actions`, `jira-linked`, `fix-opened`; render of the Action column and card row; scorecard hand-report / summary
  parsers still read the table.
- `run.sh file`: fake jira-cli on PATH (search hit → linked + one comment, no create, no second comment; miss → create + attach;
  failure → result file, no outcome); refuses without approval or with `handoff.jira` unset; refuses a ticket JSON with a
  placeholder or a password; `ai-discovered` always in the labels.
- `run.sh fix-record`: fake `gh` (draft → recorded; not draft → refused).
- qa-wdio-fix-jobs unattended mode: plan authorization excludes assertion and flagged kinds; a flagged scan → `proposal-only`;
  a red local run → no PR.
- `scheduled.sh`: sessions C and D ordering, the cap of 3 and the skips with a fake `claude`.
- Live: one approved FAIL PRODUCT filed (or linked + commented) and shown in the re-rendered report; one approved SCRIPT
  finding → draft PR shown.

## Boundaries

- Always: approval before filing or fixing; draft PRs only; one writer per fact; evidence paths in every ticket, comment and PR;
  label `ai-discovered` on every filed ticket.
- Ask first: a new action kind; acting without approval; non-draft PRs; raising `maxPerRun` above 3; a new Jira field default.
- Never: change an existing ticket beyond one evidence comment; merge; implement an assertion / timeout / retry / skip change
  without the owner's approval of that change.

## Success criteria

1. Every case in `review-summary.json` has `actions`, and the report's Action column agrees with it.
2. An approved FAIL PRODUCT ends `filed` or `linked` with the key in the report, without a person at the keyboard.
3. An approved SCRIPT finding in an `approved-draft` profile ends `draft-pr`, `proposal-only` or `failed`, never with an
   unapproved assertion or flagged change in the PR; an unapproved one is never attempted.
