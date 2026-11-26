# Plan: automation-review hand-stage fixes (#1263–#1268)

Branch: `claude/areview-hand-fixes-1263-1268` (from de5fdce67). Baseline: `npx vitest run skills/automation-review` 261 files / 3185 tests green.

Owner decisions (2026-11-26): #1263 option A (skip cleared calls, `hand --include-cleared` opt-in, never `both`); #1267 option A (CLI fills attempt times from evidence mtimes).

| # | Slice | Owns | Acceptance (from the issue) | Verify |
|---|---|---|---|---|
| A1 | #1264 one check per TC across earlier runs | hand/select.mjs | earlier calls on one caseKey → one group, others siblings; inherited verdicts per sibling; mixed case unchanged | test/hand/select.test.mjs, events.test.mjs |
| A2 | #1263 cleared calls not dispatched | hand/inputs.mjs, select.mjs, report.mjs, start.mjs, cli/handArgs.mjs, outcomes/openCalls.mjs | `both` never hand-checked; policy in SPEC-hand-check + select.test; run.json/HAND-REPORT list cleared calls with reason | hand tests |
| B1 | #1266 publish copy refreshed by outcome add / approve / file | cli/approveWrite.mjs (+ callers) | publish copy sha256 == report.html after each verb; JSON carries `publish`; failure exit 2 with record kept | cli tests |
| B2 | #1265 hand-resume re-renders earlier runs | hand/finish.mjs, shared re-render helper | earlier run's report.html shows verdict, prior page in versions/; JSON `rerenderedRuns` | hand/resume tests |
| C | #1267 CLI is the clock | hand/evidence.mjs, outputs/resume, 3 agent defs | missing/bad times not invalid-output, no retry; step logs / record carry CLI times; agent defs in sync | hand tests, agent sync tests |
| D | #1268 `run.sh pending` | new cli verb | statuses missing / written-since-dispatch / stale for judge, repair, synth, hand-batch, hand-retry manifests; judge input size next to a missing output | cli tests |
| E | SKILL.md + specs integration | SKILL.md | each issue's SKILL.md bullet updated; skillMd.test green | full suite |

Slices A, B, C, D run in parallel (isolated worktrees, one owner each); SKILL.md is edited only in E.

## Todo
- [x] A1 #1264
- [x] A2 #1263
- [x] B1 #1266
- [x] B2 #1265
- [x] C #1267
- [x] D #1268
- [x] E SKILL.md, full suite, review (code-reviewer: 2 required + 4 optional findings, all fixed; final: 319 files / 3945 tests green, --self-test ok)
