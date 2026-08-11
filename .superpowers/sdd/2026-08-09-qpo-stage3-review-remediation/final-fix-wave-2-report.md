# Stage 3 final fix wave 2 — implementation evidence

## Scope and decisions

Implemented only F3, F5, and F6 from `final-fix-wave-2-brief.md`. The two
pre-existing modified files named in the brief were not edited or staged.

- F3: live campaign execution now calls production `prepareQpoAttempt` before
  it publishes `attempt_started`. Preparation materializes approved inputs,
  creates the deterministic same-attempt QPO directory, canonicalizes the
  workspace/knowledge/baseline paths, and atomically creates `workspace.json`.
  Resume requires that exact durable state and fails closed for missing,
  aliased, escaping, absent, or foreign-run coordinates.
- F5: every restoration-capable owner lock now requires `fs.link`; the
  production relay-claim lock explicitly injects native `link`.
- F6: relay claims use a no-receipt mutable-state protocol. Initial state is a
  synced no-replace atomic create; claim transitions and index changes use
  synced same-directory atomic replacement. Immutable publication remains at
  the input-materialization boundary, not mutable relay state.

## TDD evidence

### F3 — pre-workspace `attempt_started` window

RED (before the F3 production ordering change):

```text
npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/campaignProductionSafety.test.mjs -t "after attempt_started SIGKILL"
1 failed, 9 skipped
expected events.jsonl not to contain `attempt_started`; it already contained a durable event while the child was blocked inside createWorkspaceBoundary.
```

The child now writes `workspace-prepared` and waits for parent release. The
parent proves no `attempt_started` first, releases preparation, waits for both
the durable event and QPO-entry blocker, SIGKILLs, restarts, and proves one
start event plus recoverable pause with no live access.

GREEN:

```text
npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/campaignProductionSafety.test.mjs -t "after attempt_started SIGKILL"
1 passed, 9 skipped

npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/productionQpoRuntime.test.mjs -t "fails closed when a resume workspace"
1 passed, 12 skipped
```

The negative test covers missing state, nonexistent workspace, aliased
workspace, escaping workspace/knowledge/baseline, and a mismatched QPO run.

### F5 — successor-restoration relay lock

RED (before requiring/injecting `link`):

```text
npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/projectionLock.test.mjs -t "requires a link boundary"
1 failed, 8 skipped
expected createOwnerLock without link to throw; it did not throw.
```

GREEN:

```text
npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/projectionLock.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/productionQpoRuntime.test.mjs -t "requires a link boundary|restores a successor|turns a real QPO spawn trace"
3 passed, 19 skipped
```

The competing real-filesystem reclaimer test changes the lock just before A's
rename. A detects the changed successor, relinks it to the live lock path,
removes quarantine, and never acquires or evicts B.

### F6 — durable mutable relay claims

RED (before separating mutable state from immutable publication):

```text
npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/relayClaim.test.mjs -t "uses synced mutable state"
1 failed, 4 skipped
expected crash-after-initial-claim; received `immutable publisher reached mutable relay state`.
```

GREEN:

```text
npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/relayClaim.test.mjs -t "uses synced mutable state"
1 passed, 4 skipped
```

The real-filesystem test faults after initial claim before index publication,
then recovers the orphan, completes one claim, fails/adjudicates another, and
authorizes retry ordinal 2. It verifies file/directory sync use and that the
mutable claim has no stale immutable receipt.

## Verification

| Check | Result |
| --- | --- |
| Focused production/recovery/claim/lock tests | 9 files, 104 passed |
| Post-final-change scoped tests + diff check | 4 files, 37 passed; `git diff --check` exit 0 |
| Campaign/docs suite | 38 files, 402 passed |
| A2 input approval | `INPUTS_VALID` |
| A3 no run-all default | exit 1; required four coordinate flags named |
| A7 flow | 2 passed |
| A8 production no-live/SIGKILL | 10 passed |
| Fresh repository gate | See durable captured evidence below. |

### Durable fresh repository-gate capture

Command (executed once in a PTY with output redirected before execution):

