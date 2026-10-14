# Plan: Stage 1 repair amendment 3 — bounded confined findings reads

## Context

The approved Stage 1 repair includes S1.3 read-only live status and SR4 current-request projection. The user-approved revision-2 plan/index hashes are `c324233eb7ec0ce3baa1bbe50fb46629d6623b3521b2280281f37af560e53a88` / `b42a2cddb43aa23ad8e2c95bbfe45ef135e9a2c5a5098138b3c1db96cddd2725`; approved amendment-2 hashes are `ccfb64a67c4c344e866ca9773ad8aa410a00426c825ce13a45543735d25aa94c` / `d400ef7b4dcf84051583581f1592e3891e657245ef6d2f5745d15d3656da20fe`. Preserve those bytes.

Independent implementation review reproduced a findings disclosure through a declared path outside the run. The in-scope first fix now rejects absolute/traversal/symlink escapes and noncanonical in-run paths, but its check-then-read sequence is raceable: a unit directory can become an outside symlink between realpath and read; a file can grow after stat; deletion between exists and realpath throws. The fixed `findings_summary.json` reader and scenarios/objects directory listing also need typed failure handling. `liveProgressRepository.mjs` is at the module size gate after the first fix. This amendment adds one focused I/O helper for the active findings sources.

## Decisions likely to change

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| I/O boundary | New `scripts/lib/execution-control/confinedFindingsRead.mjs` owns canonical relative path, descriptor identity, bounded read, and typed failures for `findings_summary.json` and per-unit JSONL; `liveProgressRepository.mjs` consumes its result and catches container listing failure | More check/read code in the already-full repository module | One import and one helper module; reversing reopens known static and ordinary-race gaps |
| Race policy | Open with no-follow/nonblocking flags, reject nonregular fd, compare fd identity to a fresh confined physical path, read at most `8 MiB + 1` bytes, then compare fd size/mtime/ctime and path identity again; reject mismatch | Trust an earlier path check or stat size | Detects ordinary concurrent swaps and writes instead of serving uncertain bytes; it is not an atomic defense against an adversarial link-flipping process |

## Assumptions & open questions

- The 8 MiB findings-only cap follows the repository's existing artifact hash bound and is already implemented in the approved first fix. No general run-source cap is introduced.
- The Stage 1 threat model includes malicious static artifact paths/symlinks and cooperative concurrent writes, not a separate malicious process toggling parent-directory symlinks between every syscall. Node core lacks an `openat`-style descriptor-relative walk here; a stronger adversarial guarantee would be a separate native/process-isolated design decision. This residual limit must be visible in acceptance.
- The new helper reports changed, nonregular, outside or over-limit sources as typed errors and emits no records. A declared or already-observed path that vanishes during read/enumeration is also an error. An optional findings summary or scenarios/objects container absent at the start remains empty without error, preserving active/historical run compatibility. Rejected sources make UI state partial/needs_attention.
- No open product decision remains after that explicit threat-model boundary. The helper is needed to complete the approved S1.3 behavior within the module-size gate.

## Out of scope

Changing the findings summary producer, reading arbitrary in-run JSONL, modifying other run-state readers, filesystem permissions, and Stage 2/3.

## Numbered work items

1. **SR6 — Confine and bound findings reads through an opened descriptor** — S1.3; R2/R5; index: `stage-1-closure-repair-amendment-3-work-items.json#SR6`. TDD through public `readLiveProgress` fixtures: static outside summary/per-unit paths, noncanonical in-run paths, a one-way parent symlink swap, growth or in-place mutation during read, FIFO, and paths that vanish after being observed become typed input errors with no private finding record. Optional summary/containers absent at initial read remain empty without error. Extract the findings I/O edge to the one proposed helper; keep the projection and v3 unknown-check behavior intact. Do not claim protection against an adversarial process alternating links around every syscall.

## Planning readiness reviews

### Cold implementer review

