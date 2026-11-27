# Spec: qa-test-explore (Bombadil exploration skill) — V1

Status: approved (owner, 2026-11-27). Decision: [ADR 0061](../../adr/0061-qa-test-explore-skill.md). Supersedes the
[T3.7 rotation spec](../2026-11-26-pbt-rotation/SPEC.md). Pilot evidence:
[backtest-results.md](../2026-11-25-formal-integration/backtest-results.md).

## Objective

Give QA an explicitly invoked exploration step that runs after the main testing of a feature and finds defects the
scripted cases missed. It drives the report editor with Bombadil on copies of the feature's objects, checks general,
editor-wide and (when the plan has a behavior model) feature-specific properties, gates every violation class with the
replay tool, and hands confirmed candidates to the owner for triage. It learns from each run. Four pilots on features
under development decide whether it expands to other surfaces (ADR 0061).

User: the QA owner. They invoke it, triage its candidates and approve its improvement proposals.

### Assumptions (correct now or they stand)

1. **Invocation:** `/qa-test-explore` only (`disable-model-invocation: true`). Inputs: `--from-run <runDir>` (a
   finished qa-test-run: environment, build, objects, plan model if any) or `--env <id> --report <id>...`. A Jira
   key is optional (label and cost by feature).
2. **Account and app per environment:** `QA_EXPLORE_<ENV>_LIBRARY_USER` / `QA_EXPLORE_<ENV>_LIBRARY_PASS` in the
   primary `.env`, passing the account gate. Exception (owner, ADR 0061 decision 7): the tec-l-1183620 account holds the
   bypass privileges on purpose; the gate result is recorded per run, and the changed-objects check below applies. A report-mode application is created once per environment (`create-app.mjs`, owner
   approval) and recorded in the environment's inventory.
3. **Budget per invocation:** 2 exploration runs of 10 minutes (one per start object, or two on one), then replays of
   at most 2 unknown classes, with a 90-minute live cap; flags can lower these, raising them needs the owner.
4. **Save:** on by default (owner): allowed on run copies, Save As only into the run folder (ADR 0061 decision 3);
   `--no-save` turns it off.
5. **Bombadil-only:** the tool lists the scripted run's defect candidates next to each Bombadil candidate; the owner
   marks "already found" or "new" in triage. The tool never decides it.

## Tech Stack

Node 22.13+/23.4+ (ESM), Bombadil 0.8.0, Playwright (Chrome channel), bash, vitest. No new dependencies.

## Commands

```bash
/qa-test-explore --from-run <main>/output/qa-test-run/<KEY>/runs/<RUN_ID>      # the normal use, after qa-test-run
/qa-test-explore --env tec-l-1183620 --report <id> [--report <id>] [--key <KEY>] [--no-save] [--minutes 10]
node skills/qa-test-explore/scripts/explore.mjs plan <args>        # what it would run; no login (DRY)
node skills/qa-test-explore/scripts/explore.mjs run <args>         # preflight, copies, runs, classes, replays, postflight
node skills/qa-test-explore/scripts/explore.mjs improve <exploreDir>   # loop B data update + loop C spawn manifest
node skills/qa-test-explore/scripts/explore.mjs triage <exploreDir> --class <id>=<real|noise|tool|lead> [--new|--found]
npx vitest run skills/qa-test-explore
bash tests/qa_test_explore_dry.sh
```

## Project Structure

```
skills/qa-test-explore/SKILL.md                    explicit skill: steps, safety, triage, improvement loops
skills/qa-test-explore/references/                 safety fence, evidence rule, surface profiles, improvement loops
skills/qa-test-explore/profiles/report-editor/     Bombadil spec (moved from the pilot), tuning.json (loop B),
                                                   known/<env>.json (loop A), able-to-fail canary
skills/qa-test-explore/scripts/explore.mjs         CLI (I/O edge)
skills/qa-test-explore/scripts/lib/*.mjs           pure: inputs, run plan, save fence, classes, known match, record,
                                                   live cap, tuning update, improvement manifest
skills/qa-test-explore/scripts/test/*.test.mjs
.github/agents/qa-test-explore-improver.agent.md   loop C subagent (mirrored to .claude/agents, .codex/agents)
tests/qa_test_explore_dry.sh                       dry-run test (no login)
README.md                                          Core skills row + an introduction section
<main>/output/qa-test-explore/<KEY-or-name>/<RUN_ID>/   per run: runs, traces, replays, summary.json, candidates.md,
                                                   proposals.md, safety files
```

## Code Style

The repo's: pure modules, tests in `test/`, I/O only in `explore.mjs` and the runner. For example, the save fence:

