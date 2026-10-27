# Evidence for the adaptive execution proposal

Captured read-only on 2026-09-22. Source/code baseline: `a9a7a72ee05e1e8a026d2962d01e27929b0fd1fb`. Primary checkout and planning worktree share this HEAD; inspected runtime files were byte-identical. No historical run was modified and no live feature test was started.

Retirement update: this proposal's historical G1 investigation found no QBT
closure hook. The CDT-specific checker it inspected was later retired and
removed; QBT still has no portable approved gate. This record supplies no
authorization or replacement gate. See
[`../../retirements/customer-defect-trends.md`](../../retirements/customer-defect-trends.md).

## Historical observations

Root: `/Users/xuyin/Documents/Repository/qa-skills/output/qa-browser-test/BCIN-9446/runs/`.

| Directory | Recorded outcomes | Wall time, run start to finalized |
|---|---|---|
| `strategy-test` | 22 pass, 2 fail, 36 blocked, 102 out of scope | 6h24m |
| `20260910T104540Z-3bf060bd` | 53 pass, 7 fail, 102 out of scope | 17h26m |
| `20260914T013659Z-44cca384` | 17 pass, 13 fail, 5 blocked, 127 out of scope | 9h37m |
| `20260914T121556Z-409eed87` | 33 pass, 25 fail | 21h53m |

These are stored outcomes, not newly accepted coverage. `strategy-test` is the relocated **invalidated** run `20260910T023603Z-b2889212`; its pass counts cannot support feature acceptance. Original rerun reasoning is in the primary checkout's `docs/handoffs/2026-09-10-bcin-9446-blocker-rerun.md`.

In that invalidated run, eight directly executed missing-fixture blocks total 5,427,251 ms of agent envelopes (90.5 aggregate minutes, overlapping in places):

- `RPT_NormalObjectPrompt`: authoring 01/02/03.
- `RPT_FlatGrid`: consumption 04/05 and authoring 08.
- `RPT_WithPageBy`: authoring 15.
- `RPT_NormalElementPrompt`: authoring 25.

FlatGrid consumption 04 was blocked at 05:16:17Z and 05 at 05:19:01Z; FlatGrid authoring 08 nevertheless started at 05:41:59Z. Initial scenarios 01–05 were already launched around 05:08:22Z, so only prerequisite probing before fan-out can prevent that initial duplication.

The 36 blocked task outcomes comprise nine executed blocked results and 27 `DEPENDENCY_UNMET` descendants. Those 27 cite producer status `degraded`, demonstrating both existing dependency suppression and the need to distinguish dispatch quality from product-result truth. Sources: that run's `task.json`, `scenarios/*/{result,meta}.json`, and `improvement_suggestions.md:5`.

The September 14 01:36 run includes concurrent mutations of one saved object: scenario 36 reports HTTP 500 with metadata changed; scenario 40 reports contamination by sibling edits. Current fixture isolation is relevant; these observations do not establish product-regression causation. Source: that run's `improvement_suggestions.md:5` and scenario 36/40 results. Existing sanitized fixture material is documented in `skills/qa-browser-test/scripts/test/fixtures/bcin9446-shared-fixture/README.md`.

For the latest run, timestamps from `events.jsonl`, scenario 01's `check_journal.json`, and `run.json` show:

| Event | UTC |
|---|---|
| First failing check | 2026-09-14 14:16:59.129 |
| Scenario completed fail | 2026-09-14 14:17:46.703 |
| Artifact ready | 2026-09-14 14:18:47.427 |
| Next scenario start | 2026-09-14 21:54:14.058 |
| Run finalized | 2026-09-15 10:09:39 |

The 7h36m27s interval between result and next start is established; its cause is unknown. A heartbeat/explicit wait reason is necessary to distinguish deliberate pause, disconnected parent and scheduling stall. A fresh browser fetch alone cannot establish that the runner is alive.

The latest 25 failures group by symptom into filter loss (8), object prompt incorrectly expecting the element Electronics (6), absent Prompt Year filter operation (6), and missing named Max rows control/oracle (5). These are **symptom groups, not proven shared causes**. Several executors used positive controls and fresh-consumption checks, so the claim that no local investigation happened is unsupported. The missing structure is run-level synthesis, charter selection and separate exploratory evidence/accounting. The four-rows-under-ten limit-persistence pass also requires an oracle-quality gate. See latest `improvement_suggestions.md:44` and scenario 08/17/26 consumption results.

