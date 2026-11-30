---
name: qa-wdio-fix-jobs
disable-model-invocation: true
description: Fix failing Library WDIO Jenkins jobs by changing oracles, not freezing inventory. Human-invoked only.
version: 0.2.0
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
- Measurement: a direct run writes its own `wdio_fix_run` task metrics records (see [Metrics](#metrics)):
  cost, time, the approval waits and the owner's minutes per approved plan. It also leaves session stamps,
  a step trace and, via `record-pr`, the PR link; `harness-scorecard` judges the outcome from the PR (matched
  on GitHub when unrecorded) and later Jenkins results (ADR-0044 and its 2026-11-22 amendment, ADR-0052).

## Assertion and risky changes need explicit approval (hard rule)

Never change a spec's assertion without the human's explicit approval for that
specific change. This covers expected values, what is asserted, the assertion's
direction, and replacing a check with a weaker or different one. Approving the
overall fix plan does not count. List each proposed assertion change separately
in the plan, with the before and after and the reason, and leave it out of the
implementation until the human approves it.

The same applies to every change the safety scan (step 5) flags: added sleeps or
long waits (`wait_or_sleep_added`), added or raised timeouts (`timeout_increased`),
added retries (`retry_added`), skipped tests (`test_skipped`) and edits outside
`tests/` (`product_code_touched`). They can hide a real product slowdown or failure,
so each one needs its own approval and its own `authorization.assertion_changes`
entry naming the flag (the key name is historical; it holds every approved risky
change). A flag no approved entry names is reported unapproved in the PR. Locator
and interaction-step fixes, and new waits the scan does not flag, don't need this
extra approval.

Each such approval is a halt like the plan halt (step 3). Before you stop, run
`run.sh plan-review open --run-dir <run-dir>`. When the human approves, add the
`authorization.assertion_changes` entry and record the new approval digests and
`approved_at` in `fix_plan.json` (a new `authorization_digest` starts a new metrics round).
Then run `run.sh plan-review close --run-dir <run-dir>`, ask the owner how many minutes it
took, and record them, naming the round the owner was asked in:

```
node lib/task-metrics/cli/effort.mjs --run-dir <run-dir> --skill qa-wdio-fix-jobs --activity assertion-approval --minutes <n> --round '<folder>@<digest8>'
```

`<digest8>` is the 8 hex digits after `sha256:` of the `approval.authorization_digest` that
was in `fix_plan.json` when you asked (before you recorded the new one), or `draft` when no
plan was approved yet.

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
`output/qa-wdio-fix-jobs/<job>/`. As soon as you have chosen a run folder, before extracting anything,
create it and stamp the session start from the primary checkout (once per run folder and session, also
when you resume), so the diagnosis and planning work counts in the run's metrics:

```
mkdir -p <run-dir> && bash skills/qa-wdio-fix-jobs/scripts/run.sh begin --run-dir <run-dir>
```

At setup and every resumed session, verify the selected web checkout's repository
guard from the primary qa-skills checkout:

```
bash skills/qa-wdio-fix-jobs/scripts/run.sh hook status --worktree <web-dossier-path>
```

If status is missing, run the same command with `hook install`, then require a
passing status. The hook protects ordinary commits; the fresh `validate` command
below remains mandatory at each gate.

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

Dispatch this step to the `wdio-fix-diagnoser` agent (Opus, effort high, pinned in its `.agent.md`). It reads
the specs and screenshots in its own context, so the main session keeps only the result. Keep the first line
`WDIO_FIX_STAGE=diagnose`: it prices the agent on the `diagnose` step.

```text
Agent({ subagent_type: "wdio-fix-diagnoser", description: "<job> diagnose",
        prompt: "WDIO_FIX_STAGE=diagnose\nRUN_DIR=<run-dir>\nWORKTREE=<web-dossier-path>\nREPO=<repo root>\n<step-1 extract facts: job, build, baseUrl, failedTcs, spectreUrls, assertionLines>" })
```

(Copilot: `runSubagent({ agentName: "wdio-fix-diagnoser", … })`; Codex: the `wdio-fix-diagnoser` role.) Read its
`work/diagnosis.md` and the two context files, then write the plan yourself (step 3). The plan and the approval
stay in the main session.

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
STOP until a human approves both. Right before you stop, open the approval gate:

```
bash skills/qa-wdio-fix-jobs/scripts/run.sh plan-review open --run-dir <run-dir>
```

After that approval, record the current `authorization_digest`, `human_plan_sha256`,
`reuse_digest` and `approved_at` in `fix_plan.json`; an approval flag without matching
digests has no authority. Then close the gate, ask the owner how many minutes the
review took, and record the answer (both best effort: a failed call never blocks the run):

```
bash skills/qa-wdio-fix-jobs/scripts/run.sh plan-review close --run-dir <run-dir>
node lib/task-metrics/cli/effort.mjs --run-dir <run-dir> --skill qa-wdio-fix-jobs --activity plan-approval --minutes <n> --round '<folder>@draft'
```

`<folder>` is the run folder's name. Record one entry per owner answer: an answer that
approves the plan and its listed assertion changes together is one `plan-approval` entry.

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
bash skills/qa-wdio-fix-jobs/scripts/run.sh scan --worktree <web-dossier-path> --base <base-ref> --run-dir <run-dir> > <run-dir>/work/safety_scan.json
```

Keep the latest scan in `work/safety_scan.json`; step 7 reads it. Show its `safetyScan` flags to the human next to the approved assertion table. The flags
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
candidate. Note the three runs and the sibling result in the run folder's work notes.
A new candidate needs a new batch.

**Done when:** the rerun batch is 3/3 clean with siblings passing.
2/3 is flaky, not a success; fewer than 2/3 is failed.

## 6. CI green

Push the web-dossier branch. `jenkins.mjs build` each job with `Branch` +
`tcList` + `ExtraArgs` (empty string if the stored default is empty); watch
`SUCCESS`; retrigger once more. Run fresh validation before each CI trigger and
before commit or push; a prior receipt cannot authorize later source changes.

**Done when:** two consecutive Jenkins builds are `SUCCESS` with that
ParametersAction identity.

## 7. Pull request

Write the PR prose to `<run-dir>/work/PR.md`, then finalize it from the primary checkout:

```
bash skills/qa-wdio-fix-jobs/scripts/run.sh pr-body --run-dir <run-dir> --job <job> --build <failed-build> \
  --scan <run-dir>/work/safety_scan.json [--tc-not-fixed <id>=<reason>]... [--jenkins <ci-build-url>]... [--jira <key>]
```

Open the PR only from that file (`gh pr create --body-file <run-dir>/work/PR.md`) and never
hand-edit the block. Then run `run.sh record-pr --run-dir <run-dir> --url <PR URL>` (writes `events/pr-link-*.json`
and then the run's [metrics](#metrics) records; refuses a run dir outside `output/qa-wdio-fix-jobs/` or an automation-review `handoff/fix/<slug>/` folder).
The body always carries one `ai-qa/v1` results block (the retired results-block parser's format, extended): the TCs fixed (default: the plan's selected cases) and
not fixed, job and build, the plan approval with `authorization_digest` and `human_plan_sha256`,
the approved `assertion_changes` from `fix_plan.json`, and every safety-scan flag in the diff
with whether an approved assertion change on that path names it. `harness-scorecard` joins the PR to its TCs and judges
unapproved risky changes from it. A re-run replaces the block; a refused build (failed scan,
malformed `ai-qa` fence, secret-shaped value) writes nothing. Re-scan and re-run `pr-body`
after any new commit.

**Done when:** `pr-body` exits 0 and the PR was opened with that body.

## Approved-draft mode (automation-review approved fixes)

ADR 0055 and its 2026-11-21 amendment. The human path above is unchanged: the skill stays human-invoked, and every
command without `--mode` behaves as before. `automation-review` runs these verbs for one owner-approved case
(`run.sh approve --for fix`) from its CLI, never from an agent: `run.sh fix` / `run.sh fix-resume` from any session,
or its scheduler around session D. The fix agent only writes the plan, the evidence, the PR prose and the
change in the fix worktree. The owner's approval of the case stands in for the step-3 halt, for
**locator and interaction-step changes only**. Every verb takes `--mode approved-draft --case <caseId>` and nothing
else; the paths, branch, base, repo, CI label and job are derived from the case (`lib/qa-review/fixContextIo.mjs`),
and `AUTOMATION_REVIEW_SESSION_CASE` refuses any other case. The limits are code, not prompt:

- the plan (`work/fix_plan.json`) carries `approval: { mode: "approved-draft", areview_run, case_id, approved_at }`
  bound to the case, its run and the `sourceRevision` the worktree verb recorded, and
  `proposals: [{ kind: assertion | flagged | other, flag?, summary }]` for every change it may not make;
  `run.sh validate --mode approved-draft` refuses any `assertion_changes` entry, a `delete`, a config change and any
  declared path that is not a selected spec (`tests/wdio/specs/**/*.js|ts`) or a page object
  (`tests/wdio/pageObjects/`); an undeclared change stops before the worktree's own checker scripts run;
- `validate`, `candidate`, `local-run` (before and after every run) and `publish` first check the worktree's `.git`
  pointer and `node_modules` hash against `work/worktree.json`; every git call runs against the recorded gitdir
  (`GIT_DIR` / `GIT_WORK_TREE`) with `core.fsmonitor=false` and `core.hooksPath=/dev/null`, and the repository's hook /
  checker scripts get a scrubbed environment (no credentials, no `HOME`);
- `run.sh candidate --mode approved-draft` commits only after that validation, scans the committed candidate
  (`work/safety_scan.json`), refuses a credential in the patch (`failed`) and ends the attempt `proposal-only` on any
  scan flag or changed assertion line;
- `run.sh local-run --mode approved-draft` needs the script-written `work/candidate.json` at HEAD, the recorded
  worktree `.git` pointer and `node_modules` hash, takes the base URL and tester from the case's redacted console, and
  runs the plan's TCs headless three times with a scrubbed environment (fewer than 3 clean runs is `failed`), under the
  macOS sandbox (`sandbox-exec`, ADR 0055 option A): home reads denied except the worktree and the evidence folder,
  writes only to the worktree (never its `.git` pointer, `tests/wdio/node_modules` or `tests/wdio/scripts`) and a temp
  dir, network only to localhost (minus the ports other processes already listen on) and an egress proxy that admits
  the case's Library host, keychain, LaunchServices opens, Apple events and `open` / `osascript` denied; Chrome with
  `--no-sandbox` (the outer sandbox replaces its own) through a chromedriver shim. Without `sandbox-exec` the run is
  refused;
- `run.sh publish --mode approved-draft` asks automation-review first (`run.sh fix-record --run <dir> --case <id> --check`),
  recomputes the gate, refuses a password, local path or token in `work/PR.md` or any proposal summary, reads the CI
  parameters before pushing, pushes only `areview/<profile>/<job>-<tc>` with `--no-verify --force-with-lease`, reruns
  the failed job on that branch and opens the PR with `gh pr create --draft` in origin's own repository (body:
  `work/PR.md` + proposals + evidence paths + CI link), checked to be a draft. It never merges or marks a PR ready.
- `run.sh worktree --mode approved-draft` makes the fresh worktree first (never removes another branch's worktree).

Exit 0 means go on (`worktree`, `validate`, `candidate`, `local-run`) or a draft PR (`publish`); exit 3 is the
attempt's end with its `status` (`proposal-only`, `failed`, `refused`) and `reason`; exit 1 is usage.
Both modes: stamped verbs write `receipts/` and `trace.jsonl` steps in the run folder (`--run-dir`/`--plan`, or `handoff/fix/<slug>/`).

## Metrics

A direct run writes one `qa-task-metrics/v1` `wdio_fix_run` record per round to `<run-dir>/metrics/`
(one file per round; older versions stay in `metrics/versions/`). A round is one approved fix plan,
identified by its `approval.authorization_digest`: the work before the first approval is round
`<folder>@draft`, and each new digest (a re-approved plan, an approved assertion change) starts round
`<folder>@<digest8>`. Earlier rounds are kept from the folder's existing records, because
`work/fix_plan.json` holds only the current approval.

- **When:** `record-pr` writes the records after recording the PR, and you run
  `bash skills/qa-wdio-fix-jobs/scripts/run.sh metrics --run-dir <run-dir>` from the primary checkout as
  the last step before "Telemetry (run last)", for every run folder of the session, PR or not.
  `--dry-run` prints the records and writes nothing. Both are best effort and never block the run.
- **What:** one attempt per stamped session (from `run.sh begin` and the stamped verbs to the
  `metrics` verb, which stamps the session end), and steps for the trace stages, the `plan-review`
  gate and `(between steps)` (the editing work). The verdict is `pr-opened`, `proposal-only`,
  `failed` or `in-progress`; the context has the jobs, `failed_tc_count`, `build` and `pr_count`.
- **Cost:** only from a Claude transcript. A Codex session makes the round's cost `unavailable`
  (every cost null, never a guess); its tokens are kept only when the runtime reported them.
- **Owner time:** the gate clock (`context.gate_wall_seconds`) is the closed `plan-review` time in
  `trace.jsonl`; the owner's minutes come from `metrics/human-effort.jsonl`, written by
  `lib/task-metrics/cli/effort.mjs` (`plan-approval` at step 3, `assertion-approval` at each
  assertion or risky-change approval).
- An approved-draft `--case` folder gets no record: automation-review's `script_fix` records cover it.

The harness scorecard reads only these records, never the session logs.

## Telemetry (run last)

```bash
"${QA_SKILLS_HOME:-$HOME/.qa-skills}/bin/qa-skills-telemetry" "qa-wdio-fix-jobs" "success" --source "skill-tool" 2>/dev/null || true
```

Replace `success` with `error` or `unknown` as appropriate.
