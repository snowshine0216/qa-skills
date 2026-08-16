# Task 5 — durable production child relay and recovery

## RED evidence

Ran the required focused command before implementation:

```text
npx vitest run .../qpoInvocation.test.mjs .../relayClaim.test.mjs .../campaignRecovery.test.mjs
```

It failed as expected: `relayClaim.mjs` did not exist and bound-state `resume` rejected with `CAMPAIGN_CLI: resume requires a persisted nonterminal same-attempt QPO pause or halt`.

## GREEN evidence

```text
npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/qpoInvocation.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/relayClaim.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/campaignRecovery.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/campaignCli.test.mjs
```

Result: **4 files passed, 26 tests passed**. `git diff --check` also passed.

## Implementation

- Added durable relay claim records (`claimed`, `dispatching`, `completed`, `failed`) with stable claim identity and matching receipt/adjudication checks.
- Routed canonical QPO invocation relay through optional durable claims; dispatching is fail-closed as `DISPATCH_UNCERTAIN`.
- Added current-byte operator-decision receipt/artifact verification, plus `--operator-decision-receipt` parsing and live service wiring.
- Sequenced CLI completion as `qpo_bound` → verify/dispose workspace → `qpo_completed`, and made bound resume complete without rerunning QPO.
- Restored fixture prepare→run durability by recreating the event journal only after the fixture-reset boundary; the journal is therefore present for subsequent process invocations.

Authorized integration files changed: `run-campaign.mjs`, `productionRuntime.mjs`, `cliArgs.mjs`, and `campaignCli.test.mjs`.

## Self-review

- No Task 1 projection transitions were relaxed.
- The Task 4 approved-input/materialization call remains inside `productionQpoRuntime.runQpo` before workspace/QPO boundaries.
- The CLI printer still only prints paths present in returned result objects; manifest validation remains in `createQpoInvocation`.

## Concerns

- Production relay is exposed through the canonical invocation adapter and claim store; the existing real QPO executor still needs the parent orchestrator to supply relay receipt/adjudication callbacks for a complete external dispatch loop.

## Fix Round 1

Production QPO execution now constructs `createQpoInvocation` with canonical filesystem adapters and a durable relay store. Raw stdout is retained only inside the adapter; the returned QPO result exposes `relay_claims`, not raw manifest paths. The process printer now accepts only explicit claimed relay outputs, so preparation and semantic manifests cannot be recursively discovered and printed.

`relayClaim.mjs` now keys claims by canonical manifest path, current digest, and attempt identity; completion/adjudication receipts validate issuer, schema, identity, path, digest, state, and dispatch identity. Operator decisions require canonical attempt paths and current artifact rehashing. Fixture reset recreates the durable journal after its reset boundary.

Verification:

```text
npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/productionQpoRuntime.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/qpoInvocation.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/relayClaim.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/campaignRecovery.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/campaignCli.test.mjs

Test Files  5 passed (5)
Tests  37 passed (37)
```

### Continuation — parent-owned dispatch handoff

The production default no longer supplies a no-op dispatcher. A durable claim without an injected parent dispatcher remains `claimed` and is returned as a printable handoff containing claim ID, claim root, canonical manifest path, and digest. The canonical adapter marks `dispatching` only immediately before a real injected parent callback. Re-entry checks injected completion/adjudication readers before returning `DISPATCH_UNCERTAIN`.

Added direct adapter tests: `returns a durable claimed handoff without dispatching when no parent dispatcher is injected` and `marks dispatching before invoking an injected parent dispatcher`.

```text
npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/productionQpoRuntime.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/qpoInvocation.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/relayClaim.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/campaignRecovery.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/campaignCli.test.mjs

Test Files  5 passed (5)
Tests  39 passed (39)
```

### Remaining Fix Round 2 operator hardening

The operator reader now resolves both receipt and decision-artifact paths and rejects aliases/escapes, uses the parent-boundary issuer, and the production reader no longer uses an allow-all validator.

Focused five-suite command rerun: **5 files passed, 39 tests passed**.

### Remaining Fix Round 2 atomic composition

`createRelayClaimStore` now requires and uses `withClaimLock` and `atomicReplace`. Claim/index creation is held under its stable-key lock; dispatch, completion, and adjudication use a claim lock and atomic replacement. Production composes the lock from `createOwnerLock` and mutable record publication from a synced same-directory temporary-file rename. The claim test now uses a real SHA-256 digest.

Focused five-suite command rerun: **5 files passed, 39 tests passed**; `git diff --check` passed.

