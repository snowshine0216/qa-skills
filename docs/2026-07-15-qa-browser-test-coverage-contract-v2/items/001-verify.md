# Verify — qa-browser-test coverage-contract v2 (PR #343)

Date: 2026-07-15/16
Worktree: `/Users/xuyin/Documents/Repository/qa-skills/.claude/worktrees/worktree-from-main`
Branch: `claude/worktree-from-main` @ `01c56579`

Method: drove the real entry points (vitest subprocess tests that spawn the actual
`runStage.mjs`/`showStatus.mjs` CLI, plus one ad-hoc hand-driven `showStatus.mjs`
CLI run against a seeded temp run dir) and recorded the exact observed output.
No source files modified. No subagents spawned.

## 1. Full skill suite

Command:
```
npx vitest run skills/qa-browser-test
```

Observed:
```
 Test Files  156 passed (156)
      Tests  1980 passed (1980)
   Start at  01:02:07
   Duration  17.71s (transform 2.03s, setup 0ms, collect 11.05s, tests 131.25s, environment 30ms, prepare 10.86s)
```

**PASS** — all 156 files / 1980 tests green, no skips reported as failures.

## 2. Real-chain e2e (coverageContractE2E.test.mjs)

Command:
```
npx vitest run skills/qa-browser-test/scripts/test/coverageContractE2E.test.mjs
```

Observed:
```
 ✓ skills/qa-browser-test/scripts/test/coverageContractE2E.test.mjs (21 tests) 139ms
 Test Files  1 passed (1)
      Tests  21 passed (21)
```

Confirmed the file imports `spawnSync` and calls a live subprocess against the real
`runStage.mjs`:
```
23:import { spawnSync } from 'node:child_process'
39:import { generateCoverageExecutionManifest, isCoverageContractV2 } from '../lib/runStage.mjs'
44:const RUNSTAGE = resolve(SCRIPT_DIR, '../lib/runStage.mjs')
477:    return spawnSync(NODE, [RUNSTAGE, 'execution', runDir], { env: { ...process.env }, encoding: 'utf8', timeout: 15000 })
```

**PASS** — 21/21, drives parse→binding→manifest→projection→gate→journal→resume→
expansion→aggregate including the live subprocess call.

## 3. Real-plan smoke against actual BCIN plans

Command:
```
npx vitest run skills/qa-browser-test/scripts/test/coverageContractRealPlanSmoke.test.mjs
```

Observed:
```
 ✓ skills/qa-browser-test/scripts/test/coverageContractRealPlanSmoke.test.mjs (11 tests) 18ms
 Test Files  1 passed (1)
      Tests  11 passed (11)
```

Verified with `--reporter=verbose` that all 11 tests actually EXECUTED (not
`skipIf`-skipped) — describe labels read `(present)`, not `(ABSENT — skipping)`, for
both plans:
```
✓ real-plan smoke — BCIN-8337 (present) > Section 1 ... source/Applies-to/unit pins
✓ real-plan smoke — BCIN-8337 (present) > Section 1 ... declaring-scenario/member-dedup pins
✓ real-plan smoke — BCIN-8337 (present) > Section 2 ... synthesized fixture coverage validates ok
✓ real-plan smoke — BCIN-8337 (present) > Section 2 ... master/secondary unit split
✓ real-plan smoke — BCIN-8337 (present) > Section 2 ... every master check has fixture_name and check_id
✓ real-plan smoke — BCIN-8171 (present) > Section 1 ... source/Applies-to/unit pins
✓ real-plan smoke — BCIN-8171 (present) > Section 1 ... declaring-scenario/member-dedup pins
✓ real-plan smoke — BCIN-8171 (present) > Section 2 ... synthesized fixture coverage validates ok
✓ real-plan smoke — BCIN-8171 (present) > Section 2 ... master/secondary unit split
✓ real-plan smoke — BCIN-8171 (present) > Section 2 ... every master check has fixture_name and check_id
✓ real-plan smoke — BCIN-8171 duplicate-declaration pin > ONE check per deduplicated member, not per raw declaration
```

Confirmed the real plan artifacts are present on disk (not synthesized fixtures):
```
-rw-r--r-- BCIN-8171/qa_plan_final.md  54858 bytes
-rw-r--r-- BCIN-8337/qa_plan_final.md  64950 bytes
```

Pins asserted in the test source (`coverageContractRealPlanSmoke.test.mjs` lines
207-231), read directly from the file:

BCIN-8337: `sourceScenarios: 77, appliesToLines: 77, browserUnits: 244, unsupportedUnits: 3,
declaringScenarios: 48, declarationLines: 48, rawMembers: 54, dedupedMembers: 54,
masterUnits: 143, secondaryUnits: 101`
→ matches documented pins exactly: 77 source scenarios, 244 browser + 3 unsupported
units, 48 declaring / 54 deduped members, 143 master + 101 secondary.

BCIN-8171: `sourceScenarios: 59, appliesToLines: 51, browserUnits: 62, unsupportedUnits: 5,
declaringScenarios: 20, declarationLines: 22, rawMembers: 73, dedupedMembers: 70,
masterUnits: 62, secondaryUnits: 0`
→ matches documented pins exactly: 59 / 62 + 5 / 20 (22 lines) / 73 raw / 70 deduped.

