# QPO Stage 3 Review Remediation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the fixture-backed `prepare`, `verify`, `run`, `resume`, `evaluate`, and `report` campaign flow immutable, recoverable, input-approved, relay-safe, exactly derived, archive-independent, and score-correct without retrieving live campaign inputs.

**Architecture:** Keep `campaignCli.mjs` and `productionQpoRuntime.mjs` as orchestration boundaries and move trust-sensitive behavior into small pure or dependency-injected modules. Persist lifecycle checkpoints before destructive work, use create-or-verify publication for durable artifacts, pass immutable approved input bytes into attempt-local materialization, and make exact, semantic, and reporting consumers share validated snapshots instead of rereading paths.

**Tech Stack:** Node.js ESM, native `node:fs/promises`, native `crypto`, Vitest 4, Bats, existing QPO parsers and frozen-evidence helpers.

## Global Constraints

- Work only in `/Users/xuyin/.codex/worktrees/qpo-s3/qa-skills` on branch `codex/golden-backtest-handoff-s3`.
- Follow strict RED-GREEN-REFACTOR: every behavior change starts with a focused failing test and records the failing and passing command in the task report.
- Use pure functions, immutable data, explicit dependencies, and explicit data flow; keep side effects at system boundaries.
- Do not mutate function arguments or shared state.
- Keep new functions focused near 20 lines and below 50 lines; keep new modules near 200 lines.
- Use native `fetch` if network-shaped adapters are needed; do not add Axios.
- Do not retrieve live Jira, GitHub, Confluence, Figma, Tavily, research, Feishu, Teams, or other campaign inputs.
- Do not configure campaign credentials, generate a measured plan, freeze Stage 4 inputs, modify integration PR #674, merge a protected branch, or begin Stage 4.
- Preserve the approved three-case cohort, `cutoff_clean` and `design_shadow` lanes, cutoff policy, QPO model policy, and answer-set sources.
- `eventStore` remains the only writer of `events.jsonl` and `campaign-state.json`.
- A rejected event leaves the durable journal and projection byte-for-byte unchanged.
- `qpo_bound` is durable before workspace disposal; `qpo_completed` is legal only after verified disposal.
- Production `run` and `resume` validate the approved lock before workspace or subprocess side effects and execute only from attempt-local materialized inputs.
- Production child relay/dispatch passes only canonical, pending, same-attempt manifests through durable relay claims.
- Fixture and production exact evaluation use `readExactAttempt`; fixture acceptance does not hydrate `evidence/exact.json`.
- Semantic consumers validate current archive bytes and consume the immutable byte snapshot returned by that validation.
- Only the lowest numeric score-eligible attempt per case/lane/trial contributes to score aggregates or repetition.
- Preserve M4 as a historical TDD-evidence ruling and M7 as a Stage 4 authenticated-Figma prerequisite.
- Do not invoke `stage-done` until Stage 3 A1-A6, the same-attempt six-command fixture flow, production non-live tripwires, and an independent whole-branch review are clean.

---

## Context

The independent scoped review at `.superpowers/sdd/stage3-execution-plan/final-review.md:147` found C1-C3 and I3 not addressed and added N1-N3. The approved remediation contract is `docs/superpowers/specs/2026-08-09-qpo-stage3-review-remediation-design.md`; it supersedes the simpler lifecycle, stale-owner reporting, fixture exact input, and input-only verification assumptions in the original Stage 3 plan.

The focused baseline at plan creation is 15 Vitest files / 89 tests passing. Current orchestration is concentrated in `lib/campaign/campaignCli.mjs` and `lib/campaign/productionQpoRuntime.mjs`; the tasks below deliberately extract journal framing, owner locks, no-replace publication, approved input materialization, relay claims, exact scenario matching, semantic archive reading, and attempt eligibility into focused modules.

## Decisions likely to change

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| Journal framing location | Add `journalRecord.mjs` and keep `eventStore.mjs` as the only I/O writer | Inline framing and recovery inside `eventStore.mjs` | Low now; medium after more event types depend on framing |
| Lock ownership model | Share one injected `ownerLock.mjs` implementation between projection locks and attempt leases | Maintain separate lock and lease algorithms | Medium; separate implementations invite divergent recovery semantics |
| Durable publication | Add `immutablePublication.mjs` for create-or-verify bytes and receipts | Repeat ad hoc `wx` writes in binding, materialization, and archive code | Medium; retry behavior would otherwise drift across artifact types |
| Binding runtime split | Add `productionQpoBinding.mjs` and leave `productionQpoRuntime.mjs` as an orchestrator | Grow `productionQpoRuntime.mjs` with recovery logic | Low now; high once failure injection and retry states multiply |
| Input trust split | Add `approvedInputs.mjs` and `inputMaterialization.mjs` | Extend `createInputVerifier` to create workspaces and copy files | Medium; conflating verification and side effects obscures the pre-side-effect gate |
| Relay persistence | Add `relayClaim.mjs`; keep manifest validation in `qpoInvocation.mjs` | Treat validated stdout paths as sufficient | Medium; durable uncertainty and operator adjudication require explicit state |
| Exact matching | Add pure `exactScenarioEvidence.mjs` beneath `exactAttemptReader.mjs` | Add more whole-file matching inside the reader | Medium before Stage 4; high after reports depend on coordinate shapes |
| Semantic validation | Add `semanticArchiveReader.mjs` returning a deeply frozen byte-backed snapshot | Re-hash paths independently in each consumer | Low now; medium once archive schemas evolve |
| Score eligibility | Add pure `attemptEligibility.mjs` shared by repository and builder | Filter independently in report and repetition code | Low now; high after measured reports exist |

## Assumptions & open questions

