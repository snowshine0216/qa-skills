# Stage 1 implementation bindings

Revision 1. Complements `contracts.md` sections 1–3 and `stage-1-plan.md`; proposed until the Stage 1 plan is approved. Existing broad-plan schema identities and thresholds are unchanged.

## Public protocol and actor authority

All commands use the existing `skills/qa-browser-test/scripts/lib/pipeline/runStage.mjs` entrypoint and its current verb/runDir argument convention. Register every additional value flag in `pipeline/cliFlagTable.mjs`; test the real parser. Payloads are UTF-8 JSON files, never shell fragments. Validate IDs before resolving paths. For new verbs, CLI usage errors exit 1 and rejected runtime/evidence operations exit 3; existing verbs retain their current exit-code contract; accepted commands exit 0 and print a JSON result. Unsupported modes/versions reject before any booking.

| Verb | Additional input | Owner and result |
|---|---|---|
| `adopt-execution-policy` | `--policy-file`, `--bindings-file` | `policyCli.mjs`; validates approved digests and quiescence, then publishes policy/bindings commit |
| `disable-execution-policy` | none | `policyCli.mjs`; records disabling, returns outstanding actor/hold settlement requirements; completes only after quiescence |
| `record-checkpoint` | `--checkpoint-file` | `checkpointCli.mjs`; envelope provides run/unit/generation/sequence; validates/fences and writes immutable spool; does not claim parent acceptance |
| `ack-control` | `--ack-file` | `checkpointCli.mjs`; generation, decision ID/sequence and `safe_stop` boolean bind the acknowledgement; stopped ack is not a terminal actor receipt |
| `prepare-auxiliary` | `--auxiliary-file` | `auxiliaryCli.mjs`; parent-only validation/freezing, returns existing dispatch-manifest shape with auxiliary kind and pinned identity |
| `mark-auxiliary-dispatched` | `--aux-id`, existing attempt/correlation/output flags | `auxiliaryCli.mjs` delegates to `markUnitDispatched`; rejects unregistered auxiliary identity |
| `commit-auxiliary` | `--aux-id`, `--result-file`, existing attempt flag | `auxiliaryCli.mjs`; validates dedicated outcome, terminal lifecycle and canonical evidence before publishing |
| `advance-dispatch-pool` | existing flags | `advanceDispatchPoolCli.mjs` calls `controlTick.mjs` even if no child completed; returns control decisions alongside existing manifest/outcome fields |
| `record-blocker-resolution` | `--blocker-id`, `--evidence-file` | `recoveryCli.mjs`; repair evidence requests one fresh reprobe; never directly releases a hold |
| `resume-affected` | `--blocker-id` | `recoveryCli.mjs`; exact successful reprobe is mandatory; releases pending/eligible derived holds only |

`record-checkpoint` is invoked by both planned and auxiliary children; its `unit_id` is the auxiliary ID when `kind=auxiliary`. Attempt generation must match the authoritative lifecycle record, not merely a caller number. Parent response identity is `(run_id, unit_id, generation, decision_sequence)`; receipts and acks use that same identity. A stale ack cannot release a lease. Parent-role restrictions are orchestration authority checks, not claims of OS sandbox isolation.

Auxiliary work uses the existing `qa-scenario-executor` role with a dedicated `auxiliaryPrompt.mjs` contract selected by kind; no new role is required. The prompt forbids planned verdict/manifest writes and specifies its own outcome file. The three deployed executor role files gain a kind discriminator before their scenario-only output and screenshot instructions: auxiliary defers to the frozen auxiliary body and its outcome/container rules, while scenario retains existing instructions. Planned result validation remains unchanged. Validate auxiliary outcomes before the unconditional planned-manifest guard in `atomicUnitCommit.mjs`, via a dedicated auxiliary branch; never weaken that guard to accept arbitrary IDs.

## Frozen auxiliary and outcome schemas

`qbt-auxiliary/v1` frozen envelope fields:

