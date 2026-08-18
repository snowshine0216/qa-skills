# Stage 5 eyeball — operator loop + dashboard legend

Captured 2026-08-18 from `wayfinder/qpo-v5-product-replace-s5` during `/stage-done`.

## How to get there

- `skills/qa-plan-orchestrator/SKILL.md` heading `## Orchestrator Loop`
- Dashboard legend source: `tools/run-dashboard/skillRegistry.mjs` `pipelineForRun` plus
  `skills/qa-plan-orchestrator/scripts/lib/docs/phaseLegendNotes.mjs` v5 notes
- Fixture reserved rows: `tools/run-dashboard/tests/qpoReservedPipeline.test.mjs`
  (A1 recompute of `buildRunReport` / `buildRunDetail`; no HTTP dashboard screenshot)

## What good looks like

Same `run.sh` / `--resume` / `SPAWN_MANIFEST:` loop. No recorded Dynamic-template-v5
verbs (`next` / `complete` / `verify`) and no `run.mjs`. Reserved pipeline matches
the `generator` stamp, including v5 generate. No Replay / BCVE / unsupported-rate /
no-go score text.

## SKILL.md Orchestrator Loop (opening steps)

```
## Orchestrator Loop

Invoke normally — the agent dispatches every spawn manifest this skill emits:

bash skills/qa-plan-orchestrator/scripts/run.sh <ISSUE_KEY>

Each phase that spawns agents emits `SPAWN_MANIFEST: <path>` and exits 0.

For each spawn point:
1. Run `bash skills/qa-plan-orchestrator/scripts/run.sh <ISSUE_KEY>` (or `--resume` on continuation).
2. When `SPAWN_MANIFEST: <path>` appears: read the manifest, spawn one Agent per request …
3. Wait for all subagents to complete.
4. Re-run `bash skills/qa-plan-orchestrator/scripts/run.sh <ISSUE_KEY> --resume` to continue to the next spawn point or completion.
5. Repeat until no more `SPAWN_MANIFEST:` signals are emitted.
```

Slice check on the full `## Orchestrator Loop` section (through the next `##`):

| Token | Present |
|---|---|
| `run.sh` | yes |
| `--resume` | yes |
| `SPAWN_MANIFEST:` | yes |
| `` `next` `` | no |
| `` `complete` `` | no |
| `` `verify` `` | no |
| `run.mjs` | no |

English "complete" / "next spawn" remain (step 3–4). Those are not recorded v5 verbs.

The section was not rewritten in this stage. `cliOptionParity.test.mjs` now pins the slice.

## Dashboard legend source

`qa-plan-orchestrator` registry:

- default `pipeline` = `TRACE_PIPELINE` (comprehensive 14)
- `pipelineForRun: (runJson) => tracePipelineFor(readGeneratorStamp(runJson))`
- notes flattened from `PHASE_LEGEND_NOTES`, including:

| Gate | Label |
|---|---|
| `phase_v5_analyze` | v5-A |
| `phase_v5_draft` | v5-D |
| `phase_v5_review` | v5-R |
| `phase_v5_refactor` | v5-F |

## Fixture reserved rows

From `qpoReservedPipeline.test.mjs` after A1 (exit 0):

`simplified` reserved stages:

`phase0, phase0_5, phase1, phase2, phase2_5, phase_v5_analyze, phase_v5_draft, phase_v5_review, phase_v5_refactor, phase4_5, phase5b, phase7`

Omitted: `phase3, phase4a, phase4c, phase4b, phase5a, phase6`.

Unused review/refactor: `not_run`. Analyze wall 6000ms, draft 10000ms, unused review wall 0.

Absent / unknown / comprehensive stamp: the fourteen Current QPO rows.

No HTTP render of the dashboard page was captured.

## Score text

Forbidden strings in the Orchestrator Loop section and `README.md`: none of
`BCVE-6124`, `unsupported rate`, `0.6029`, `no-go`, `Similarity-bar`,
`Replay campaign`.
