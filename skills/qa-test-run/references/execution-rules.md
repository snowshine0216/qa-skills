# Execution rules

## Where to write

Resolve the approved plan at `output/qa-test-plan/<KEY>/test-plan.md` and write each run to `output/qa-test-run/<KEY>/runs/<YYYYMMDD-HHMM>/` in the primary `qa-skills` checkout, laid out as in the [results format](results-template.md). Keep plan and run roots separate; plan links point to the plan under `output/qa-test-plan/`. A selected rerun is a new partial run folder; resuming a paused run continues in the same folder. Resolve the main worktree before writing so managed clones never own durable artifacts: `node skills/qa-test-run/scripts/run-dir.mjs <KEY>` (new) or `run-dir.mjs <KEY> <RUN_ID>` (resume) prints the absolute run dir, and every script, file edit and lane prompt uses that path.

## Before you start

Read the plan through `readPlan(featureDir)` and check it with `isPlanApproved(plan)`. Exact `approved` is the only open status. Do this before browser navigation, object creation, or other live effects. Use the environment named in the plan when it differs from a default.

**Account gate.** Before any fixture, lane, or browser work, gate every account the run will sign in with: `bin/strategy-test-account-gate --url <plan env Library URL> --project-id <plan project id> --account QA_LANE_1 --account QA_LANE_2 …` (one `--account` per lane, plus any other slot the plan uses). It signs each account in once, reads its own session privileges, and rejects any account holding Bypass all object security access checks (16) or Bypass schema objects security access checks (61), because such an account never meets an ACL check and hides ACL and multi-user defects. If it exits non-zero, do not start the run: record one run-level `B-NN` setup blocker that lists the `REJECTED`/`ERROR` lines, leave every case `not run`, and ask the user for non-bypass accounts. Never substitute another account or lower the lane count on your own.

Mark every case the plan labels manual, owner-only, or out of scope as `not run` with an `X-NN` excluded record before execution starts. Those cases never become blocked.

Resolve existing objects through `strategy-object-inventory`; inventory presence establishes only recorded capabilities and the recorded `grid` layout (see the inventory SKILL.md). After reopening a reused or created fixture, record its observed `grid` with `source: "run"` so the next run need not scan. Create shared `to-create` objects once, before any lane starts, reopen each, verify its capability on the case's surface, and record it with `strategy-object-inventory`. Record only objects built new: a duplicate of an inventoried object (a per-case copy, a `…_Copy` save) is not recorded. Shared fixtures stay read-only for the rest of the run. An inaccessible or unverifiable fixture is one setup blocker for the cases that need it.

Load `strategy-test`, `playwright-cli`, and `strategy-object-inventory`. Read `login.md`, `waits.md`, and only the object-type topics needed by the plan. If a real failure needs diagnosis, load `diagnosing-bugs`.

## Lanes and the coordinator

The plan's `Run order` section lists groups as `parallel` or `serial` with `after:` dependencies. Run its parallel groups across lanes: 4 lanes by default, at most 5, and never more than the lane accounts available. A plan without `Run order` runs in one lane. Each lane signs in with its own account (`QA_LANE_n_USER`) and works in its own test subfolder; it copies any shared fixture it must change.

**Shared server state.** Lane browsers are isolated; server-side state is not. Lanes that save the same object overwrite each other, and some state that looks like a preference is stored on the object (report-editor panel layout is committed by Save). Per-user state, such as remembered personal prompt answers or a dossier's last-viewed page, leaks across lanes that share one user. So: give every lane a distinct user, never put two scenarios that save the same shared fixture in parallel groups (copy it per case, or serialize them), and assert the starting state at the top of each case instead of assuming documented defaults.