- `schema_version`, `run_id`, `aux_id`, `subtype` (`readiness|diagnosis|reprobe` in S1), `scope`, `reset_epoch`, `proposal_digest`, `parent_planned_ids`, `body`, `budgets`, `lease_requirements`.
- Body contains approved probe steps, sourced independent oracle, required evidence and reset/cleanup recipe; it cannot substitute a fixture or weaken the oracle.
- Identity is SHA-256 over a canonical object containing run, subtype, exact structured scope/reset epoch and proposal digest. Canonical encoding recursively sorts object keys, preserves array order, uses UTF-8 JSON, rejects undefined/nonfinite values. Digest excludes `aux_id` itself. `blocker_id` uses the same encoding over run ID, scope, prerequisite ID and reset epoch. Hash content includes exact identity, never display labels or messages.
- Attempts add `generation`, approved lane/session/account/lease binding, runtime actor correlation, deadline and output path. Resolve all evidence under `auxiliary/<aux_id>/attempts/<generation>/`; canonical outcome is `auxiliary/<aux_id>/result.json` after validated commit.
- `budgets` uses `max_active_seconds:300`, `max_attempts:2` per `(subtype, scope, reset_epoch)`; readiness/diagnosis/reprobe do not consume S2 exploration allowance. Reserve before dispatch, use the earliest subtype/run deadline, retain unresolved reservation until terminal receipt, settle once. No outstanding actor may be replaced merely because the time limit elapsed.

`qbt-auxiliary-result/v1` contains `schema_version`, `run_id`, `aux_id`, `generation`, `proposal_digest`, `scope`, `reset_epoch`, `outcome`, `observations`, `evidence_refs`, `started_at`, `finished_at`, `active_seconds`, and `usage`. Outcomes: `passed|failed|blocked|inconclusive|cancelled|budget_exhausted`. Unknown/unmeasured active seconds or usage is null with explicit provenance. `passed` readiness/reprobe requires the exact frozen oracle and current fingerprint; diagnosis contributes observations only and cannot resolve a prerequisite. Auxiliary pass never grants planned coverage credit. Child outcome claims remain subject to parent validation, generation fencing and terminal actor receipts.

S2 adds `exploration` as a subtype, an extra charter binding and its outcome mapping. S1 rejects that subtype explicitly; the shared auxiliary identity/container API is the dependency handed to S2. No S1 exploration budget, permit implementation or charter dispatch is implied.

## Lock and crash contract

Extend the existing commit lock with an optional validated claim bound to canonical runDir, lock instance and active lifetime. Only the lock-owning callback creates one; caller-supplied booleans are not authority. The lock implementation may track its active handle at the I/O boundary. Event wrappers, `stageDispatchLedger`, booking and auxiliary commit forward the active claim. Wrong-run/expired claims reject; existing callers without claims retain acquire/release behavior. Tests force nested calls to prove no reacquisition/deadlock and verify disposal after errors.

Order is dispatch advance then commit. Split existing lane authentication and lifecycle close effects out of the locked segment; after each effect reacquire and revalidate the current booking intent, run policy, generation, scope, source cursor and lease. A failed effect records a diagnostic, never a booked actor. External work cannot run inside either lock. Race tests run a concurrent blocker append while authentication is suspended and require a later attempted booking to be refused.

`bookingLedger.bookedNotLaunched` is insufficient proof of actor absence. Reconcile booking/start generation with `runtimeTerminationIo` bindings and ledger receipts. Missing actor binding means uncertain/booked, so adoption remains blocked; it is never evidence of no actor. Restart revalidates unlaunched bookings and does not dispatch twice. Blocker-first refuses the booking; already-booked affected work receives control/termination handling and remains visible as in flight. Use actual actor terminal evidence before session/fixture reassignment.

Findings sync is an explicit post-commit effect. `commitFindingsPhase.mjs` retains canonical hydration/stamping/capture publication under a short commit claim and emits an intent keyed by shared-source digest, unit and generation. `findingsSyncQueue.mjs` owns persisted pending/running/completed/failed intent state and a single active sync-process identity per shared source. `findingsSyncRunner.mjs` launches the existing local sync command asynchronously outside both locks; it is a local I/O subprocess, not an agent/provider launcher. The active parent services it without awaiting completion in the tick. Completion records bound evidence under a short lock; stale generation completions cannot overwrite new attempt metadata. Timeout/error remains warning-only, with durable captured findings retained and explicit pending/failed sync status. On restart, reconcile the exact recorded process identity before retry; do not treat a missing receipt or reused PID as termination. If identity cannot be established, leave sync needs-attention rather than launch a duplicate; checkpoint/admission continues. Tests must suspend sync, then commit a blocker and reject matching booking while that sync is still pending, and test crash-before/after completion publication.

