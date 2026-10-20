---
name: qa-wdio-fix-jobs
disable-model-invocation: true
description: Fix failing Library WDIO Jenkins jobs by changing oracles, not freezing inventory. Human-invoked only.
version: 0.1.0
command: bash skills/qa-wdio-fix-jobs/scripts/run.sh
---

## Preamble (run first)

```bash
# <!-- qa-skills-telemetry -->
python3 -c 'import time;print(int(time.time()*1000))' > "/tmp/.qa-skills-tel-qa-wdio-fix-jobs" 2>/dev/null || echo "$(date +%s)000" > "/tmp/.qa-skills-tel-qa-wdio-fix-jobs" 2>/dev/null || true
_QS_HOME="${QA_SKILLS_HOME:-$HOME/.qa-skills}"
_UPD=$("$_QS_HOME/bin/qa-skills-update-check" 2>/dev/null || true)
[ -n "$_UPD" ] && echo "$_UPD" || true
```

**BLOCKING REQUIREMENT**: If output contains `UPGRADE_AVAILABLE`, stop and read
`${QA_SKILLS_HOME:-$HOME/.qa-skills}/skills/qa-skills-upgrade/SKILL.md` before anything else.

# qa-wdio-fix-jobs

Fix failing Library WDIO Jenkins jobs by changing oracles, not freezing inventory.
Human-invoked only (`disable-model-invocation: true`).

- Methodology: [references/methodology.md](references/methodology.md)
- Plan template: [references/plan-template.md](references/plan-template.md)
- Fix-attempt evaluation: never write attempt JSON by hand. Record the events
  below; `bin/qa-skills run qa-progress status --input <JSON>` with
  `"views": ["fix-attempts"]` in the input derives one [eval/fix-attempt.schema.json](eval/fix-attempt.schema.json) 1.1
  record per attempt, with a null plus a reason for anything not recorded (see
  [eval/MAPPING.md](eval/MAPPING.md); [eval/example-record.json](eval/example-record.json)
  is the earlier hand-written 1.0 shape). Review it with
  [eval/review-checklist.md](eval/review-checklist.md).

## Assertion changes need explicit approval (hard rule)

Never change a spec's assertion without the human's explicit approval for that
specific change. This covers expected values, what is asserted, the assertion's
direction, and replacing a check with a weaker or different one. Approving the
overall fix plan does not count. List each proposed assertion change separately
in the plan, with the before and after and the reason, and leave it out of the
implementation until the human approves it. Fixes to waits, locators, and
interaction steps don't need this extra approval.

## Where to invoke

Start this from a **web-dossier** session (the WDIO worktree). Spec and page-object
edits stay there. Do not open a qa-skills-only chat and try to patch WDIO.

The human types the skill name. Agents must not start it from "Jenkins is red" or
"WDIO failed".

```
/qa-wdio-fix-jobs
jobs: LibraryHomePage_WDIO, ColorThemeDark_WDIO, ColorThemeRed_WDIO, GlobalSearch_Filter_WDIO
exclude: LibraryE2E_Language_WDIO
```

Job URLs from `web_dossier_ci` are fine instead of names.

If `/qa-wdio-fix-jobs` is not a registered slash command in this session, the human
still names the skill. Read `SKILL.md` from the primary qa-skills checkout
(`QA_SKILLS_MAIN_ROOT` or `${QA_SKILLS_HOME:-$HOME/.qa-skills}`) and follow it.

**Two CWDs (do not mix):**

| Work                                                      | CWD                                                                                       |
| --------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| `jenkins.mjs` / extract / CI `build`                      | primary qa-skills checkout (`QA_SKILLS_MAIN_ROOT`) so `.env` and `skills/jenkins` resolve |
| WDIO spec/page-object edits + local `HEADLESS=1 npx wdio` | the current web-dossier worktree `tests/wdio`                                             |

