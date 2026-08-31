# Stage 6 evidence: comparative eval and BCIN-9016 proving run

## Benchmark

Workspace: `/Users/xuyin/Documents/Repository/qa-skills/output/qa-wdio-author-evals/actionable-plans/iteration-1/`

| Metric | Enhanced (`new_skill`) | Frozen old (`old_skill`) |
|---|---|---|
| Pass rate | **100%** | **23% ± 6%** |
| Delta | | **+0.77** |

Artifacts:

- `benchmark.json` / `benchmark.md`
- `review.html` (static skill-creator viewer)

Eval-1 grades the frozen v1 BCIN-9016 contract (mode `—`, purpose-only cases) against the hash-bound QPO sidecar plus the v2 six-case actionable plan. Eval-2 grades the Stage 3 same-run feedback transcript. Eval-3 grades numeric-zero / invalid payload `lower_level` rows versus v1 selecting those IDs as E2E purposes.

## Isolated QPO producer proof

Directory: `/Users/xuyin/Documents/Repository/qa-skills/output/qa-wdio-author-evals/actionable-plans/bcin-9016-qpo-handoff/`

Copied `qa_plan_final.md` from QPO run `20260830T055447Z-de51afe7` without mutating that run. Projected with:

```bash
node skills/qa-plan-orchestrator/scripts/automationRequirementsProbe.mjs project \
  --feature BCIN-9016 \
  --plan .../bcin-9016-qpo-handoff/qa_plan_final.md \
  --out .../qa_automation_requirements.json
```

`verify` exits 0. The sidecar has 47 `e2e_candidate` requirements, `Library-Report` targets with modes `authoring` and `consumption`, and cache / filter / page-by / subset text.

Parser fix: `parseQaPlan` now lifts `Applies to:` after `Risk refs:` so real QPO plans keep canonical surface/mode pairs.

## Proving run

| Field | Value |
|---|---|
| Run id | `20260831T045135Z-a63be92d` |
| Path | `/Users/xuyin/Documents/Repository/qa-skills/output/qa-wdio-author/BCIN-9016/runs/20260831T045135Z-a63be92d` |
| Supersedes | `20260831T015242Z-abbf945a` |
| QA plan | proof copy + sidecar (not the historical QPO tree) |
| Env | `pq2sm` / `https://mci-pq2sm-dev.hypernow.microstrategy.com/MicroStrategyLibrary/` |
| User | `tqmsuser` |
| Contract | `wdio-author-contract/v2`, `validateFile.mjs` prints `ok` |
| Halt | `plan-unconfirmed` (`task.plan_approval` is `null`, author still `pending`) |
| Selected cases | `_01` first-open, `_02` cache revisit, `_03` filter, `_04` page-by, `_05` subset cube, `_06` authoring/consumption round trip |
| Objects | `NormalReport1`, `AttributePageBy7`, `SubsetReportFromTimeProductRegionCube` |
| Coverage | 47/47 source ids: 21 selected_case, 13 lower_level, 8 deferred, 5 out_of_scope |

Command:

```bash
QA_SKILLS_MAIN_ROOT=/Users/xuyin/Documents/Repository/qa-skills \
WEB_DOSSIER_ROOT=/Users/xuyin/Documents/Repository/web-dossier \
bash skills/qa-wdio-author/scripts/run.sh BCIN-9016 \
  --env pq2sm \
  --qa-plan /Users/xuyin/Documents/Repository/qa-skills/output/qa-wdio-author-evals/actionable-plans/bcin-9016-qpo-handoff/qa_plan_final.md \
  --automation-user tqmsuser \
  --supersede-run 20260831T015242Z-abbf945a \
  --request-file /tmp/qa-wdio-author-BCIN-9016-request.md
# then after planner draft:
bash skills/qa-wdio-author/scripts/run.sh BCIN-9016 --resume --run-id 20260831T045135Z-a63be92d
```

Do not `--approve-plan` this run in Stage 6.
