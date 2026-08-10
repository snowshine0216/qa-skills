# Stage 3 Task 3 report — preparation, locks, receipts, and QPO binding

## Scope

Implemented the Task 3 plan-quality campaign boundaries only: deterministic
preparation sequencing, frozen-input lock validation, parent/child receipt
validation, credential-scrubbed QPO invocation, and terminal QPO-run binding.
No live retrieval, measured QPO trial, sibling-plan path, Stage 4 work, or PR
work was performed.

## RED evidence

Before production modules existed, ran:

```text
npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/{prepareFlow,inputLock,orchestratorReceipt,qpoInvocation,qpoRunBinding}.test.mjs --maxWorkers=1
```

Result: five suites failed with the expected `Cannot find module` errors for
the five Task 3 modules. A second behavioral RED run showed that the initial
implementation incorrectly accepted an unknown input family and an additional
noncanonical terminal run. A final RED showed a successful binding could be
attested without receipt/diff archive boundaries.

## GREEN / refactor evidence

```text
npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign --maxWorkers=1
```

Result: 13 test files passed, 36 tests passed.

```text
git diff --check
```

Result: exit 0.

## Delivered

- `prepareFlow.mjs` enforces the canonical, resumable capture prefix and makes
  fixture mode select only the injected fixture boundary.
- `inputLock.mjs` fail-closes on unknown/missing/non-frozen families, missing
  digests, incomplete GitHub search/inclusion/exclusion ledgers, missing shadow
  label/Figma digest, and answer-set presence.
- `orchestratorReceipt.mjs` checks exact attempt coordinates, Codex
  Sol/high/parent-attested receipt policy, immutable commit, and ISO timestamp;
  child validation delegates to `lib/run-trace/agentRegistry.mjs`.
- `qpoInvocation.mjs` creates an allowlisted environment, sets all three
  attempt paths, rejects cross-attempt resume, and relays every
  `SPAWN_MANIFEST` line.
- `qpoRunBinding.mjs` requires exactly one terminal canonical run, the literal
  fourteen ordered QPO rows, terminal Phase 7 knowledge hook, and both archive
  boundaries before returning a receipt.

## Concerns

These modules deliberately expose injected capture, archive, QPO-process, and
clock-adjacent I/O boundaries. The Task 5 campaign integration must supply
non-overwriting archive adapters and persisted prepare/QPO records; this Task
does not start a live or measured run.

## Fix round 1/5 — trust-boundary corrections

### Adversarial RED evidence

```text
npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/{prepareFlow,inputLock,orchestratorReceipt,qpoInvocation,qpoRunBinding}.test.mjs --maxWorkers=1
```

Result: five suites ran with nine intended failures. The failures proved that
caller-provided completion could bypass persisted capture verification,
SHA-shaped claimed digests and scanner booleans could lock inputs, foreign and
duplicate spawn manifests could relay, archive-free caller-authored QPO state
could bind, child-registry injection could forge a receipt, and nested result
members were mutable.

### GREEN evidence

```text
npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign --maxWorkers=1
```

Result: 13 test files passed, 36 tests passed.

```text
git diff --check
```

Result: exit 0.

### Corrections

- Preparation ignores no caller completion state: it reads QPO-owned records,
  validates a complete identity, step, file digests, and capture digest, then
  calls a trusted verifier before any resume capture or input lock.
- Input locking now needs root-bound file/hash receipts, a root-bound answer
  scanner receipt, and a trusted GitHub partition verifier. The in-memory
  partition independently requires one complete included/excluded disposition
  for each searched key and rejects fetch failures and unknown families.
- Invocation identity now includes campaign. Every emitted manifest is resolved
  and verified as the exact pending manifest for the active QPO directory; a
  per-service relay set blocks replay.
- Binding no longer accepts caller runs. A constructed service reads trusted
  task/run/trace/hook records, applies the campaign's literal fourteen-phase
  contract plus a separate equality check against production order, derives
  attempt-qualified archive destinations, and accepts only matching
  digest/created/no-replace archive receipts.
- Child validation always calls the run-trace registry; the public validator no
  longer accepts a resolver override. All Task 3 externally returned values are
  recursively cloned and frozen.

### Deferred

The review's P2 full-UTC ISO timestamp hardening is intentionally deferred by
the round instruction and was not changed.

## Fix round 2/5 — canonical containment and discovery

### Adversarial RED evidence

```text
npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/{prepareFlow,inputLock,qpoInvocation,qpoRunBinding}.test.mjs --maxWorkers=1
```

Result: four suites ran with five intended failures: an absent identity reached
the record reader; empty/unbound Figma digests locked; a physical foreign
manifest self-labeling as local relayed; and the old binding API could not
validate a discovery receipt, canonical sources, or source/destination digest
equality.

### GREEN evidence

```text
npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign --maxWorkers=1
```

Result: 13 test files passed, 38 tests passed.

```text
git diff --check
```

Result: exit 0.

### Corrections

- Preparation rejects missing or unsafe campaign/case/lane/trial/attempt
  coordinates before record reads or capture selection.
- Figma now requires a non-empty digest list whose every digest matches a
  root-bound verified Figma frozen-file receipt.
- Invocation canonicalizes the QPO run directory and each emitted manifest,
  verifies physical containment, and requires exact membership in the trusted
  pending-manifest registry before a single relay.
- Binding consumes a complete trusted discovery receipt, requires exactly one
  canonical terminal candidate, canonicalizes and contains both source
  artifacts beneath its run, and accepts archive results only when source and
  destination digests equal the trusted source digest and created/no-replace
  proof matches the derived attempt destination.

The UTC ISO P2 item remains intentionally deferred. No live or measured run
was started.