`bin/qa-skills link` makes the slash command available from web-dossier; linked
skills inherit the _other_ repo CWD, so still `cd` to qa-skills for Jenkins HTTP.
Never curl Jenkins.

## When to use

| Use                                                                                                           | Do not use                                           |
| ------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| Failed Library WDIO Jenkins jobs whose oracles froze inventory, leaked objects, or photographed the live grid | Product UI bugs (fix the app, not the test)          |
| Human pasted job names/URLs and typed this skill                                                              | `LibraryE2E_Language_WDIO` unless the human named it |
|                                                                                                               | `qa-wdio-author` — writing new WDIO coverage         |

All Jenkins HTTP goes through `skills/jenkins/scripts/jenkins.mjs` (never curl).
Use `--ci web_dossier_ci`. Dry-parse a saved console with:

```
bash skills/qa-wdio-fix-jobs/scripts/run.sh extract --console-file <path>
```

Run root is the primary checkout (`QA_SKILLS_MAIN_ROOT` override):
`output/qa-wdio-fix-jobs/<job>/`.

At setup and every resumed session, verify the selected web checkout's repository
guard from the primary qa-skills checkout:

```
bash skills/qa-wdio-fix-jobs/scripts/run.sh hook status --worktree <web-dossier-path>
```

If status is missing, run the same command with `hook install`, then require a
passing status. The hook protects ordinary commits; the fresh `validate` command
below remains mandatory at each gate.

## Recording (automatic, before work)

Save each repair start before extract, from the primary checkout. One task per
failed job/TC obligation; the human needs no second capture command:

```
bash skills/qa-wdio-fix-jobs/scripts/run.sh record --input <event.json>
```

Event `kind`: `task-start` (with `obligation`; a `wdio-job-failure` names `failedTc`
or the extracted `failedTcs`, leaving `failedTcs` out when the extractor finds none;
the batch must rerun both) first, then `session`, `attempt-start`
(`initial` or `evaluation-feedback` only), `resume`, `commit`, `ci-rerun`,
`checkpoint`, `candidate`, `safety-scan`, `rerun-batch`, `interruption`, `contribution`, `pr-link`,
`usage` and `task-end` (`no-code`, `no-pr`, `failed`, `abandoned`, `candidate-produced`).
Use a stable `eventId` so a retry is a no-op. Record human diagnosis, how-to or
expected-behavior guidance as a `contribution`. If a save fails, keep the returned
`pendingImport` and retry it.

Roadmap fields (ADR-0039/0040), recorded only when known and never guessed:

- `task-start`: `specFile`, `errorType` (`locator|timeout|assertion|data|env|crash|other`),
  `errorExcerpt` (≤500 characters), `automationCommit`, `productBuild`, `jenkinsBuildUrl`.
- `attempt-start`: the `model` and `effort` that actually ran.
- `candidate`: `filesTouched`, `linesAdded`, `linesRemoved`, `patchDigest`.
- `rerun-batch` (step 5): `candidateRevision`, `configuration` (`tests`, `build`,
  `environment`), exactly three `runs` (`result`, `retries`, `visibleFailures`),
  `siblingResult` (`pass|fail`) and `receiptRef`.
- `usage`: only what the session runtime reports (`turns`, `tool-calls`,
  `tool-call-errors`, token categories, `wall-time-seconds`). Unreported usage stays
  unrecorded and shows as null with a reason.