- The human has approved `docs/superpowers/specs/2026-08-09-qpo-stage3-review-remediation-design.md` through the instruction that resumed this handoff.
- The existing stage branch and worktree remain the implementation target.
- `gpt-5.6-terra` is the cheaper implementation/review model for Tasks 1-9; escalate only fix rounds 4-5 as required by the subagent-driven-development skill.
- The final whole-branch reviewer uses the most capable available model because it is an architecture and integration review.
- There are no unresolved implementation questions. Approval of this plan's change-prone decisions is the only remaining pre-implementation gate.

## Out of scope

- Live evidence capture, credential setup, Stage 4 lock creation, measured trials, or semantic-agent execution outside deterministic fixtures.
- Changes to cohort membership, lane definitions, cutoffs, model policy, answer sets, M4, or M7.
- General-purpose transaction, queue, or lock frameworks outside the plan-quality campaign.
- A pull request, merge to `codex/golden-backtest-handoff`, protected-branch merge, or Stage 4 prompt.

## File structure

| Path | Responsibility |
|---|---|
| `lib/campaign/journalRecord.mjs` | Canonical record digest, framing, replay parse, and final torn-tail recovery decision |
| `lib/campaign/ownerLock.mjs` | Tokenized PID/host ownership, liveness, quarantine/reclaim, and token-safe release |
| `lib/campaign/immutablePublication.mjs` | Create-or-verify destination bytes and no-replace receipts |
| `lib/campaign/productionQpoBinding.mjs` | Discover, publish, verify, and dispose a same-attempt QPO binding |
| `lib/campaign/approvedInputs.mjs` | Read and validate approved lock receipt plus immutable lock bytes |
| `lib/campaign/inputMaterialization.mjs` | Publish attempt-local frozen files, derived manifest, and receipt |
| `lib/campaign/relayClaim.mjs` | Durable child relay claim lifecycle and uncertainty/adjudication rules |
| `lib/campaign/operatorDecision.mjs` | Validate and revalidate parent operator decision/adjudication receipts |
| `lib/campaign/exactScenarioEvidence.mjs` | Jira cutoff partition, GitHub expectation derivation, scenario-local matchers, and coordinates |
| `lib/campaign/semanticArchiveReader.mjs` | Filesystem-backed archive snapshot validation and deep freezing |
| `lib/campaign/attemptEligibility.mjs` | Score eligibility, canonical attempt selection, row/metric eligibility |

## Steps

### Task 1: Make campaign journal replay and lifecycle validation durable

**Findings:** C1 journal poisoning, fresh terminal acceptance, evaluation prior-state gaps.

**Files:**
- Create: `skills/qa-plan-orchestrator/benchmarks/plan-quality/lib/campaign/journalRecord.mjs`
- Modify: `skills/qa-plan-orchestrator/benchmarks/plan-quality/lib/campaign/campaignProjection.mjs`
- Modify: `skills/qa-plan-orchestrator/benchmarks/plan-quality/lib/campaign/eventStore.mjs`
- Test: `skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/campaignProjection.test.mjs`
- Test: `skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/eventStore.test.mjs`

**Interfaces:**

```js
frameJournalEvent(event) // -> canonical JSON plus "\n", with record_digest
parseJournal(bytes) // -> { events, validByteLength, incompleteTail }
projectCampaignEvents(events) // -> deeply frozen projection
createEventStore({ fs, root, now, withProjectionLock, uniqueToken })
// fs adds open(path, flags), truncate(path, length), syncFile(handle), copyFile(source, destination)
```

- [ ] **Step 1: Write RED lifecycle and journal tests**

```js
it('rejects a duplicate start without changing journal or projection bytes', async () => {
  await store.append(started)
  const before = await durableBytes(root)
  await expect(store.append({ ...started, event_id: 'duplicate-start' })).rejects.toThrow('already exists')
  expect(await durableBytes(root)).toEqual(before)
  await expect(store.replay()).resolves.toMatchObject({ attempts: { [key]: { stage: 'qpo_running' } } })
})

it.each(['qpo_paused', 'qpo_halted', 'qpo_bound', 'qpo_completed'])('rejects fresh %s', type => {
  expect(() => projectCampaignEvents([qpoEvent(type)])).toThrow('requires a started same-attempt lifecycle')
})

it('repairs only a final non-newline fragment and rejects complete corrupt records', async () => {
  await appendRaw(eventsPath, '{"partial":')
  await expect(store.replay()).resolves.toMatchObject(validProjection)
  await appendRaw(eventsPath, '{"complete":"corrupt"}\n')
  await expect(store.replay()).rejects.toThrow('complete journal record is corrupt')
})
```

- [ ] **Step 2: Run the focused RED command**

Run: `npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/campaignProjection.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/eventStore.test.mjs`

Expected: FAIL because candidate events are appended before projection, records have no digest/framing recovery, and fresh QPO terminal states are accepted.

- [ ] **Step 3: Implement canonical framing and complete transition rules**

Implement `journalRecord.mjs` as pure canonicalize/digest/frame/parse helpers. In `eventStore.append`, replay and project `[...events, candidate]` while holding the projection lock, return the existing projection for an identical duplicate `event_id`, reject conflicting ID reuse, then append one framed record, sync it, and atomically publish the already-computed projection. Repair only a non-newline final fragment by copying it to `events.jsonl.recovery-<token>`, truncating to `validByteLength`, syncing, and replaying.

Implement the approved QPO transitions exactly: `attempt_started`, repeatable `qpo_paused`, `qpo_halted`, `operator_resume_authorized`, `qpo_bound`, `qpo_completed`, with strict prior stages and matching binding/receipt digests. Apply equally strict prior-state validation to evaluation events.

- [ ] **Step 4: Run the focused GREEN command**

Run: `npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/campaignProjection.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/eventStore.test.mjs`

Expected: PASS with rejected-event byte identity, exact duplicate idempotency, valid lifecycle, torn-tail repair, and complete-corruption failure covered.

- [ ] **Step 5: Commit**

```bash
git add skills/qa-plan-orchestrator/benchmarks/plan-quality/lib/campaign/journalRecord.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/lib/campaign/campaignProjection.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/lib/campaign/eventStore.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/campaignProjection.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/eventStore.test.mjs
git commit -m "fix(qpo): make campaign journal transitions durable"
```