```sh
npm test > /tmp/qpo-wave2-verify.sUEDDB/npm-test.log 2>&1
printf '%s\n' "$?" > /tmp/qpo-wave2-verify.sUEDDB/status
```

Captured status: `0` (`/tmp/qpo-wave2-verify.sUEDDB/status`).

Captured final summary (`/tmp/qpo-wave2-verify.sUEDDB/npm-test.log`):

```text
──────── gate summary (4 gates) ────────
  ✅ JavaScript (vitest)
  ✅ Isolation gate
  ✅ Bash (bats)
  ✅ Bash (cleanup-strays)

🎉 All tests passed!
```

## Scoped self-review

Reviewed the diff for event ordering, recoverable state completeness,
same-attempt containment, symlink aliases, stale receipts, owner-lock race
restoration, and atomic temporary-file recovery. Temporary names for initial
claim and workspace state publication are unique, preventing a crash-left temp
from blocking the retry. No event-store writes were added to QPO services.

## Files changed

- `skills/qa-plan-orchestrator/benchmarks/plan-quality/lib/campaign/campaignCli.mjs`
- `skills/qa-plan-orchestrator/benchmarks/plan-quality/lib/campaign/ownerLock.mjs`
- `skills/qa-plan-orchestrator/benchmarks/plan-quality/lib/campaign/productionQpoRuntime.mjs`
- `skills/qa-plan-orchestrator/benchmarks/plan-quality/lib/campaign/relayClaim.mjs`
- `skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/campaignProductionSafety.test.mjs`
- `skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/productionQpoRuntime.test.mjs`
- `skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/projectionLock.test.mjs`
- `skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/relayClaim.test.mjs`
- `skills/qa-plan-orchestrator/benchmarks/plan-quality/test/fixtures/campaign/productionRecoveryChild.mjs`

## Scoped re-review fix round 1

### F3 exact orphan adoption

RED: `npx vitest run .../campaignProductionSafety.test.mjs -t "adopts the exact orphan"` failed (the post-create checkpoint was unreachable in the prior runtime).  GREEN: after persisting a durable same-attempt intent before creation, a real child is killed after `createWorkspaceBoundary` returns and before `workspace.json`; restart adopts only the exact canonical deterministic workspace/knowledge/baseline/QPO paths and completes. Persisted state now rejects alternate contained descendants as well as absent, aliased, escaping, and foreign paths.

### F6 retry-orphan indexing

RED: `npx vitest run .../relayClaim.test.mjs -t "uses synced mutable state"` failed with permanent drift for a durable ordinal-2 retry claim after the index-publication crash and clock advance. GREEN: orphan recovery now checks the exact next ordinal after the indexed claim, validates claim id/ordinal/state/request/identity, repairs the index, and returns the existing durable bytes.

Focused verification: `npx vitest run campaignProductionSafety.test.mjs productionQpoRuntime.test.mjs relayClaim.test.mjs qpoInvocation.test.mjs campaignRecovery.test.mjs` — 5 files, 40 passed; `git diff --check` exit 0.

### A5 substitute — explicit human ruling

The user approved reduced-concurrency full Vitest plus the three green
non-Vitest gates as the A5 substitute. The normal six-worker aggregator was
attempted twice; it failed only with different untouched 35-second timeout
clusters (`runPhase0.test.mjs`, then `verifyReviewCenterEvidence.test.mjs`).

Durable replacement evidence:

```text
npx vitest run --maxWorkers=2
exit 0
Test Files  1664 passed | 1 skipped (1665)
Tests  19675 passed | 12 skipped (19689)
Duration 661.33s
```

The full aggregator runs also recorded the three non-Vitest gates green:
Isolation, Bash (bats), and Bash (cleanup-strays). Focused reruns were green;
no child processes remained after the durable runs.

## Scoped re-review fix round 3