Existing intermediate sources include scenario results/meta, check journals, events, task state, findings, and the frozen manifest. They can support a live view today, but current `progress` events contain resume counts rather than a full actionable status summary.

## Reproducible read-only historical check

Executed during investigation; result: missing-fixture group sizes **3,3,1,1**, one unrelated absent-control result, and **27** already-suppressed descendants with producer status `degraded`.

```bash
python3 - <<'PY'
from pathlib import Path
from collections import Counter, defaultdict
import json
root = Path('/Users/xuyin/Documents/Repository/qa-skills/output/qa-browser-test/BCIN-9446/runs/strategy-test')
groups = defaultdict(list)
for path in sorted((root / 'scenarios').glob('*/result.json')):
    result = json.loads(path.read_text())
    if result['status'] != 'blocked':
        continue
    errors = result.get('errors', [])
    text = ' '.join(e.get('detail', '') for e in errors)
    family = next((name for name in (
        'RPT_FlatGrid', 'RPT_NormalObjectPrompt',
        'RPT_WithPageBy', 'RPT_NormalElementPrompt'
    ) if name in text), 'other')
    if any(e.get('code') == 'UI_CONTROL_ABSENT' for e in errors):
        family = 'unrelated: Keep Only/Exclude absent'
    groups[family].append(path.parent.name)
task = json.loads((root / 'task.json').read_text())
print(json.dumps(dict(groups), indent=2))
print('suppressed producer statuses:', dict(Counter(
    row['status_reason']['detail']['producerStatus']
    for row in task['scenarios']
    if row.get('status_reason', {}).get('code') == 'DEPENDENCY_UNMET'
)))
PY
```

## Current code mechanisms and gaps

Paths below are repository-relative, existing at the baseline.

| Source | Fact and implication |
|---|---|
| `skills/qa-browser-test/scripts/lib/scenario-execution/executionBatchSelection.mjs:60` -> `coverage-contract/eligibilityInputs.mjs:85` -> `eligibility.mjs:126` | Classic serial/parallel eligibility already shares dependency/readiness checks. Extend the shared boundary. |
| `coverage-contract/v3ExecutionRuntime.mjs:94` | v3 reads terminal result files; no common checkpoint observation route. |
| `coverage-contract/campaignScheduler.mjs:35` and `:149`; `unitReachability.mjs:53` | v3 already has master-first selection, failure fan-out and dependency closure. |
| `coverage-contract/failureConsequences.mjs:127` | Pause is sticky `prior || new`; a corrected pass does not clear earlier causes. |
| `scenario-execution/provenAbsence.mjs:3` | Known-absence short-circuit exists but is limited to hard-coded capability keys. |
| `unit-commit/runStageMarkDispatched.mjs:190` | Shared real booking owner holds dispatchAdvanceLock. A prepared manifest must be revalidated here. |
| `dispatch-control/stagePoolResume.mjs:37` | Current re-entry needs commits/retries/exhaustion; checkpoint-only changes require an additional trigger. |
| `dispatch-control/outputObservation.mjs:3` | Existing 45-minute output stall is distinct from useful progress/liveness. |
| `run-context/showStatus.mjs:114` | `buildCoverageSummary` calls v2 aggregation without v3 routing. A pure input containing one pending v3 unit returned pass/browser_units=0. This is a synthetic routing reproduction, not proof of the exact historical screen. |
| `tools/run-dashboard/server.mjs:420`; `static/views/navigation-actions.mjs:28` | Existing run endpoint and navigation-driven fetch can host live progress; no periodic refresh was found in current browser modules. |
| `scenario-execution/phase2Wiring.mjs:31`; `executionRequests.mjs:106` | Classic dispatch derives C1/C2/C3 options. |
| `coverage-contract/v3DispatchEntries.mjs:6` | v3 calls the prompt builder directly without those options. Pure builder probe with C2/C3 enabled emitted neither block nor candidate contract. |
| `scenario-execution/executorProbes.mjs:87`; `defect-detection/defectCandidateContract.mjs:39` | C1 asks for source=invariant; validator only accepts console/network. Pure invariant input returned DEFECT_CANDIDATE_MALFORMED. |
| `defect-detection/candidateTriageRun.mjs:78`; `candidateTriage.mjs:105` | Existing downstream path consumes ErrorSignal and a console/network oracle. Behavioral findings need their own typed branch through real consumers. |
| `defect-detection/captureProbe.mjs:61` | C2 is deliberately disabled pending live verification; code presence does not mean active exploration. |
| `.claude/agents/qa-test-planner.agent.md:94` | Frozen manifest identity forbids inventing new runtime planned checks. Separate exploration authority is required. |