### Task 2: Recover projection locks and attempt leases without ownership races

**Finding:** N2.

**Files:**
- Create: `skills/qa-plan-orchestrator/benchmarks/plan-quality/lib/campaign/ownerLock.mjs`
- Modify: `skills/qa-plan-orchestrator/benchmarks/plan-quality/lib/campaign/projectionLock.mjs`
- Modify: `skills/qa-plan-orchestrator/benchmarks/plan-quality/lib/campaign/lease.mjs`
- Create test: `skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/projectionLock.test.mjs`
- Modify test: `skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/lease.test.mjs`

**Interfaces:**

```js
createOwnerLock({ fs, path, now, hostname, pid, isLocalProcessAlive, staleAfterMs, token })
// -> { acquire(), release(ownerToken), inspect() }
createFilesystemProjectionLock(dependencies) // -> { withLock(operation) }
createLease(dependencies) // -> { acquire(identity), release(ownerToken) }
```

- [ ] **Step 1: Write RED owner recovery tests**

Cover: live local owner is never reclaimed by age; dead local owner is atomically renamed to `<path>.quarantine-<token>` before removal; foreign/unknown host fails closed; malformed local owner is reclaimed only after the lock path is stale; release with an old token cannot delete a successor's lock.

```js
await expect(lockWith({ owner: localDeadOwner }).acquire()).resolves.toMatchObject({ reclaimed: true })
await expect(lockWith({ owner: foreignOwner }).acquire()).rejects.toThrow('foreign owner requires operator recovery')
await staleOwner.release('old-token')
expect(await readOwner(lockPath)).toMatchObject({ token: 'successor-token' })
```

- [ ] **Step 2: Run the focused RED command**

Run: `npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/projectionLock.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/lease.test.mjs`

Expected: FAIL because projection locks have no owner record and leases unlink without token verification.

- [ ] **Step 3: Implement one injected owner-lock primitive and two thin adapters**

Owner records contain `{ schema_version: 1, token, pid, host, acquired_at }`. Local liveness is authoritative over elapsed time. Reclaim uses same-parent atomic rename to a token-qualified quarantine path; release rereads and verifies the token before removal. Keep retry policy in the projection adapter and terminal-attempt policy in the lease adapter.

- [ ] **Step 4: Run focused and writer-concurrency GREEN commands**

Run: `npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/projectionLock.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/lease.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/eventStore.test.mjs`

Expected: PASS; the existing two-writer event-store test remains green.

- [ ] **Step 5: Commit**

```bash
git add skills/qa-plan-orchestrator/benchmarks/plan-quality/lib/campaign/ownerLock.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/lib/campaign/projectionLock.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/lib/campaign/lease.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/projectionLock.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/lease.test.mjs
git commit -m "fix(qpo): recover campaign ownership safely"
```

### Task 3: Publish QPO bindings and dispose workspaces idempotently

**Finding:** C1 binding/disposal recovery.

**Files:**
- Create: `skills/qa-plan-orchestrator/benchmarks/plan-quality/lib/campaign/immutablePublication.mjs`
- Create: `skills/qa-plan-orchestrator/benchmarks/plan-quality/lib/campaign/productionQpoBinding.mjs`
- Modify: `skills/qa-plan-orchestrator/benchmarks/plan-quality/lib/campaign/qpoRunBinding.mjs`
- Modify: `skills/qa-plan-orchestrator/benchmarks/plan-quality/lib/campaign/workspace.mjs`
- Modify: `skills/qa-plan-orchestrator/benchmarks/plan-quality/lib/campaign/productionQpoRuntime.mjs`
- Create test: `skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/productionQpoBinding.test.mjs`
- Modify test: `skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/qpoRunBinding.test.mjs`
- Modify test: `skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/workspace.test.mjs`

**Interfaces:**

```js
createImmutablePublisher({ fs, hashBytes, canonicalJson, token })
// -> publish({ destination, receiptPath, expectedBytes, receipt })
createProductionQpoBinding(dependencies)
// -> { prepareBinding({ identity, qpo }), verifyBinding({ identity, bindingDigest }), disposeBoundWorkspace({ identity, bindingDigest }) }
```

- [ ] **Step 1: Write RED publication and crash-recovery tests**

Inject failures after destination rename, after receipt publication, after durable binding, and during workspace removal. Assert orphan adoption only when rederived bytes match; receipt-without-destination and any mismatch are permanent drift; no destination or receipt is overwritten; retry after `qpo_bound` verifies and disposes without rediscovery or QPO execution.

```js
await expect(binding.prepareBinding(input)).rejects.toThrow('injected after destination')
await expect(binding.prepareBinding(input)).resolves.toMatchObject({ reused: true, binding_digest: SHA })
await expect(binding.disposeBoundWorkspace({ identity, bindingDigest: SHA })).resolves.toMatchObject({ disposed: true })
expect(discoverTerminalRun).toHaveBeenCalledTimes(1)
```

- [ ] **Step 2: Run the focused RED command**

Run: `npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/productionQpoBinding.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/qpoRunBinding.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/workspace.test.mjs`

Expected: FAIL because production currently removes the workspace before binding documents are durable and all writes are one-shot `wx` operations.

- [ ] **Step 3: Implement create-or-verify publication and binding phases**

Publish child receipts, knowledge diff, discovery, issued receipt, and `qpo-binding.json` with same-directory synced temporary files and no-replace receipts. Keep discovery and pre-disposal sources durable until `verifyBinding` succeeds. Return the binding digest to the CLI; do not remove the workspace in `prepareBinding`. Treat an absent workspace as disposed only after current binding and archive receipt validation.

- [ ] **Step 4: Run the focused GREEN command**

Run: `npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/productionQpoBinding.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/qpoRunBinding.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/workspace.test.mjs`