Dispatch each lane as a `qa-test-run-lane` agent (Sonnet, effort high, pinned in its `.agent.md`), all parallel lanes in one message: `Agent({ subagent_type: "qa-test-run-lane", description: "lane <n>", prompt: "QA_LANE_<n>\nrunDir=<runDir>\nREPO=<repo root>\nCases: <the lane's case ids, in order>" })` (Copilot: `runSubagent({ agentName: "qa-test-run-lane", … })`; Codex: the `qa-test-run-lane` role). Keep `QA_LANE_<n>` in the prompt: it attributes the lane's cost to `lane-<n>`. Measured once (BCIN-1140): with an explicit click path in the brief, Haiku at low effort matched Sonnet at low effort on observation quality at the same token count; an ambiguous precondition line cost a retry. Scripted REST checks and fixture setup cost no model tokens.

The parent is the **coordinator** and the only writer of `test-results.md` and the reader files under `findings/`. Lanes write their case logs to `audit/cases/TC-NN.md`, save screenshots under `evidence/`, and report raw observations to the coordinator. The coordinator merges the same symptom from several lanes into one finding, assigns lane-neutral IDs (`I-01`, `B-01`, `X-01`), writes the reader reports, and updates the index after every case. Lane names appear only under `audit/`.

## Case loop

For every planned step, act, check the stated observable expectation, then capture a screenshot. Allow at most two recovery attempts for a tool problem; a recovered tool problem becomes a `tool` issue only when it changes how the next person must run the step.

Classify each case by what was observed:

- **pass**: the main path's expected results were all observed. Variants the run did not reach go in the Results Finding cell as `Gaps: <variants>` and in the summary's gap count; gaps leave the result `pass` and never affect exit criteria.
- **fail**: an expectation failed and the written repro reproduced it at least 2 of 3 times. A 1-of-3 observation is a `product (intermittent)` issue; the case takes the result of its remaining evidence.
- **blocked**: the main path could not be completed for a case-specific reason (fixture, permission, plan ambiguity, tool). Link the `B-NN` record for that cause; many cases share one record.
- **not run**: excluded before the run, or never reached because the run paused.

A failure later traced to the wrong object, data, or permissions is a setup blocker; rerun the case after fixing the setup.

**Relayed facts and absence.** A fact another lane reported (a safe toggle, a selector, an API shape) is sibling-reported until this lane observes it; label it so in briefs and logs, and never relay it as verified. Before reporting a control, option or result as absent, show a positive control on the same page or object (the neighbouring control is present, the page is the intended one); an absence without one is a tool or setup problem, not a finding.

**Setup errors.** A server or application error during preparation (an error overlay, a 4xx/5xx response, an `iServerCode`) is a finding, not a setup detour, until it is traced to the wrong object, data, or permissions. Before recovering, capture the screenshot, the failing request (endpoint, HTTP status, `iServerCode`, message) and the exact preceding actions. Give it one replay of those actions on a fresh copy. Reopening the saved copy to continue the case is allowed, but it never closes the finding. A coordinator's choice to work around the trigger still leaves it open, so record it as `product (suspected)` with what is missing. In BCIN-152, two server errors while removing objects from an executed report with derived elements were logged as setup and routed around; BCFR-6858 later escaped with the same trigger family.

**Run-wide outage.** When the environment, login, or a shared account is down for every lane, set `Run state: paused: <cause>`, pause all lanes together, and write one `B-NN` run-level blocker. Cases already started keep their evidence; untouched cases stay `not run` with `run paused (B-NN)` as the reason. Resume in the same run folder once the cause clears.

For a never-started case, its audit case log retains every intended action as `Action: not attempted`, with `Actual: not observed`, zero attempts, and the reason. A setup blocker can be `blocked` with zero actions and attempts; a deliberate exclusion is `not run`.

For a partially executed case that is blocked or stopped, preserve every performed action, timestamps, observed Actual, screenshots, and actual attempt count in its audit case log. Mark only untouched remaining actions `Action: not attempted` and `Actual: not observed`, and say where to resume. If an expectation already failed and reproduced at least 2 of 3, retain `fail`; use `blocked` only when no reproduced failure was observed and remaining work cannot continue. A single observation whose tries were cut short stays a `product (suspected)` issue that lists its missing tries, and the case is blocked under the cause that stopped it.

## Reproducing a product issue