## Observation and status ownership

New focused modules own checkpoint validation, prerequisite identity, policy publication, controller event I/O, auxiliary lifecycle/CLI/prompt/usage, control tick, scoped admission/recovery, version adapters, live projection and source collection. Exact ownership inventory is in `stage-1-work-items.json`. Never put all of these responsibilities in `controllerRepository.mjs`.

Per-attempt checkpoints and control receipts follow `contracts.md`. Durable parent `control_tick` events record injected `observed_at` on every active tick; projection exposes this as parent liveness independently from child heartbeat and meaningful progress. A browser GET cannot append a tick. Controller journal rejects stale/conflicting events visibly. Rebuildable snapshots are never authoritative over the journal/policy sources.

The public live payload is `live_progress` with `schema_version:qbt-live-progress/v1`, `run_identity`, `policy_mode`, `control_state`, `source_versions`, `event_cursor`, `generated_at`, `coverage`, `blockers`, `observations`, `findings`, `lanes`, `liveness`, `next_action`, `time`, `cost` and `input_errors`.

- `coverage` has independent `scenarios`, `units`, `checks`, `auxiliary` groups. Each has a known total or null, source status counts, plus explicitly labelled held-unattempted count. Holds overlay pending work and are not added again to totals. Version-unsupported check counts are unavailable, not fabricated.
- `source_versions` records source path, schema/digest, journal cursor and source timestamp; unreadable required sources populate `input_errors` and prohibit overall-green current state. The fresh projection is injected identically into CLI and dashboard, even if a final report exists.
- `blockers` carry exact cause/state/evidence/affected IDs/next action; sort unresolved before resolved, then stable blocker ID. `findings` separates already-confirmed versus candidate records from existing stores; S1 does not implement the S2 behavioral store or promote candidates.
- `liveness` contains parent last tick, child heartbeat and meaningful progress timestamps, with fresh/stale/unavailable status. `time` separates wall, known active and idle durations with provenance; never derive unmeasured activity by subtracting arbitrary gaps from wall time. `cost` has known/partial/unavailable provenance and null for unknown amounts.
- `policy_mode` uses `off|observe|enforce` only for a valid policy; missing policy reports legacy, malformed policy reports unavailable plus error. `observe` emits recommendations but does not suppress/release planned work. Controller state and test verdict remain separate.

All repository reads occur in `liveProgressRepository.mjs` or existing server I/O boundaries; the reducers remain pure. Live HTTP/CLI reads must not reconcile, rewrite usage, publish snapshots or change files. Active controller ticks own persisted snapshots. Keep the old report as historical context while labelling the new card as current execution state.

## UI-to-data binding

Navigate to run → existing endpoint → collect current journals/policy → pure projection → `detail.live_progress` → live region. Timer/manual/visibility refresh use the same endpoint but replace only live content; never call `openRun` or whole-page `renderL2` on a refresh. Store refresh state per dashboard context, with explicit stop/dispose on navigation. Preserve existing API revision mismatch behavior and safe artifact-link confinement. Add no write endpoint.

At 15-second visible intervals, serialized refresh yields updated current data or a stale/error notice without discarding last valid data. Stale navigation response cannot alter the new run; leaving detail pauses polling, returning resumes immediately, terminal state stops automatic polling but preserves manual refresh. Tests use the actual server plus synthetic filesystem transitions; network interception is limited to delaying/failing a response for race tests, not replacing the projection under test.

## Evidence ownership

Existing source files are marked existing, new implementation/tests proposed, historical paths historical in the active index. Relative `output/` evidence paths there resolve at the **primary checkout**, never this managed worktree; they are not current-behavior evidence. Tests use temporary data; only captured test reports/screenshots and review receipts are copied to primary output.

Planning validation/reviews live under primary `output/qa-browser-test-enhancement/BCIN-9446/runs/20260922-stage-1/reports/planning/`; Stage 1 RED/GREEN and human-review captures under `reports/s1/`. The source-authored digest/report summaries in this docs directory are review artifacts, not execution receipts. No immutable benchmark evidence is published by S1.