Expected: PASS with partial failure, orphan adoption, reuse, bound-resume disposal, and absent-workspace validation covered.

- [ ] **Step 5: Commit**

```bash
git add skills/qa-plan-orchestrator/benchmarks/plan-quality/lib/campaign/immutablePublication.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/lib/campaign/productionQpoBinding.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/lib/campaign/qpoRunBinding.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/lib/campaign/workspace.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/lib/campaign/productionQpoRuntime.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/productionQpoBinding.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/qpoRunBinding.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/workspace.test.mjs
git commit -m "fix(qpo): recover durable QPO bindings"
```

### Task 4: Enforce approved inputs and attempt-local materialization

**Finding:** C2 input approval.

**Files:**
- Create: `skills/qa-plan-orchestrator/benchmarks/plan-quality/lib/campaign/approvedInputs.mjs`
- Create: `skills/qa-plan-orchestrator/benchmarks/plan-quality/lib/campaign/inputMaterialization.mjs`
- Modify: `skills/qa-plan-orchestrator/benchmarks/plan-quality/lib/campaign/inputLock.mjs`
- Modify: `skills/qa-plan-orchestrator/benchmarks/plan-quality/lib/campaign/productionRuntime.mjs`
- Modify: `skills/qa-plan-orchestrator/benchmarks/plan-quality/lib/campaign/productionQpoRuntime.mjs`
- Create test: `skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/inputMaterialization.test.mjs`
- Modify test: `skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/inputLock.test.mjs`

**Interfaces:**

```js
createApprovedInputReader({ fs, hashBytes, validateInputLock })
// -> readApprovedInputs({ lockPath, receiptPath, identity })
// -> deeply frozen { lockBytes, lockDigest, lock, lane, expectedArtifacts }
createInputMaterializer({ fs, publisher, hashBytes })
// -> materialize({ approvedInputs, identity, attemptRoot })
// -> { manifestPath, manifestDigest, approvedManifestDigest, receiptPath, receiptDigest, snapshotRoot }
```

- [ ] **Step 1: Write RED pre-side-effect and materialization tests**

Cover missing/forged receipt, changed lock, wrong case/lane, missing required coordinate, source drift before and during copy, destination rehash mismatch, deterministic manifest rewriting, receipt schema, and exact reuse. Assert both `run` and `resume` call neither workspace nor subprocess boundary after approval/materialization failure.

```js
await expect(runtime.runQpo({ identity })).rejects.toThrow('approved input receipt')
expect(createWorkspace).not.toHaveBeenCalled()
expect(execQpo).not.toHaveBeenCalled()
expect(materialized).toMatchObject({ approvedManifestDigest: SHA, manifestDigest: SHA, receiptDigest: SHA })
```

- [ ] **Step 2: Run the focused RED command**

Run: `npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/inputLock.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/inputMaterialization.test.mjs`

Expected: FAIL because production `run`/`resume` reads the lock directly and QPO receives external manifest paths.

- [ ] **Step 3: Implement approved byte snapshots and materialization receipts**

Read lock bytes once, validate receipt schema/issuer/campaign/path/status/no-replace/digest, run the existing input verifier over that parsed snapshot, and deep-freeze the result. Copy every referenced source through an attempt-local temporary, verify source and destination digests, deterministically rewrite only roots plus `approved_manifest_digest` and `materialization_receipt`, and publish the schema-1 `plan-quality-input-materializer` receipt through `immutablePublication.mjs`.

- [ ] **Step 4: Bind materialization into QPO provenance**

Update QPO command/task/run stamp expectations, binding sources, and exact reader inputs to carry both approved and derived manifest digests plus the materialization receipt digest. `prepare` validates an existing lock receipt before returning prepared.

- [ ] **Step 5: Run the focused GREEN command**

Run: `npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/inputLock.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/inputMaterialization.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/qpoInvocation.test.mjs`

Expected: PASS; invalid approval and drift fail before side effects, and provenance binds both manifests.

- [ ] **Step 6: Commit**

```bash
git add skills/qa-plan-orchestrator/benchmarks/plan-quality/lib/campaign/approvedInputs.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/lib/campaign/inputMaterialization.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/lib/campaign/inputLock.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/lib/campaign/productionRuntime.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/lib/campaign/productionQpoRuntime.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/inputLock.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/inputMaterialization.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/qpoInvocation.test.mjs
git commit -m "fix(qpo): materialize only approved campaign inputs"
```

### Task 5: Route production child relay and operator recovery through durable claims

**Findings:** N1 and C1 halted/authorized recovery.

**Files:**
- Create: `skills/qa-plan-orchestrator/benchmarks/plan-quality/lib/campaign/relayClaim.mjs`
- Create: `skills/qa-plan-orchestrator/benchmarks/plan-quality/lib/campaign/operatorDecision.mjs`
- Modify: `skills/qa-plan-orchestrator/benchmarks/plan-quality/lib/campaign/qpoInvocation.mjs`
- Modify: `skills/qa-plan-orchestrator/benchmarks/plan-quality/lib/campaign/productionQpoRuntime.mjs`
- Modify: `skills/qa-plan-orchestrator/benchmarks/plan-quality/lib/campaign/campaignCli.mjs`
- Modify test: `skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/qpoInvocation.test.mjs`
- Create test: `skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/relayClaim.test.mjs`
- Create test: `skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/campaignRecovery.test.mjs`

**Interfaces:**

```js
createRelayClaimStore({ fs, root, publisher, hashBytes, now })
// -> { claim(request), markDispatching(claimId, dispatchIdentity), complete(claimId, receipt), adjudicateFailure(claimId, receipt), inspect(claimId) }
createOperatorDecisionReader({ fs, hashBytes, validateOperatorDecisionReceipt })
// -> readResumeAuthorization({ identity, qpoRunId, haltedEventId, receiptPath })
createQpoInvocation({ runQpo, realpath, resolveManifest, readPendingManifestRegistry, relaySpawnManifest })
```

