# Implementation Plan: defect-verify (output root, migration, rename, trace)

Source spec: [defect-verify spec](../docs/2026-11-21-defect-verify-output-rename/SPEC.md) (approved rev 2, 2026-11-21). Branch: `feat/defect-verify-output-rename`.
Task list: `tasks/todo.md`.

## Overview

Rename `ready-defects` to `defect-verify`. Make the main checkout's `output/defect-verify/<KEY>/<run>/` the
only place a verify run writes. Record every step's time, tokens and cost there. Teach the scorecard the new
folder without losing history. Fix bugs B1, B2, B4, B5 and B7, and document batch mode. Then move today's
folders and the `output/rtt-verify` history into the new folder.

## Architecture decisions

- **Main root:** reuse `resolveMainRepoRoot` (`lib/run-trace/paths.mjs`). `start` is the only command that
  creates a run folder, and every other step gets the `RUN_DIR` it prints.
- **Session stamp:** reuse `lib/run-receipt/stamp.mjs --skill defect-verify`. The jira-bot `evidence.json`
  step is removed (B7).
- **Scorecard:** add `defect-verify` to `STAMP_SKILLS` and alias it in `FOLDER_SKILLS` as
  `['defect-verify', 'rtt-verify']`, so migrated stamps still parse. Folder constants change; the function
  id/label `rtt-verify` and the cost key `verify` stay.
- **Trace:** step open/close go through `lib/run-trace/writer.mjs` `appendTrace` and `buildStageRecord`
  (lifecycles open/close/fail/skip). Recording never throws.
- **Cost:** a pure rollup (`skills/defect-verify/scripts/lib/cost/`) takes the step windows, the assistant
  `usage` lines from the session log and the rate table (`lib/run-trace/metrics/rateAuthority.mjs`), and
  returns per-step rows. A thin I/O module finds and reads the Claude session and subagent logs; it parses
  only `type:"assistant"` lines and keeps numbers and model ids. It lives in the skill (not `lib/`) because
  only this skill uses it, and it does not import from `skills/harness-scorecard`.
- **Migration:** a pure planner (source tree → moves, skips, conflicts) plus an executor (copy → sha256
  check → remove the source). Dry-run is the default and a manifest is written. It is a one-off verb, kept
  so a second run is a no-op.
- **Order:** the rename and folder foundation come first, so every later slice uses the final names. The
  trace comes next, because it is the riskiest new design. Then the independent bug fixes, the docs and
  the guard, and the real migration last, after everything that reads the new folder is green.

## Task list

### Phase 0: Baseline
- [ ] T0 Record a scorecard verify-evidence baseline for BCVE-11686 and BCIN-10864 from the current code

### Phase 1: Foundation
- [ ] T1 Rename skill `ready-defects` → `defect-verify` (no behavior change)
- [ ] T2 `start` / `end`: run folder at the main root plus session stamp
- [ ] T3 Scorecard reads `output/defect-verify` and still accepts old `rtt-verify` stamps

### Checkpoint A
- [ ] `npx vitest run skills/defect-verify skills/harness-scorecard lib/run-receipt lib/tests/noWorktreeLocalOutputRoot.test.mjs` green
- [ ] `run.sh start BCVE-0` from this worktree prints a RUN_DIR under the main checkout (temp folder removed afterwards)

### Phase 2: Trace and cost
- [ ] T4 `step` verb plus self-recording in `apply`: `trace.jsonl`
- [ ] T5 Pure cost rollup (windows × usage → per-step time, tokens, USD)
- [ ] T6 `report` / `end` write `cost_report.json` and `.md` from the real session logs

### Checkpoint B
- [ ] A live start → step → end in this Claude session writes a cost report with nonzero tokens/USD
- [ ] Tests green

### Phase 3: Bug fixes (independent, can run in parallel)
- [ ] T7 B1 `apply --confirmed` no longer hangs (stdin closed, timeout)
- [ ] T8 B2 close transition chosen by its target status; env var `DEFECT_VERIFY_CLOSE_TRANSITION`
- [ ] T9 B4 `build-comment-payload` accepts `to: []`
- [ ] T10 B5 build-inclusion version walk skips versions that error and falls back

### Checkpoint C
- [ ] All four have RED→GREEN tests; `npm test` green

### Phase 4: Docs and guard
- [ ] T11 Guard `lib/tests/verifyDocsOutputRoot.test.mjs` (RED against today's docs)
- [ ] T12 strategy-test docs + bots + `skillDocs.test.mjs` (receipt topic renamed)
- [ ] T13 defect-verify SKILL.md (run folder, steps, cost totals at the gate, batch mode) + README + CHANGELOG

### Checkpoint D
- [ ] Guard green; `git grep` success criterion 2 holds; `npm test` green

### Phase 5: Migration and end-to-end
- [ ] T14 `migrate` planner and executor (dry-run default, idempotent, conflicts, manifest)
- [ ] T15 Real dry run → owner reviews the output → `--apply` → second run all skipped → compare with the T0 baseline
- [ ] T16 End to end: `list`, `apply <KEY> --verdict pass` dry run (exit 4, transition from Jira), full `npm test`

### Checkpoint: Complete
- [ ] SPEC success criteria 1–7 met, with evidence recorded in `tasks/todo.md`
- [ ] Review (code-reviewer persona) and simplification pass; findings fixed or noted

## Risks and mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| The main checkout runs `main`-branch code, which reads only `output/rtt-verify`, so after the real migration its scorecard shows no verify history until this branch merges | Med | See Q-A. The default runs `--apply` after the owner merges the branch; the dry run and its tests happen here first |
| Session-log format (assistant `usage`, subagent folder) is undocumented and can change | Med | Parse defensively; anything unknown becomes `not measured` with a reason, never 0; fixtures are taken from real lines |
| Parallel batch windows double-count main-session tokens | Med | Main-session tokens inside overlapping windows go to `batch-dispatch`; subagent logs go to the run whose RUN_DIR is in their first prompt; covered by a unit test |
| Rate table has old prices for current model ids | Low | Use the authority as the single source; the report states `as_of`; unknown models show tokens with no USD |
| Moving `~/Work/qa-runs` folders loses data | High | Copy, sha256-check, then remove; conflicts stop that item; dry run first; owner approves `--apply` |
| The rename misses a reference | Low | The guard test plus success-criterion `git grep` |
| T7–T10 run in parallel but commit to one checkout | Low | Implementer subagents edit separate files; the coordinator makes the commits one at a time |

## Open questions

None. Q-A (owner, 2026-11-21: "a and b"): run `migrate --apply` at the end of this branch, accepting the
scorecard gap until the merge, and run it again after the merge to pick up anything written to
`output/rtt-verify` in between (the second run is idempotent).