1. Write the minimal **Steps to reproduce** first, in the reader issue format: from login, through the direct URL of a dedicated repro object, to the step marked `Issue here`. When setup is needed, save that object as `BUG_<KEY>_<I-NN>` in the plan's test folder and keep it.
2. Replay those written steps verbatim for each try, at most three tries. One try is a fresh session: sign out, sign in, then hard reload. Fix the written steps when a replay shows they are wrong, then restart the tries.
3. Record `Seen N of M`: N is reproductions and M is the actual number of attempts. List missing tries when M is below 3.
4. Fill the gate in `audit/I-NN.md`: 3 of 3 including the fresh session; setup ruled out (objects reopened and matched to the plan, user rights checked); expected result traced to an acceptance criterion, design, or linked defect; reader report complete. Name a passing neighboring control case when one exists.

Kind follows the gate: all four checks pass → `product (confirmed)`, which enters Defect candidates with Verdict, Reason, and Jira blank. Seen 2 or 3 with a check unmet → `product (suspected)`, which states what is missing. Seen 1 → `product (intermittent)`. Only confirmed issues enter Defect candidates.

## Finishing and resuming

Before finishing or pausing, first set the run state to finished or paused, then run `node lib/qa-plans/cli.mjs validate-run <runDir>` and fix every problem it reports until it is clean: the filing checks apply only to a finished or paused run. Run it after each case as well; it checks the index, every linked finding, and the reader-report rules.

Before finishing or pausing, settle each suspected issue yourself: a fresh-session try that completes the gate makes it `product (confirmed)` and it enters Defect candidates; otherwise drop it with `- Filing: not filed: false alarm (…)` or `- Filing: not filed: by design (…)`. `- Filing: owner decides (…)` is what is left after that, and it goes to the owner. For a finished or paused run, `validate-run` reports `filing-missing` (a product issue with no `- Jira:` or `- Filing:` bullet) and `filing-open` (a `- Filing: open` bullet); see [finding-template.md](finding-template.md).

When resuming, read `test-results.md`, `findings/`, and `audit/` before selecting a case. Preserve finished evidence and every human-edited Verdict, Reason, Approve, Jira, or Spec cell. Never change the approved plan. Put suggested plan corrections in Notes for next time and durable product lessons in `skills/strategy-test/drafts/inbox.md`; synthetic fixtures write no production lesson.

## Candidate operation

After the full reproduction gate, the coordinator runs `node skills/qa-test-run/scripts/candidates.mjs --input <operation.json>` from the qa-skills root. This is the candidate-table writer for insertion, explicit review updates and resume. Keep its input outside tracked source, in the run's own work area:

```json
{"root":"/absolute/qa-skills/output/qa-test-run","runDir":"/absolute/qa-skills/output/qa-test-run/BCIN-1/runs/run-a","id":"DC-1","finding":"[I-1](findings/issues/I-1.md)","severity":"High"}
```

For an existing candidate, omit `changes` to preserve human cells exactly; an intentional review update may supply only `changes.verdict`, `changes.reason`, `changes.jira` or `changes.severity`. A Jira handoff (verdict `real` with `changes.jira`) also writes the same key as a `- Jira:` bullet into the reader issue, right after `- Audit:`, replacing any `- Filing:` bullet; `validate-run` flags a mismatch between the two, or a filed row whose reader issue has no bullet. Use `expectedText` containing the exact previously read report when requesting a stale-write check. A failed operation leaves the report intact; reread and reconcile before retrying.

The operation validates the exact run/finding association and confirmed 3-of-3 finding, then inserts its own clock and a per-row versioned native binding. Keep the full reproduction audit gate above: this operation does not perform reproduction. Preserve its optional First recorded at column and `qa-candidates/v1` comment when updating surrounding results. Existing clocks/bindings are immutable; legacy rows lacking proof stay unproven even when another candidate is inserted in the same table. Run start, findings Recorded text and import time never supply a missing candidate clock. Identity changes, deletion/recreation and caller timestamps are outside the supported update operation.