- [ ] **Step 1: Write RED production-manifest and relay-state tests**

Use production-shaped QPO stdout, manifest request, registry, and trace fixtures. Reject foreign, escaped, malformed, wrong-identity, unregistered, completed, duplicate-line, and cross-attempt manifests. Assert a pending same-attempt manifest creates a stable claim; `claimed` may re-emit; `dispatching` returns `DISPATCH_UNCERTAIN` and never spawns; a matching receipt is adopted; confirmed-not-dispatched adjudication marks failed and halts; an authorized retry increments the ordinal and claim ID.

- [ ] **Step 2: Write RED operator and CLI checkpoint tests**

Cover canonical receipt path, schema/issuer/status/identity/run/halted-event/artifact/operator/time/no-replace validation, artifact rehash on every retry, changed or missing artifact failure before QPO, repeatable `qpo_resume_authorized`, `qpo_bound` append before disposal, bound-state resume without QPO, and no `qpo_paused` after a durable bound event.

```js
expect(await resumeBoundAttempt()).toMatchObject({ status: 'QPO_COMPLETED' })
expect(runQpo).not.toHaveBeenCalled()
await expect(resumeHaltedWithChangedArtifact()).rejects.toThrow('operator decision artifact drift')
```

- [ ] **Step 3: Run the focused RED command**

Run: `npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/qpoInvocation.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/relayClaim.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/campaignRecovery.test.mjs`

Expected: FAIL because production parses stdout directly, no durable claim exists, and CLI has no bound/operator-authorized recovery path.

- [ ] **Step 4: Implement canonical production adapters and claim transitions**

Adapt real manifest request documents and pending registry/trace rows to `createQpoInvocation`. Canonicalize within the attempt QPO run directory before durable claim creation. Make `run-campaign.mjs` print only manifest paths returned from validated claimed state. Keep the parent dispatch side-effect boundary explicit as **child relay/dispatch**.

- [ ] **Step 5: Implement operator receipts and CLI sequencing**

Persist `operator_resume_authorized` only after current-byte receipt and decision-artifact validation. On QPO completion: prepare and verify binding, append `qpo_bound`, dispose, then append `qpo_completed`. On bound resume: verify binding, finish disposal, append completion without QPO or archive rebuild. On uncertain relay: remain blocked unless a valid matching completion receipt is adopted or a valid confirmed-not-dispatched adjudication produces `qpo_halted`.

- [ ] **Step 6: Run the focused GREEN command**

Run: `npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/qpoInvocation.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/relayClaim.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/campaignRecovery.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/campaignCli.test.mjs`

Expected: PASS with no duplicate child dispatch, exact halt authorization, bound recovery, and correct event order.

- [ ] **Step 7: Commit**

```bash
git add skills/qa-plan-orchestrator/benchmarks/plan-quality/lib/campaign/relayClaim.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/lib/campaign/operatorDecision.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/lib/campaign/qpoInvocation.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/lib/campaign/productionQpoRuntime.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/lib/campaign/campaignCli.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/qpoInvocation.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/relayClaim.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/campaignRecovery.test.mjs
git commit -m "fix(qpo): make production child relay recoverable"
```

### Task 6: Derive exact evidence from locked bytes and parsed scenarios

**Finding:** C3.

**Files:**
- Create: `skills/qa-plan-orchestrator/benchmarks/plan-quality/lib/campaign/exactScenarioEvidence.mjs`
- Modify: `skills/qa-plan-orchestrator/benchmarks/plan-quality/lib/campaign/exactAttemptReader.mjs`
- Modify: `skills/qa-plan-orchestrator/benchmarks/plan-quality/lib/campaign/exactChecks.mjs`
- Modify: `skills/qa-plan-orchestrator/benchmarks/plan-quality/test/fixtures/campaign/fixtureAdapters.mjs`
- Modify fixtures under: `skills/qa-plan-orchestrator/benchmarks/plan-quality/test/fixtures/campaign/captures/`
- Modify fixture: `skills/qa-plan-orchestrator/benchmarks/plan-quality/test/fixtures/campaign/evidence/generated-outline.md`
- Delete after references are removed: `skills/qa-plan-orchestrator/benchmarks/plan-quality/test/fixtures/campaign/evidence/exact.json`
- Create test: `skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/exactAttemptReader.test.mjs`
- Modify test: `skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/evaluation.test.mjs`

**Interfaces:**

```js
deriveExactScenarioEvidence({ identity, planCoordinate, planBytes, jiraCoordinate, jiraRows, githubCoordinate, githubLedger, goldenCoordinate, goldenRows, asOf })
// -> { answerRows, generatedRows, partition, searchCoverage }
readExactAttempt({ outputRoot, repoRoot, config, identity }) // shared fixture/production reader
issueExactAttempt({ outputRoot, repoRoot, config, identity, opened })
```

- [ ] **Step 1: Write RED cutoff, independent-search, and scenario-local tests**

Cover Jira reclassification against the existing cutoff implementation; reject missing creation date, unresolved issue type, nonterminal inventory, or disposition disagreement. Derive expected GitHub keys from recomputed cutoff-valid non-defect Jira rows and compare them with an independently read ledger.

Cover Unicode NFKC, lowercase, punctuation-to-space including hyphens, whitespace collapse, whole-token Golden matching, and scenario-block-only scope. Use existing QPO `extractExplicitJiraKeys` for defects. Headings, whole-plan prose, and generic `Product team`, `Design`, and `Test Environment` occurrences do not earn credit.

- [ ] **Step 2: Write RED coordinate and generated-row tests**

Assert deterministic first/all scenario coordinates, precise answer JSON coordinates, duplicate-title stability, generated IDs `generated:0001`, parsed priority, exact support refs sorted by kind/ID, and `unsupported: true` only with no support refs.