**PASS** — 11/11, real BCIN-8337 and BCIN-8171 plans present and parsed, all documented
pins genuinely asserted and green (not merely present as comments — each is a live
`expect(...).toBe(pins.X)` / `toHaveLength(pins.X)`).

## 4. Live Stage-3 v2 dispatch proof (runStageTestPlanV2Dispatch.test.mjs)

Command:
```
npx vitest run skills/qa-browser-test/scripts/test/runStageTestPlanV2Dispatch.test.mjs --reporter=verbose
```

Observed:
```
✓ ... a fresh v2 run's Stage-3 dispatch emits the v2-shaped planner prompt (real manifest check_id + unit-id anchors + Checks marker), not the v1 shape 195ms
✓ ... a v2 REWRITE dispatch (review_feedback.md present) still embeds the manifest ground truth AND the feedback text — not the v1 buildRewritePrompt shape 97ms
 Test Files  1 passed (1)
      Tests  2 passed (2)
```

Confirmed the file drives the real `runStage.mjs test_plan` subprocess and asserts a
real manifest `check_id` + v2 anchors in the emitted planner prompt:
```
32:import { spawnSync } from 'node:child_process'
37:const RUNSTAGE_PATH = resolve(SCRIPT_DIR, '../lib/runStage.mjs')
74:  return spawnSync(NODE, [RUNSTAGE_PATH, 'test_plan', runDir], { env: { ...process.env }, encoding: 'utf8', timeout: 15000 })
103:      const realCheckId = manifest.checks[0].check_id
109:      // A real manifest check_id, copied verbatim — not a hardcoded string.
114:      expect(prompt).toContain('**Checks:**')
```

**PASS** — 2/2, real subprocess, real check_id + v2 markers asserted (not a v1-shaped
prompt).

## 5. Ship-review P0 fixes (manifestWiring.test.mjs + showStatus.test.mjs)

Command:
```
npx vitest run skills/qa-browser-test/scripts/test/coverage-contract/manifestWiring.test.mjs skills/qa-browser-test/scripts/test/showStatus.test.mjs --reporter=verbose
```

Observed:
```
 Test Files  2 passed (2)
      Tests  49 passed (49)
```

Key P0 cases, all green:
- `resuming with UNCHANGED inputs reuses the existing manifest verbatim — no throw, same content_hash (normal resume must not spuriously halt)` — PASS (unchanged-input resume does not halt)
- `resuming after the source plan gained a new Iterates: value THROWS an actionable stale-manifest error and does not overwrite the on-disk manifest` — PASS (changed-input resume throws)
- `--json surfaces a non-null coverage error when coverage_execution_manifest.json is present but corrupt/unparseable (does not silently look like a v1 run)` — PASS
- `plain-text mode surfaces a Coverage: ERROR line (not silence) for a corrupt manifest, and does not crash the process` — PASS (corrupt manifest → Coverage: ERROR not silence)

**PASS** — 49/49, all three ship-review P0 fix behaviors confirmed passing.

## 6. Ad-hoc live showStatus.mjs CLI drive

Following the seeding pattern used by `showStatus.test.mjs`'s coverage-summary cases
(same `V2_MANIFEST`/`V2_CHECK_RESULTS`/`V2_TEST_PROGRESS` fixture shapes, a real
`mkdtempSync` temp run dir), a standalone driver script
(`/private/tmp/.../scratchpad/driveShowStatus.mjs`, not part of the repo) seeded three
temp run dirs and invoked the real `showStatus.mjs` via `spawnSync(node, [showStatus.mjs, runDir, ...args])`.

**Case A — healthy v2 run, `--json`:** exit 0, real observed output included:
```json
"coverage": {
  "status": "pass_with_parity",
  "counts": { "source_scenarios": 1, "browser_units": 2, "unsupported_units": 0,
    "checks_total": 2, "master_checks": 1, "master_pass": 1, "parity_canaries": 1,
    "parity_canaries_pass": 1, "conditional_total": 0, "conditional_activated": 0,
    "conditional_activated_pass": 0, "fail": 0, "blocked": 0, "pass": 2,
    "setup_steps_total": 2, "setup_steps_done": 2 },
  "review_waived": false
}
```

**Case B — same run, plain text:** exit 0, real observed output included:
```
Coverage: pass_with_parity
  source_scenarios: 1  browser_units: 2  unsupported_units: 0
  master_checks: 1 (1 pass)  parity_canaries: 1 (1 pass)  conditional_activated: 0 (0 pass)
  setup_steps: 2/2
```

**Case C — corrupt manifest, `--json`:** exit 0, real observed output included:
```json
"scenarios": [],
"coverage": {
  "status": "error",
  "error": "coverage_execution_manifest.json is present but could not be parsed: Expected property name or '}' in JSON at position 2 (line 1 column 3)"
}
```
(does not silently render as `"coverage": null`, i.e. does not look like a v1/no-manifest run)

**PASS** — feasible without heavy setup, executed, real CLI output observed and matches
the documented corrupt-manifest and coverage-summary behavior.

## Overall verdict: PASS

Items 1-5 are all green (156/156 files, 1980/1980 tests overall; 21/21 e2e; 11/11
real-plan smoke with all documented pins genuinely asserted and matching; 2/2 v2
dispatch proof; 49/49 ship-review P0 fixes). Item 6 (bonus live CLI drive) also
confirms real, correct runtime behavior for the healthy, plain-text, and
corrupt-manifest cases.