```js
// saveFence.mjs: may this Save or Save As go ahead? Pure.
export function saveDecision({ kind, openId, runCopies, dialogFolder, runFolder }) {
  if (kind === 'save' && runCopies.includes(openId)) return { allow: true };
  if (kind === 'saveAs' && dialogFolder === runFolder) return { allow: true };
  return { allow: false, why: kind === 'save' ? 'not a run copy' : 'Save As outside the run folder' };
}
```

## Testing Strategy

- Unit tests (vitest, no mocks) for every pure part: inputs from a run folder, the run plan, the save fence, classes
  from a trace (checked on the pilot's recorded traces), the known match, the record and its validator, the live cap,
  the tuning update and its bounds, the improvement manifest.
- A test that loop B writes only `tuning.json` and that no loop's output can change the safety fence files.
- A dry-run test of the CLI: inputs, plan, refusal without an account or with a failed gate, no credential printed.
- Able-to-fail for every check, including the two save checks (below).
- Live: one supervised run on tec-l-1183620 before the first pilot, with Save on, and the check of the checks.

## Boundaries

- **Always:** copies only, in a run folder; Save on a run copy and Save As into the run folder only; inventory outside
  the run folder identical after the run; the run folder deleted at the end (only objects under it, checked over REST
  first); one live session per account; `--allow-url`; logout, lane sweep, `pkill`, password scan; every
  confirmation through `--reduce`; the check of the checks after any loop B or C change.
- **Ask first:** a new environment, account or report-mode application; raising the budget or live cap; approving each
  loop C proposal; a new surface profile.
- **Never:** edit or save an original object; certify, share, schedule, delete or move anything outside the run folder;
  file Jira issues or notify anyone; set triage; put credentials on argv or in logs; let a loop change the safety fence
  or the evidence rule; use a hand-set window for a CONFIRMED label.

## Success Criteria

1. `/qa-test-explore --from-run <runDir>` reads the run's environment, build and objects, copies them into a run folder,
   and runs the budget; the standalone form does the same from `--env` and `--report`.
2. Save works inside the fence: a Save on a run copy and a Save As into the run folder go ahead, anything else is
   blocked (unit and live). Two new editor checks: after a successful Save, Close asks nothing; reopening a saved copy
   shows the units it was saved with. Each has an able-to-fail check.
3. Replays start each session from a fresh copy, so a saved state never leaks into the next session.
4. Each run writes `summary.json` (`qa-test-explore-run/v1`: inputs, profile version, runs, classes known or unknown,
   replay labels, deferred classes, live minutes, agent cost when known, safety results) and a `formal-pbt-run/v1`
   summary per Bombadil run; `candidates.md` lists each candidate with the scripted run's candidates beside it.
5. After the run: every object the account changed during the run lies under the run folder (REST), inventory
   outside the run folder identical, the run folder deleted, 0 sessions, no Chrome left,
   0 password hits; a failed check stops later runs on that account until the owner clears it.
6. Self-improvement: triage updates `known/<env>.json` (A); `improve` updates `tuning.json` within its bounds and
   records the change (B); `improve` writes a spawn manifest and the improver's `proposals.md` (C). The check of the
   checks passes after each change, or the change is rolled back.
7. Metrics (the pipeline-metrics contract is on main since #1281): each run writes a `qa-task-metrics/v1` record
   (task type `explore_run`, steps `agent` and `pbt` with machine seconds), so the scorecard's Cost by feature shows it
   beside plan and run; the outcome (classes, candidates, Bombadil-only findings, live minutes) shows in the scorecard.
8. README: a Core skills row and a short introduction (what it does, when to run it, the command, what it never does,
   where output goes).
9. One supervised live run completes with Save on and clean safety before the first pilot.

## Out of Scope (Deferred)

- Other surfaces (after the four pilots, ADR 0061 decision 5).
- Joining qa-test-run as a stage, nightly scheduling, automatic triage or filing.
- Replicated ddmin and a 1-minimal re-gate (useful loop C proposals, not V1 requirements).

## Open Questions (resolved 2026-11-27)

Owner: approved; Save on by default; creating one report-mode application per environment is OK; account
`QA_EXPLORE_TEC_L_1183620_LIBRARY_USER` / `_PASS` added to the primary `.env`, with the bypass privileges kept on
purpose for now (ADR 0061 decision 7).

<details><summary>Questions as asked</summary>


1. **Account:** which environment, the username, and the variable names (proposed `QA_EXPLORE_<ENV>_USER` / `_PASS`)?
2. **Report-mode application:** may the skill create one per environment (once, recorded in the inventory)?
3. **Save default:** on by default inside the fence with `--no-save` to turn it off (proposed), or off by default?

</details>