- `grok usage <session-id>` maps onto `usage` events with `status: reported`. It
  prints JSON whose session totals sit in the top-level `session` object; ignore the
  `turns` rows and `modelUsage`. Record each category with `cumulative: true`,
  one `meterId` per session (`meterId: grok:<session-id>`), `usageId: <session-id>:<category>`,
  `eventId: usage:<session-id>:<category>:<read>` (`<read>` is 1, then 2, 3 for each
  re-read), `allocation: { "task": "<taskKey>" }` and `unit`: `tokens` for token
  categories, `turns` for `turns` and `user-turns`, `USD` for `cost-usd`. Usage counts
  for an attempt only when the task has exactly one attempt; with more, the
  fix-attempts view shows it as not attributable. Always read `grok usage` once, after the session
  ends; an earlier complete total could otherwise survive a later incomplete one and
  look covered.
  - `costUsdTicks` / 1e10 → `cost-usd` with `unit: USD`, `costSource: reported` and `costModel` = `primaryModelId`
    (USD = `costUsdTicks` / 1e10); never price tokens yourself.
  - `primaryModelId` missing → skip `cost-usd`, so the fix counts as not covered for cost;
    still record tokens, turns and user-turns.
  - `modelCalls` → `turns`.
  - `turnCount` → `user-turns`, never `turns`.
  - `turns` and `user-turns` amounts are whole numbers (integer ≥ 0); a fraction is refused.
  - `inputTokens` → `input-tokens`, `outputTokens` → `output-tokens`,
    `cacheCreationTokens` → `cache-tokens`, `reasoningTokens` → `reasoning-tokens`;
    leave `totalTokens` out so no token is counted twice.
  - `cachedReadTokens` is inside `inputTokens` and `reasoningTokens` inside `outputTokens`;
    `cachedReadTokens` is not recorded, and the report's tokens = `input-tokens` + `output-tokens`,
    which equals grok's own `totalTokens`, so cached-read and reasoning tokens are never added to it;
    whether `cacheCreationTokens` sits inside `inputTokens` is unverified (it was 0 in all 34 live sessions).
  - `apiDurationMs` is not recorded.
  - `No usage recorded` (an error, exit 1) → record nothing for that session, not zeros.
  - `usageIsIncomplete: true` → record no usage for that session (no tokens, turns,
    user-turns or cost); the fix counts as not covered.
  - `costIsPartial: true` with complete usage → skip `cost-usd` but record tokens,
    turns and user-turns; `cost-usd` stays `reported` only, with no other status.
  - An absent `usageIsIncomplete` or `costIsPartial` means false (no live session has shown either;
    the flag-true path is checked in T11-05c (#1027)).
  - A missing or renamed field → no event for that category, never 0.
  - Resumed session (ruling L1): resume without `--fork-session` so the session id stays
    the same, then re-read `grok usage <session-id>` at the end of the resumed session
    under the same `meterId` and `usageId` (next `<read>`); a complete re-read replaces
    the earlier totals; it is never added to them. `usageIsIncomplete: true` on a re-read →
    record a valueless marker per category (`incomplete: true`, no `amount`, `status`,
    `unit` or cost fields), so the fix counts as not covered; never keep the earlier
    total or store a partial number. `costIsPartial: true` on a re-read → the same marker
    for `cost-usd` only.
  - The totals appear in the report: Turns to success, User turns per accepted fix,
    Tokens per accepted fix, Cost per accepted fix (USD) and the usage blockers; and in
    the fix-attempts view: `process.turns`, `user_turns`, `tokens_in`, `tokens_out`,
    `cost_usd`, `cost_source`, `cost_model`.
  - Live check (T11-05b): these names were checked against 34 live sessions on 2026-10-20
    (grok 1.0.25) and match, except `usageIsIncomplete` and `costIsPartial`, which no live session
    carried; if a field stops matching, skip it and report it.

## 1. Extract

Fetch job defaults, the failed build, and console:

```
node skills/jenkins/scripts/jenkins.mjs --ci web_dossier_ci job --job "<job>"
node skills/jenkins/scripts/jenkins.mjs --ci web_dossier_ci status --job "<job>" --last
node skills/jenkins/scripts/jenkins.mjs --ci web_dossier_ci console --job "<job>" --last
```

Record `Branch`, `ConfigFile`, `ExtraArgs`, `webServerUsername`, `MaxRetry`,
`TOLERANCE`, `tester`, and `--baseUrl=` from the npm line. Parse Failed Summary
→ failed TCs only (`Failed test cases:`). Do not add passing TCs from XML.

**Done when:** `parseFailedBuild` has parameters, `baseUrl`, `testerUsername`,
`failedTcs`, `spectreUrls`, and `assertionLines` for this build.

## 2. Diagnose

For each failed TC, read the spec purpose and assertion; if there is a
screenshot, inspect Spectre. Classify `isolation leak` | `frozen inventory/catalog`
| `redundant snapshot` | `real wait/auth`. Then read the WDIO instructions and
write `context/source_inventory.json` with `checkout_root` and `wdio_paths` for
the inspected specs, page objects, and page-builder/import wiring. Use that
inventory as the bounded input for owner discovery. Record `reuse_existing`
when an owner method already fits, `extend_existing` for the smallest addition
to that owner, and `new_surface` only with evidence that the UI surface itself
is new. Write those reviewed decisions to `context/page_object_reuse.json`,
grounded in the inventoried paths. Fill the diagnosis and reuse tables. Do not
implement yet.

**Done when:** `source_inventory.json` records the checkout and inspected WDIO
paths, `page_object_reuse.json` grounds every reuse decision in that inventory,
and every failed TC has a row with purpose, failure reason, snapshot need, and a
proposed stable oracle.

## 3. Plan halt

Write `work/fix_plan.md` and `work/fix_plan.json` from
[references/plan-template.md](references/plan-template.md).
It must include the local HEADLESS command with extracted `baseUrl` + tester +
`tcList`, and the CI retrigger with `Branch=<web-dossier fix branch>`, the same
`tcList`, and stored `ExtraArgs`. Render the reuse table with the human plan.
STOP until a human approves both. After that approval, record the current
`authorization_digest`, `human_plan_sha256`, and `reuse_digest` in
`fix_plan.json`; an approval flag without matching digests has no authority.

**Done when:** both plan files and `page_object_reuse.json` exist, their permitted
paths/operations and canonical steps agree, and the human-approved digests match.

## 4. Implement

Approved oracle/isolation only. Isolation by target id. Oracles are probe
behavior, never `count === N` of the whole library. Snapshots only for
chrome/panels, never the live item grid.

Before implementation completion or any commit or push, run:

```
bash skills/qa-wdio-fix-jobs/scripts/run.sh validate \
  --worktree <web-dossier-path> \
  --spec <repo-relative-spec> \
  --reuse-evidence <run-dir>/context/page_object_reuse.json \
  --plan <run-dir>/work/fix_plan.json
```

Repeat `--spec` for every approved spec. Exit 0 is required. This checks the
current source, actual changed path operations, approved reuse owners, hook
status, and the checkout-local repository checker.

**Done when:** the diff matches the approved table and nothing else.

## 5. Local green

Before the reruns, scan the committed candidate from the primary checkout. The scan
is read-only and refuses uncommitted changes, untracked files that are not
gitignored, and an empty patch:

```
bash skills/qa-wdio-fix-jobs/scripts/run.sh scan --worktree <web-dossier-path> --base <base-ref>
```

Record its `safetyScan` output as one `safety-scan` event. Its flags
(ADR-0039 §5) are review aids for the reviewer, not a verdict. A new candidate
needs a new scan. An explicit timeout literal up to 30 s (or up to the largest timeout
the file removes) on a newly added `waitFor*(...)` call does not flag (a diff hunk that
removes no wait adds new waits); a larger one does. Raising or adding a timeout on an
existing wait, and any other added timeout literal larger than every removed one
(config, globals), flags `timeout_increased`, since no default is read. Remaining gap:
a wait deleted in one hunk and re-added in another with a larger timeout within those
limits does not flag. Timeouts set through variables, `1e4` literals or
`this.timeout(n)` are not detected. Accepted false
positives: any `/*` added in a spec (JSDoc included) flags `test_skipped`, and any changed line
mentioning `retr` in a `wdio*.conf.*` (`SKIP_VERSION_RETRIEVAL` included) flags
`retry_added`. A strict matcher replaced by a weak one in the same hunk of a spec
(a multi-line `since(...).expect(...)` chain included) flags `assertion_loosened`.
Gitignored files are not scanned, and the catch, block-comment and chain-matcher
rules apply only to `.spec.*` files.

From web-dossier `tests/wdio`, run the extracted `tcList` three times on the
exact candidate revision, against the extracted `baseUrl`, with the same build,
environment and configuration. Run the fresh `run.sh validate` command before each
local run. A run is clean only when those TCs show `👉✅` with no retry and no
visible failure. Then run the other tests in the same spec (the siblings) on that
candidate. Record the batch as one `rerun-batch` event: the three runs and the
sibling result. A new candidate needs a new batch.

**Done when:** the recorded `rerun-batch` is 3/3 clean with siblings passing.
2/3 is flaky, not a success; fewer than 2/3 is failed.

## 6. CI green

Push the web-dossier branch. `jenkins.mjs build` each job with `Branch` +
`tcList` + `ExtraArgs` (empty string if the stored default is empty); watch
`SUCCESS`; retrigger once more. Run fresh validation before each CI trigger and
before commit or push; a prior receipt cannot authorize later source changes.

**Done when:** two consecutive Jenkins builds are `SUCCESS` with that
ParametersAction identity.

## 7. Owner review (end of session)

At the end of every fix session that produced a candidate, read the review card from
the primary checkout: `bin/qa-skills run qa-progress status --input <JSON>`, where the
JSON file holds the view and `asOf` (the current time, ISO 8601 with offset; without
`asOf` the request is refused with `INVALID_REQUEST`), for example:

```json
{"views": ["review-queue"], "asOf": "2026-10-19T21:40:00+08:00"}
```

Show the task's `card` as written, in checklist order:
flags → diff summary → 3/3 and siblings → verdict / root cause / fix quality
([eval/review-checklist.md](eval/review-checklist.md)). Never fill in or suggest the verdict, root
cause or fix quality; ask the owner and wait for the answer. Then record exactly what
the owner said:

```
bin/qa-skills run qa-progress review-fix --input <JSON>
```

The input names `now`, `actor` and `reviewer` (both the owner, never the agent),
`owner`, `taskKey`, the card's `candidateRevision` and `expectedRevision`, the
owner's `verdict`, `rootCause` and `fixQuality`, `reviewSeconds` (from showing the
card to the answer), `sourceRef` (the chat message reference of the owner's answer)
and an optional `note` (≤200 characters). The reviewer must be the one the owner set
once in `QA_PROGRESS_APPROVED_REVIEWER` (owner step O3a: the primary checkout's
`.env`, `~/Documents/Repository/qa-skills/.env`). `bin/qa-skills` sources that `.env`
before node starts, so its value overrides an exported `QA_PROGRESS_APPROVED_REVIEWER`;
the first `.env` file that exists wins, so `~/.qa-skills/.env` is read only when the primary checkout has no `.env`;
otherwise, or if it is unset, the answer is refused with `HUMAN_REVIEWER_REQUIRED`.
This check proves policy, not identity: the agent must only ever record the owner's
own answer. If a save fails, re-send the original `review-fix` input (not the
returned `pendingImport`) unchanged, including `now`; a rebuilt input with a new `now`
is refused with `STALE_REVISION` once the first attempt has saved. If the owner does not answer, record nothing: the fix stays `pending` in the queue and can be reviewed
later from any session on HANM8031-B. `STALE_REVISION` means a newer candidate or
review exists: read the queue again. A correction is a new `review-fix` with
`expectedRevision` set to the current `revision`; it appends a revision and never
edits the earlier one.

## Telemetry (run last)

```bash
"${QA_SKILLS_HOME:-$HOME/.qa-skills}/bin/qa-skills-telemetry" "qa-wdio-fix-jobs" "success" --source "skill-tool" 2>/dev/null || true
```

Replace `success` with `error` or `unknown` as appropriate.