RED: the new real-process intent checkpoint was unreachable before the fix;
partial deterministic directories created before the workspace boundary returned
could be selected by intent-only recovery. GREEN: intent now records
`creating` before creation and advances atomically to `created` only after the
boundary returns. A `creating` intent with no workspace retries creation; a
`creating` intent with any deterministic workspace path fails closed and never
enters QPO. The existing `created` post-boundary orphan recovery remains
unchanged. Focused A8/recovery/relay tests passed 34/34; campaign/docs was
rerun after the focused suite (no failure output; prior durable campaign/docs
evidence remains 403/403). `git diff --check` passed.

## Scoped re-review fix round 4

RED: `npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/campaignProductionSafety.test.mjs --testNamePattern='ready workspace'` failed 1/1. The real recovery child created the deterministic workspace and then attempted to publish boundary readiness, but the old runtime did not provide that boundary capability (`TypeError: publishWorkspaceReady is not a function`). This is the exact pre-fix interval in which creation had completed but the caller had not durably advanced the intent.

GREEN: `createWorkspaceBoundary` now receives `publishWorkspaceReady` and must invoke it before returning. The production workspace boundary invokes it as its final successful action after generator workspace creation. The callback first proves the exact canonical workspace/knowledge/baseline coordinates and atomically advances the same-attempt intent to `created`; a boundary that returns without that proof, or publishes it twice, fails closed. The new real-process checkpoint kills after readiness is durable but before the boundary returns; restart reconstructs the exact orphan without recreating or overwriting it. Intent-before-create remains retryable, partial deterministic creation remains rejected, completed-orphan adoption remains intact, and relay ordinal recovery is unchanged.

Focused verification:

- `npx vitest run .../campaignProductionSafety.test.mjs --testNamePattern='ready workspace|orphan workspace|workspace creation|partial creation'` — 1 file, 4 passed.
- `npx vitest run .../campaignProductionSafety.test.mjs .../productionQpoRuntime.test.mjs .../relayClaim.test.mjs .../campaignRecovery.test.mjs .../qpoInvocation.test.mjs` — 5 files, 43 passed.
- `npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign` — 34 files, 391 passed.
- `git diff --check` — exit 0.

Scoped self-review: checked that intent alone remains insufficient, readiness publication cannot be moved to a caller post-return hook, the readiness callback validates canonical exact coordinates before advancing state, and incomplete/double-published boundaries fail closed. The change performs no QPO event writes and does not alter relay claim recovery.

## Scoped re-review fix round 5

### F1 — receipt TOCTOU

RED: a production-runtime test swapped the external orchestrator receipt after `validateLane` and before materialization; the prior runtime completed and could pass unvalidated bytes to QPO. GREEN: validation retains the exact bytes/digest, materialization verifies the external coordinate against that digest immediately before copying, and runtime parses/uses only the identical attempt-local receipt for QPO and binding. The swap now fails before workspace or QPO boundaries.

### F3 — authorized retry authority

RED: a persisted authorized retry state was not distinguishable and was rejected before revalidation. GREEN: `qpo_authorized` persists both the receipt digest and originating halted event identity; every restart re-reads the authority, rejects digest drift/removal, and propagates the persisted digest through `qpo_bound` and `qpo_completed`.

### F5 — third lock contender

RED: a deterministic real-filesystem third contender acquired the canonical path while a stale owner was quarantined. GREEN: a live reclamation guard prevents a contender from retaining ownership during quarantine; guard creation rechecks the observed owner, and a contender that races the absent-path syscall releases its provisional record and fails closed. The three-party regression passes.

### Production exact protected ledger

RED: an exact-source snapshot carrying the protected materialization mappings was rejected because the reader required the mapping count to equal only manifest-family files. GREEN: exact validation now partitions manifest mappings from the protected receipt and knowledge mappings, requires exact coordinates and equal source/materialized bytes, verifies the receipt target, and recomputes the protected knowledge ledger digest against the lock without allowing unrecognized extras.

### Pre-start lease retry

RED: a live pre-start preparation error released through the terminal-only path and left a same-process lease stranded. GREEN: a lease `abort` path is available solely before `attempt_started`; a failed preparation releases its owned lease, while ordinary release retains the terminal-event requirement. The same runtime then retries successfully.