Independent review on 2026-09-23 raised SR6-C1/C2 as material: mutable path checks cannot be atomic against a process repeatedly switching parent symlinks, and an observed scenarios/objects directory can vanish between `existsSync` and `readdirSync`. The revised plan explicitly excludes adversarial multi-toggle attacks from Stage 1, adds one-way swap detection, and owns container enumeration failure as a typed input error. Re-review returned ready under that stated threat model. Node core's documented `openSync`, `fstatSync`, `readSync` and no-follow behavior were checked through Context7; `O_NOFOLLOW` alone is not treated as parent-directory confinement.

### Cross-stage contract review

Independent review on 2026-09-23 required post-read descriptor/path metadata to detect in-place changes, nonblocking/no-follow regular-file rejection for FIFO, fixed `findings_summary.json` confinement, and a typed error when live findings reads are disabled. The revision includes those checks and derives accepted metadata from fd bytes. A final compatibility finding distinguished optional summary/containers absent from the start from declared/observed sources that vanish; the plan and RED fixtures now preserve that distinction. Final re-review returned ready with no remaining material contract conflict. Implementation review must inspect actual macOS behavior and source-version metadata.

## Stage closure gate hook

The approved Stage-1-only G1 exception still supersedes the CDT-specific packet/hook. Retain exact ownership, RED/GREEN, independent review, durable evidence, fresh user evidence acceptance, `ship`, and `stage-done`; do not assert a fabricated hook result.

## Steps

1. Obtain approval for the new helper path; no code is written there before approval.
2. Add the RED public race fixtures in the existing `liveProgress.test.mjs` and run them.
3. Extract the descriptor-bound reader to `confinedFindingsRead.mjs`; include the fixed findings summary path, keep `liveProgressRepository.mjs` at or below 200 lines, catch container enumeration failures, and return typed errors/no records on uncertainty.
4. Re-run focused live/status/dashboard tests, the broad execution-control suite, syntax/diff/ratchet gates, and independent implementation review. Bind new proof into one fresh Stage 1 acceptance packet.

## Verification

### Automated checks (blocking)

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Canonical, physical and descriptor-bound findings reads | `node_modules/.bin/vitest run skills/qa-browser-test/scripts/test/execution-control/liveProgress.test.mjs` | Canonical unit stores read; outside summary/per-unit, noncanonical, ordinary swapped/modified, observed-then-vanished, FIFO and >8 MiB sources return typed errors without leaking records; initially absent optional sources remain non-errors |
| A2 | Read-only status and dashboard compatibility | `node_modules/.bin/vitest run skills/qa-browser-test/scripts/test/execution-control/statusReadOnly.test.mjs tools/run-dashboard/tests/liveExecution.test.mjs` | All discovered tests pass; no read path writes run files |
| A3 | Module/cycle ratchet | `node_modules/.bin/vitest run test-support/tests/qbtRatchetGate.test.mjs` | Exit 0, no new oversized module/function or import cycle |
| A4 | Diff hygiene | `git diff --check` | Exit 0 |

### Eyeball checks (human, evidence pre-captured)

| # | What to inspect | How to get there | What good looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Confined-read cases and status result | Read the final Stage 1 repair receipt and the live/status test result | Every rejected path/race is labelled with source and error kind; private marker absent; UI status cannot claim green | Primary `output/qa-browser-test-enhancement/BCIN-9446/runs/20260922-stage-1/reports/s1/stage-1-closure-repair.json` |

### Coverage map

| Milestone claim | Proven by |
|---|---|
| Static outside paths and detected ordinary races cannot contribute findings bytes | A1, A2, E1 |
| A concurrent ordinary file change cannot bypass the 8 MiB cap or crash status | A1, A2, A3 |

Approval of SR6 authorizes this one helper path and its bounded consumer/test edits under the threat model above. It does not assert atomic confinement against an adversarial concurrent link-flipping process, and it is not evidence acceptance or merge approval.