### Fix Round 2 relay concurrency coverage

`relayClaim.test.mjs` now uses real SHA-256 and adds `serializes concurrent same-key claims and dispatch transitions` plus `does not reuse a failed claim until an authorized retry advances its ordinal`. These cover one claim ID under concurrent claims, exactly one dispatch start / one uncertain loser, strict adjudication, and ordinal two only after an authorized retry.

```text
npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/productionQpoRuntime.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/qpoInvocation.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/relayClaim.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/campaignRecovery.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/campaignCli.test.mjs

Test Files  5 passed (5)
Tests  41 passed (41)
```

### Fix Round 2 canonical receipt persistence

Claims now return canonical claim-owned receipt paths under `relay-claims/receipts/<claimId>/`: `completion.json` and `confirmed-not-dispatched.json`. Production re-entry readers use realpath equality before loading either current receipt.

Focused five-suite command rerun: **5 files passed, 41 tests passed**; `git diff --check` passed.

## Fix Round 2

`executeQpo` now retains raw pause stdout for canonical manifest parsing. Production only invokes the relay adapter when stdout contains a spawn marker; completed output does not require a pending-manifest trace. The production registry adapter reads durable `trace.jsonl` spawn-manifest rows rather than assuming a fixed manifest location. An adopted confirmed-not-dispatched claim becomes a `halted` runtime outcome, which `campaignCli` persists as `qpo_halted` with the claim digest.

```text
npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/productionQpoRuntime.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/qpoInvocation.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/relayClaim.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/campaignRecovery.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/campaignCli.test.mjs

Test Files  5 passed (5)
Tests  39 passed (39)
```

### Fix Round 2 continuation (fresh implementer)

Added real filesystem coverage for canonical operator-decision receipts: canonical authorization succeeds; receipt aliases/escapes, removed or changed artifacts, wrong issuer, malformed decision time, and absent operator/authority fields are rejected before a QPO boundary can be invoked. The reader now requires the receipt to live beneath the canonical QPO run directory.

Added a real event journal/projection recovery test for `qpo_halted` from a confirmed-not-dispatched relay result, followed by a current-byte operator authorization and same-attempt completion. This exposed and fixed a projection defect: `qpo_run_id` was discarded on paused/halted transitions, making a later receipt impossible to bind to the persisted halt. Relay adjudication now also requires an ISO parseable `decided_at` timestamp.

Focused verification:

```text
npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/operatorDecision.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/campaignRecovery.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/relayClaim.test.mjs

Test Files  3 passed (3)
Tests  14 passed (14)
```

```text
npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/productionQpoRuntime.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/qpoInvocation.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/relayClaim.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/campaignRecovery.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/campaignCli.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/operatorDecision.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/eventStore.test.mjs

Test Files  7 passed (7)
Tests  61 passed (61)
```

`git diff --check` passed.

## Fix Round 3 — source-backed manifest registry

The production relay no longer consumes a nonexistent `spawn_manifest` trace
kind. The established producer writes an `llm` dispatch record before emitting
`SPAWN_MANIFEST`; that record now carries the exact SHA-256 of the manifest.
When QPO is invoked from a campaign attempt, the trusted identity is passed in
the process environment solely to publish a pending manifest. The manifest
writer resolves the QPO run directory through `realpath` before persistence,
preventing `/var` versus `/private/var` aliases from weakening same-attempt
matching.

Production consumes only those dispatched records, canonicalizes their manifest
paths, assigns the invocation's already-canonical identity, and requires the
trace digest to equal the reread manifest digest. The manifest itself still
must carry the same identity, pending status, and canonical QPO run directory.
No Node-side dispatcher was added: an accepted record creates the existing
durable `claimed` handoff for the parent orchestrator.

The new production regression invokes the real `runSingleAgent` manifest writer
inside the attempt QPO directory, then asserts `runQpo` returns a claimed relay
handoff. It also exposed an existing real-filesystem path that referenced
`rename`/`rm` without importing them; the runtime now imports those filesystem
boundaries.

Verification:

```text
npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/productionQpoRuntime.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/qpoInvocation.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/relayClaim.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/campaignRecovery.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/campaignCli.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/operatorDecision.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/eventStore.test.mjs skills/qa-plan-orchestrator/scripts/test/spawnAgents.test.mjs skills/qa-plan-orchestrator/scripts/test/trace/llmTrace.test.mjs

Test Files  9 passed (9)
Tests  113 passed (113)
```

`git diff --check` passed.