```js
expect(result.answerRows[0]).toMatchObject({ generated_coordinate: { line: 17, ordinal: 2 }, support_coordinates: [{ line: 17, ordinal: 2 }] })
expect(result.generatedRows).toContainEqual(expect.objectContaining({ id: 'generated:0003', kind: 'generated', status: 'missing', unsupported: true, judges: [] }))
```

- [ ] **Step 3: Run the focused RED command**

Run: `npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/exactAttemptReader.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/evaluation.test.mjs`

Expected: FAIL because current exact verdicts use authored/tautological evidence and whole-plan substring matching.

- [ ] **Step 4: Implement the pure derivation module and shared reader**

Read and hash bound sources once, revalidate approved/derived manifest/materialization coordinates, parse production-shaped Jira/GitHub catalogs and scenario plan bytes, derive answer and generated rows, and pass those rows through `createExactEvaluator`. Do not accept authored exact booleans.

- [ ] **Step 5: Refresh fixture acceptance inputs**

Make fixtures produce a lane cutoff, production-shaped Jira inventory, independent GitHub search ledger, and a scenario-bearing generated plan. Route fixture `exactEvaluate` through `issueExactAttempt`. Remove every acceptance reference to `evidence/exact.json`, then delete it.

- [ ] **Step 6: Run the focused GREEN command**

Run: `npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/exactAttemptReader.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/evaluation.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/campaignCli.test.mjs`

Expected: PASS; fixture and production paths share the trusted reader and emit exact scenario/answer coordinates plus generated support rows.

- [ ] **Step 7: Commit**

```bash
git add skills/qa-plan-orchestrator/benchmarks/plan-quality/lib/campaign/exactScenarioEvidence.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/lib/campaign/exactAttemptReader.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/lib/campaign/exactChecks.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/fixtures/campaign skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/exactAttemptReader.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/evaluation.test.mjs
git commit -m "fix(qpo): derive exact evidence from locked scenarios"
```

### Task 7: Validate immutable semantic byte snapshots at every consumer

**Finding:** N3.

**Files:**
- Create: `skills/qa-plan-orchestrator/benchmarks/plan-quality/lib/campaign/semanticArchiveReader.mjs`
- Modify: `skills/qa-plan-orchestrator/benchmarks/plan-quality/lib/campaign/semanticArchive.mjs`
- Modify: `skills/qa-plan-orchestrator/benchmarks/plan-quality/lib/campaign/semanticRuntime.mjs`
- Modify: `skills/qa-plan-orchestrator/benchmarks/plan-quality/lib/campaign/reconciliation.mjs`
- Modify: `skills/qa-plan-orchestrator/benchmarks/plan-quality/lib/campaign/reportRepository.mjs`
- Create test: `skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/semanticArchiveReader.test.mjs`
- Modify test: `skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/evaluation.test.mjs`

**Interfaces:**

```js
createSemanticArchiveReader({ fs, hashBytes, hashDirectorySnapshot })
// -> readSemanticArchive({ destination, receipt, identity, judge, run, expectedVerdictIds })
// -> deeply frozen { receipt, files: [{ relativePath, bytes, digest }], results, directoryDigest }
createReconciler({ readExactReceipt, readSemanticArchive })
```

- [ ] **Step 1: Write RED current-byte validation tests**

Issue a valid archive, then independently remove/add/modify a file, change a result digest, change identity/judge/run/role, escape containment, or change the file list between the two listings. Assert failure before semantic reuse, reconciliation, report discovery, and repetition. Assert returned snapshots are deeply frozen and consumers do not call `readFile` again for validated artifacts.

- [ ] **Step 2: Run the focused RED command**

Run: `npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/semanticArchiveReader.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/evaluation.test.mjs`

Expected: FAIL because consumers trust receipt JSON without rereading archive bytes.

- [ ] **Step 3: Implement the shared archive snapshot reader**

List destination files, read each once into a byte map, list again, and require identical sorted containment-safe paths. Recompute artifact and directory digests and validate identity, judge, run, role, source/destination digests, no-replace creation, and expected verdict IDs. Parse results only from captured bytes and deep-freeze the complete snapshot.

- [ ] **Step 4: Route every consumer through the snapshot**

Use the reader before existing semantic receipt reuse, when reconciliation obtains judge results, during issued-attempt discovery, and for repetition completeness. Pass parsed frozen results forward; never validate a path and reread it.

- [ ] **Step 5: Run the focused GREEN command**

Run: `npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/semanticArchiveReader.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/evaluation.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/campaignCli.test.mjs`

Expected: PASS; removed or modified archive bytes fail closed at all consumers.

- [ ] **Step 6: Commit**

```bash
git add skills/qa-plan-orchestrator/benchmarks/plan-quality/lib/campaign/semanticArchiveReader.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/lib/campaign/semanticArchive.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/lib/campaign/semanticRuntime.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/lib/campaign/reconciliation.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/lib/campaign/reportRepository.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/semanticArchiveReader.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/evaluation.test.mjs
git commit -m "fix(qpo): revalidate semantic archive snapshots"
```

### Task 8: Make reconciliation, scoring, and repetition eligibility exact

**Finding:** I3.

**Files:**
- Create: `skills/qa-plan-orchestrator/benchmarks/plan-quality/lib/campaign/attemptEligibility.mjs`
- Modify: `skills/qa-plan-orchestrator/benchmarks/plan-quality/lib/campaign/reconciliation.mjs`
- Modify: `skills/qa-plan-orchestrator/benchmarks/plan-quality/lib/campaign/reportRepository.mjs`
- Modify: `skills/qa-plan-orchestrator/benchmarks/plan-quality/lib/campaign/reportBuilder.mjs`
- Create test: `skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/reportRepository.test.mjs`
- Modify test: `skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/evaluation.test.mjs`

**Interfaces:**

```js
classifyAttempts(attempts) // -> attempts with score_eligible and canonical_status
eligibleRows(attempt, metric) // -> immutable filtered rows
repetitionStatus({ attempts, config, case_id })
buildCampaignReport({ attempts, scope, repetition })
```