Focused RED/GREEN verification:

- F1 runtime receipt swap plus materializer: 1 focused runtime test and 9 materializer tests passed after GREEN.
- F3 projection/recovery: 17 passed.
- F5 and lease retry focused: 7 passed.
- Protected-ledger exact reader: 38 passed.
- Combined production/runtime/recovery/lock/lease/exact/A8: 9 files, 118 passed.
- Campaign/docs: 34 files, 395 passed.

Scoped self-review: retained immutable no-replace materialization, exact one-to-one manifest mappings, canonical lock ownership, terminal lease release, and prior workspace/relay recovery behavior. No QPO service event writes were introduced.

## Exceptional scoped re-review fix round 6

RED: real-filesystem protected knowledge tests created (1) a leaf symlink to an external `SECRET-ANSWER` file and (2) a symlinked external directory. The prior materializer followed the leaf symlink and republished its target as an ordinary attempt-local file; the directory case reached an incidental `EISDIR` rather than a provenance rejection.

GREEN: protected knowledge tree walking now rejects symlinked roots, directories, and leaves before publication. Every protected source read performs `lstat` no-follow checks plus canonical containment under the declared root, repeats those checks after reading to narrow lstat/read TOCTOU, and rejects non-regular files or escapes. The production runtime regression confirms failure before workspace and QPO boundaries; fixture materialization uses the same boundary set. Regular protected-ledger and exact validation remain green.

Verification:

- Focused leaf and directory symlink RED reproduced, then GREEN: 2/2.
- Affected materializer/runtime/exact/A8 suites: 4 files, 78 passed.
- Campaign/docs: 34 files, 398 passed.
- `git diff --check`: exit 0.

Scoped self-review: the change does not weaken receipt byte binding, immutable publication, exact protected ledger equality, workspace no-follow checks, lease terminal release, or recovery behavior. No QPO service event writes were added.

## Exceptional scoped re-review fix round 7

RED: the reviewer probe created a real `linked-parent -> answer-keys` ancestor
under the trusted frozen root, with `knowledge_root=linked-parent/knowledge` and
a real final directory containing `SECRET-ANSWER`. The round-6 materializer
treated `realpath(knowledge_root)` as its new trust anchor and published the
external bytes. The focused regression therefore resolved instead of rejecting.
A second RED check showed that a symlink used as the claimed frozen-root anchor
also resolved and materialized its external bytes.

GREEN: protected knowledge now derives its immutable trust anchor solely from
the validated lock coordinate (`lock.frozen_root`). It requires lexical containment
below that coordinate, rejects a symlink at the anchor or at every component to
the knowledge root and each leaf, and then independently requires canonical
containment. The same no-follow check runs before and after each protected read,
so a stable or swapped ancestor/leaf symlink fails before the publisher,
workspace, or QPO boundary. The controlled production A8 fixture retains its
independently validated frozen artifact root as that anchor.

Verification:

- RED: `npx vitest run .../inputMaterialization.test.mjs --testNamePattern='claimed trusted frozen-root'` — 1 failed; prior code resolved a materialization result.
- GREEN: `npx vitest run .../inputMaterialization.test.mjs` — 1 file, 14 passed, including stable ancestor, trusted-anchor, and mid-read ancestor-swap cases.
- GREEN: `npx vitest run .../productionQpoRuntime.test.mjs --testNamePattern='ancestor symlink'` — 1 file, 1 passed; workspace and QPO spies remained uncalled.
- Affected materializer/runtime/exact/A8 suites: 4 files, 82 passed.
- Campaign/docs: `npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign lib/tests/qaSkillDocumentationBenchmark.test.mjs` — 35 files, 409 passed.
- `git diff --check` — exit 0.

Scoped self-review: checked that no escaped canonical root becomes a new trust
anchor; both lexical and canonical proof are mandatory; protected materialized
rows still retain their exact source/digest mapping; and no publication occurs
until the whole protected tree has passed source checks. Prior receipt binding,
exact-ledger validation, workspace recovery, lock, and lease behavior remain
outside this narrow change.
