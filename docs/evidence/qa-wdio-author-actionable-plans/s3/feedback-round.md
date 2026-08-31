# Stage 3 evidence: halt → feedback → revised plan

This transcript is from a real `runSkill` walk of the same fixture path as
`skills/qa-wdio-author/scripts/test/pipeline/planFeedbackRevision.test.mjs`.
It does not invent a run id. Feedback never set `plan_approval` and never
satisfied `PLAN_DIGEST`.

## Identity

| Field | Value |
|---|---|
| Feature | `BCIN-9122` |
| Run id | `20260831T040417Z-794c1ed5` |
| Contract fixture | `skills/qa-wdio-author/scripts/test/contract/fixtures/v2-actionable.json` |
| Final `task.plan_approval` | `null` |
| Final `task.stages.plan.status` | `halted` (`plan-unconfirmed`) |

The three contract digests below are distinct. History `r1` preserves the first
canonical contract; history `r2` preserves the first revision; the current
ledger file is a third revision still waiting for `--approve-plan`.

## Transcript

### 1. Analyze completes; plan halts unconfirmed

`--resume` after a valid v2 draft promoted `ledger/automation_contract.json`
and wrote `work/automation_plan.md`. Exit 5.

- `HALT_REASON: plan-unconfirmed`
- Canonical digest (revision 0, later archived as `r1`):
  `sha256:9a6c5f8961204d12911ff221be1cc1659ee20af0c52c83a2eec313181b0be56c`

`--approve-plan` would attest that digest. `--plan-feedback` does not.

### 2. First human round (`--plan-feedback`)

Verbatim file bytes:

```
Add a cache-revisit case.
```

Same run id. Capture wrote immutable `r1` artifacts, archived the prior
contract/plan, cleared `plan_approval` / `plan_digest`, reset analyze+plan to
`pending`, and re-entered analysis (`SPAWN_MANIFEST:`).

| Artifact | Path under the run | Digest / metadata |
|---|---|---|
| Feedback markdown | `context/plan_feedback/r1.md` | sha256 `1157cbb0826e7101c076601ba825719804a199b3ac233bf25a291e7e19177678` (26 bytes) |
| Feedback meta | `context/plan_feedback/r1.json` | `{ round, source_path, sha256, captured_at, byte_length }` — no `password` key |
| Archived contract | `ledger/history/r1/automation_contract.json` | `sha256:9a6c5f8961204d12911ff221be1cc1659ee20af0c52c83a2eec313181b0be56c` |
| Archived projection | `ledger/history/r1/automation_plan.md` | prior `work/automation_plan.md` bytes |

`captured_at` for r1: `2026-08-31T04:04:17.474Z`.

A replacement v2 draft with action
`Revisit the cached report and confirm Last Updated` was promoted on `--resume`.
The run halted again at `plan-unconfirmed`. `task.plan_approval` remained `null`.

Revision 1 digest:
`sha256:58511e305916476872d1945e6d1768e3ec439cd00713845b3717768dd841d200`

### 3. Second human round (`--plan-feedback`)

Verbatim file bytes:

```
Also cover subset/cube timestamps.
```

Same run id. Capture wrote `r2` without mutating `r1`.

| Artifact | Path under the run | Digest / metadata |
|---|---|---|
| Feedback markdown | `context/plan_feedback/r2.md` | sha256 `734aa6ec6b2b7a320179a5848a08cc76da986b515fcd479cc72399694fc0e4cc` (35 bytes) |
| Feedback meta | `context/plan_feedback/r2.json` | `{ round: 2, ... }` — no `password` key |
| Archived contract | `ledger/history/r2/automation_contract.json` | `sha256:58511e305916476872d1945e6d1768e3ec439cd00713845b3717768dd841d200` |
| Archived projection | `ledger/history/r2/automation_plan.md` | revision-1 markdown |

`captured_at` for r2: `2026-08-31T04:04:17.655Z`.

A replacement v2 draft with action
`Execute a subset/cube timestamp check` was promoted on `--resume`. Halt:
`plan-unconfirmed` again. `task.plan_approval` remained `null`.

### 4. Third current contract (unapproved)

| Artifact | Path under the run | Digest |
|---|---|---|
| Current contract | `ledger/automation_contract.json` | `sha256:4823bf12fe3e7310384e09a3d3725e67f9c11668b083911dd42a1260b988f06b` |
| Current halt digest | `task.plan_digest` | same as current contract; **not** an approval |
| Approval record | `task.plan_approval` | `null` |

`r1` and `r2` history files were unchanged after the third promotion.

## What this does not show

- Feedback is not `--approve-plan`. Combining both flags is usage exit 1.
- Feedback before `plan-unconfirmed` is usage exit 1.
- An empty feedback file is usage exit 1 and writes no `rN` / history files.
- The planner retry ceiling (2) is per human round; human rounds are unbounded.

## How to reproduce

From the repo root:

```bash
npx vitest run skills/qa-wdio-author/scripts/test/pipeline/planFeedbackRevision.test.mjs
```

Observed: four tests pass, including two sequential feedback rounds that leave
two history records and a third current contract with `plan_approval` still
`null`.