- [ ] **Step 1: Write RED reconciliation and metric-denominator tests**

Assert generated rows reconcile exact-only to `covered_exact` or `missing`; malformed generated coordinates/support refs invalidate reconciliation. One covered eligible Golden row plus one `needs_human_review` row yields `golden_recall: 1.0`. Golden/defect recall includes only `covered_exact`, `covered_semantic`, and `missing`; exact/semantic credit excludes generated rows; unsupported rate uses generated rows only; disagreement uses Golden/defect human-review rows but not recall.

- [ ] **Step 2: Write RED attempt canonicalization and repetition tests**

Assert exact-invalid, reconciliation-invalid, or incomplete/current-byte-invalid semantic attempts are ineligible and contribute to no aggregate. For each case/lane/trial, choose the lowest numeric eligible attempt; later eligible attempts are `noncanonical_duplicate`. Repetition counts distinct required trial identities from canonical eligible attempts only. Delta is `null` without both lanes; contamination remains diagnostic across all exact-read attempts.

```js
expect(buildCampaignReport(input).metrics.golden_recall).toBe(1)
expect(classifyAttempts([invalidAttempt, eligibleAttempt2, eligibleAttempt3])).toMatchObject([
  { score_eligible: false },
  { score_eligible: true, canonical_status: 'canonical' },
  { score_eligible: true, canonical_status: 'noncanonical_duplicate' },
])
```

- [ ] **Step 3: Run the focused RED command**

Run: `npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/reportRepository.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/evaluation.test.mjs`

Expected: FAIL because current recall includes excluded rows, repetition accepts invalid reconciliation, and generated rows do not have exact-only eligibility.

- [ ] **Step 4: Implement one pure eligibility selector and reuse it**

Classify score eligibility from exact validity, reconciliation validity, and complete validated semantic snapshots. Canonicalize by numeric attempt within case/lane/trial. Make repository verification, repetition, JSON report, and Markdown report consume the same classification and metric-specific row filters.

- [ ] **Step 5: Run the focused GREEN command**

Run: `npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/reportRepository.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/evaluation.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/campaignCli.test.mjs`

Expected: PASS with correct recall `1.0`, nonzero generated unsupported denominator, canonical attempt selection, and valid-only repetition.

- [ ] **Step 6: Commit**

```bash
git add skills/qa-plan-orchestrator/benchmarks/plan-quality/lib/campaign/attemptEligibility.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/lib/campaign/reconciliation.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/lib/campaign/reportRepository.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/lib/campaign/reportBuilder.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/reportRepository.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/evaluation.test.mjs
git commit -m "fix(qpo): score only canonical eligible attempts"
```

### Task 9: Prove the six-command fixture flow, production no-live boundary, and hard-kill recovery gates

**Findings:** Cross-cutting acceptance for C1-C3, I3, N1-N3.

**Files:**
- Modify: `skills/qa-plan-orchestrator/benchmarks/plan-quality/run-campaign.mjs`
- Modify: `skills/qa-plan-orchestrator/benchmarks/plan-quality/lib/campaign/campaignCli.mjs`
- Modify: `skills/qa-plan-orchestrator/benchmarks/plan-quality/test/fixtures/campaign/fixtureAdapters.mjs`
- Modify: `skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/campaignCli.test.mjs`
- Create test: `skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/campaignFlow.test.mjs`
- Create test: `skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/campaignProductionSafety.test.mjs`
- Modify: `skills/qa-plan-orchestrator/benchmarks/plan-quality/README.md`
- Modify: `skills/qa-plan-orchestrator/SKILL.md`
- Modify: `skills/qa-plan-orchestrator/docs/BENCHMARKS.md`
- Modify test: `lib/tests/qaSkillDocumentationBenchmark.test.mjs`

**Interfaces:**

```js
createCampaignCli(...) // all six commands retain existing CLI shape
createProductionRuntime({ ..., boundaries }) // production runtime with explicit injectable live boundaries
```

- [ ] **Step 1: Write the RED same-process and executable fixture flow**

Use one temporary output root and the same attempt identity for:

```bash
npm run eval:plan-quality -- prepare --campaign golden-backtest-v1
npm run eval:plan-quality -- verify --campaign golden-backtest-v1 --inputs-only
npm run eval:plan-quality -- run --campaign golden-backtest-v1 --case BCVE-6124 --lane cutoff_clean --trial 1 --attempt 1
npm run eval:plan-quality -- resume --campaign golden-backtest-v1 --case BCVE-6124 --lane cutoff_clean --trial 1 --attempt 1
npm run eval:plan-quality -- evaluate --campaign golden-backtest-v1 --case BCVE-6124 --lane cutoff_clean --trial 1 --attempt 1
npm run eval:plan-quality -- report --campaign golden-backtest-v1
```

Assert `INPUTS_VALID`, paused relay state after `run`, completion after `resume`, exact-before-semantic event order, `REPORT_READY`, valid materialization and binding receipts, generated rows, and no access to `evidence/exact.json`.

- [ ] **Step 2: Write production no-live and controlled hard-kill tests**

Instantiate production orchestration against controlled local approved inputs, with independently throwing Jira, GitHub, Confluence, Figma, research, QPO, and semantic live-boundary probes. The gate passes only when none is called and the intended durable capture/relay/pause result is observed. Use spawned controlled processes and SIGKILL/restart coverage after `attempt_started`, after `qpo_resume_authorized` and persisted workspace state, and after durable `qpo_bound` before/while disposal. Restart must reuse the same identity, never reread live inputs, and never rerun QPO after binding.

- [ ] **Step 3: Run the focused RED command**

Run: `npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/campaignFlow.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/campaignProductionSafety.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/campaignCli.test.mjs lib/tests/qaSkillDocumentationBenchmark.test.mjs`

Expected: FAIL until all six commands use the remediated shared boundaries and documentation names the recovery contract.

- [ ] **Step 4: Finish CLI wiring and operator documentation**