The abbreviated skill module paths in the table resolve under `skills/qa-browser-test/scripts/lib/`.

## Verification executed in this planning turn

The worktree has no installed Vitest package; initial test startup there failed `ERR_MODULE_NOT_FOUND`. The following bounded suites ran from the identical primary checkout, using its existing dependencies. No packages were installed.

```text
node_modules/.bin/vitest run skills/qa-browser-test/scripts/test/coverage-contract/campaignScheduler.test.mjs skills/qa-browser-test/scripts/test/coverage-contract/v3ExecutionRuntime.test.mjs skills/qa-browser-test/scripts/test/coverage-contract/eligibility.test.mjs skills/qa-browser-test/scripts/test/coverage-contract/failureKindTaxonomy.test.mjs skills/qa-browser-test/scripts/test/coverage-contract/unitReachability.test.mjs skills/qa-browser-test/scripts/test/dispatch-control/advanceDispatchPool.test.mjs skills/qa-browser-test/scripts/test/run-context/showStatus.test.mjs
```

**7 files / 139 tests passed.**

```text
node node_modules/vitest/vitest.mjs run skills/qa-browser-test/scripts/test/scenario-execution/phase2Wiring.test.mjs skills/qa-browser-test/scripts/test/scenario-execution/defectCandidatePrompt.test.mjs skills/qa-browser-test/scripts/test/scenario-execution/executorProbes.test.mjs skills/qa-browser-test/scripts/test/scenario-execution/executionDispatchManifestC2.test.mjs skills/qa-browser-test/scripts/test/defect-detection/defectCandidateContract.test.mjs
```

**5 files / 58 tests passed.** These baseline tests do not cover the separately reproduced gaps and do not verify the proposed implementation.

The implementation-plan checker runs against this planning worktree:

```text
node /Users/xuyin/.agents/skills/implementation-plan/scripts/check-readiness.mjs docs/plans/qa-browser-adaptive-execution/work-items.json --root /Users/xuyin/.codex/worktrees/e05d/qa-skills
```

Its result is structural only. Named new RED tests in the index remain proposed.

## Diagnosis boundary

- **Scope (`scopeDomain`):** `unresolved` for the product failures. Evidence establishes skill-runtime gaps and historical fixture/oracle issues, but not a single product-code cause for every symptom.
- **Change status:** `no-regression-evidence`; this investigation did not establish an equivalent good/bad release boundary.
- **Causal status:** `proximal-mechanism` for current status-version routing and missing exploratory wiring; `unresolved` for the long idle interval and common product causes.
- **Alternatives ruled out:** dependency blocking is not entirely absent (27 descendants suppressed); local investigation is not entirely absent (positive controls exist); a global first-failure stop would discard independent work.
- **Unknowns:** historical runner revision for each original attempt, reason for the overnight idle interval, capability-blocker identity across all symptoms, and live effectiveness/precision of proposed exploration.
- **Next discriminating check:** after approved implementation, replay the same event shapes through all admission paths with a matching and a non-matching domain, then run a live/held-out charter pilot. Passing replay establishes orchestration correctness; live evidence must separately establish useful discovery.

## G1 workflow research

At capture time, the required repository closure hook was not portable to this workstream. The then-existing `tools/cdt-recovery/scripts/lib/contract/schema.mjs:2` fixed CDT requirements R01–R15, stages 0–7, plan paths, integration `codex/cdt-recovery`, approval scope and decision ID. `modelPolicy.mjs` fixed a model policy; executable `check.mjs` used its fixed validators; `gateResult.mjs:19` parsed numeric stage IDs. These CDT-specific files have since been retired and removed.

A pure probe validated the CDT contract as it existed then, then rejected a QBT integration name with `INVALID_INTEGRATION_TARGET`; `--stage S1` parsing returned null. Searches found no generic production closure-hook executable in the repository or installed planning/stage/ship skills. Therefore G1 remains: **supply an approved QBT-compatible read-only closure gate and digest-bound packet, or explicitly revise the applicable workflow requirement before implementation.** The CDT retirement does not resolve G1 or block delivery of the requested structural plan.