Keep `run-campaign.mjs` a dumb printer of validated durable relay paths. Document `qpo_bound`, operator decision receipts, `DISPATCH_UNCERTAIN`, owner recovery, attempt-local inputs, exact-before-semantic order, canonical eligible attempts, invalid/unscored states, and the precise six-command recovery flow. Keep campaign-specific details in the benchmark README and generic orchestration references in `SKILL.md`/`BENCHMARKS.md`.

- [ ] **Step 5: Run focused and complete campaign GREEN commands**

Run: `npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test lib/tests/qaSkillDocumentationBenchmark.test.mjs`

Expected: PASS; the test count is greater than the 89-test baseline and all seven findings have direct regression coverage.

- [ ] **Step 6: Commit**

```bash
git add skills/qa-plan-orchestrator/benchmarks/plan-quality/run-campaign.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/lib/campaign/campaignCli.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/fixtures/campaign skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign skills/qa-plan-orchestrator/benchmarks/plan-quality/README.md skills/qa-plan-orchestrator/SKILL.md skills/qa-plan-orchestrator/docs/BENCHMARKS.md lib/tests/qaSkillDocumentationBenchmark.test.mjs
git commit -m "test(qpo): prove recoverable frozen campaign flow"
```

## Verification

### Automated checks (blocking)

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Campaign unit/integration suite | `npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test` | Exit 0; more than 89 tests; direct C1-C3/I3/N1-N3 regression tests pass |
| A2 | CLI input approval matrix | `PLAN_QUALITY_FIXTURES_DIR=skills/qa-plan-orchestrator/benchmarks/plan-quality/test/fixtures/campaign npm run eval:plan-quality -- verify --campaign golden-backtest-v1 --inputs-only` | Exit 0 and stdout contains `INPUTS_VALID` |
| A3 | No run-all default | `npm run eval:plan-quality -- run --campaign golden-backtest-v1` | Exit 1 and stderr names required `--case`, `--lane`, `--trial`, and `--attempt` |
| A4 | Documentation contract | `npx vitest run lib/tests/qaSkillDocumentationBenchmark.test.mjs` | Exit 0 |
| A5 | Repository gate | `npm test` | Exit 0 with 0 test failures |
| A6 | Diff hygiene | `git diff --check` | Exit 0 |
| A7 | Same-attempt six-command fixture flow | `npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/campaignFlow.test.mjs` | Exit 0; flow reaches `REPORT_READY` through the shared exact reader |
| A8 | Production-boundary no-live and hard-kill recovery gate | `npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/campaignProductionSafety.test.mjs` | Exit 0; controlled local approved inputs exercise production orchestration; throwing Jira, GitHub, Confluence, Figma, research, QPO, and semantic boundaries are never called; intended durable pause/relay behavior is observed; SIGKILL/restart cases after `attempt_started`, `qpo_resume_authorized`, and `qpo_bound` recover idempotently without live retrieval or rerunning bound QPO. |

### Eyeball checks (human, evidence pre-captured)

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Fixture campaign report | Open the fixture `reports/preliminary.md` produced by A7 | Exact and semantic evidence are separate; invalid/disagreement rows are prominent; generated unsupported rows and canonical attempt status are visible; every result links to an artifact | `output/plan-quality/golden-backtest-v1-fixture/reports/preliminary.md` |
| E2 | Operator recovery documentation | Open `skills/qa-plan-orchestrator/benchmarks/plan-quality/README.md` | The six commands, `qpo_bound`, operator authorization, `DISPATCH_UNCERTAIN`, lock/lease recovery, attempt-local materialization, and invalid/unscored eligibility are internally consistent and executable | `docs/superpowers/plans/evidence/qpo-stage3-remediation/operator-readme.txt` |

### Coverage map

| Milestone claim | Proven by |
|---|---|
| Rejected events never poison campaign state and lifecycle recovery is same-attempt | A1, A7 |
| Locks, leases, bindings, disposal, and operator recovery are crash-safe | A1, A7, E2 |
| Production run/resume use approved attempt-local inputs and validated durable child relay, with no live boundary access or unsafe hard-kill recovery | A1, A8, E2 |
| Fixture and production exact evaluation share one trusted scenario-local reader | A1, A7, E1 |
| Semantic archive changes invalidate reuse, reconciliation, reporting, and repetition | A1, A7 |
| Metrics and repetition use only canonical eligible attempts and correct row classes | A1, A7, E1 |
| All six commands and operator recovery are documented without live retrieval | A2, A3, A4, A7, A8, E2 |

## Self-review

- Spec coverage: C1 is covered by Tasks 1, 3, and 5; C2 by Tasks 4 and 5; C3 by Task 6; I3 by Task 8; N1 by Task 5; N2 by Task 2; N3 by Task 7. Task 9 proves the cross-cutting acceptance flow.
- Placeholder scan: no `TBD`, deferred implementation, unnamed error handling, or unspecified test step remains.
- Type consistency: `identity` retains `{ campaign, case_id, lane, trial, attempt }`; every durable binding/materialization/relay/operator/semantic interface carries that exact identity and digest coordinates.
- Task dependency order: journal -> ownership -> immutable binding -> approved inputs -> relay/recovery -> exact -> semantic -> eligibility -> acceptance.
- Plan conflict scan: the approved remediation design governs over the original Stage 3 plan for `qpo_bound`, record framing, dead-owner recovery, run/resume approval, and removal of fixture `evidence/exact.json`; no task contradicts the Global Constraints.

## Execution handoff

After human approval of the `Decisions likely to change` table, execute Tasks 1-9 continuously with `superpowers:subagent-driven-development`. Dispatch every implementer and task reviewer explicitly on `gpt-5.6-terra`; use a fresh implementer per task, per-task spec/quality review, the five-round fix breaker, and the plan-owned SDD ledger. Dispatch the final whole-branch reviewer on `gpt-5.6-sol` with high reasoning. Do not close Stage 3 unless that review is clean.
