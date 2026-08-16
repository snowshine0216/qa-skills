# Task 3 — frozen QPO providers and gap gate

## Scope

Implemented only the Stage 2 frozen-provider seams, frozen supplemental-research gap gate, and their directly mirrored focused tests. No Stage 3 campaign, live evidence collection, measured trial, sibling adapter, or generated plan was touched.

## RED evidence

Before production edits, ran:

```text
npx vitest run skills/qa-plan-orchestrator/scripts/test/frozenEvidence/frozenGapGate.test.mjs skills/qa-plan-orchestrator/scripts/test/frozenEvidence/providerInventory.test.mjs
```

It failed as expected: `frozenGapGate.mjs` did not exist, and `resolveFrozenProviderInventory` / `requireFrozenFamily` were not exported functions. This captured the initial RED boundary for materialized provider inventory and a post-validation fail-closed gate.

## GREEN evidence

After the minimal provider and gate implementation plus focused integration seams, ran:

```text
npx vitest run skills/qa-plan-orchestrator/scripts/test/frozenEvidence skills/qa-plan-orchestrator/scripts/test/phase0/wikiKnowledgeRetrieval.test.mjs skills/qa-plan-orchestrator/scripts/test/capability/prepareCapabilityEvidence.test.mjs skills/qa-plan-orchestrator/scripts/test/xfAudit/resolveXfReservoir.test.mjs skills/qa-plan-orchestrator/scripts/test/postValidate/runPostValidation.test.mjs skills/qa-plan-orchestrator/scripts/test/promptDrafting/phaseTaskPrompt.test.mjs skills/qa-plan-orchestrator/scripts/test/promptDrafting/phaseAgentBuilders.test.mjs skills/qa-plan-orchestrator/scripts/test/spawn/spawnPhase1.test.mjs skills/qa-plan-orchestrator/scripts/test/spawn/runSpawnPhase.test.mjs
git diff --check
```

Result: 13 test files, 80 tests passed; `git diff --check` passed.

## Changed files

- Frozen provider inventory and fail-closed gap gate: `phaseAdapters.mjs`, new `frozenGapGate.mjs`.
- Frozen Phase 0 replay/runtime projection, Phase 1 materialized finalization, capability and XF injected provider paths.
- Frozen supplemental prompt instructions and post-validation guard.
- Mirrored focused tests for provider inventory/gate, Phase 0 replay, Phase 1 no-dispatch finalization, capability/XF live sentinels, frozen prompt construction, and post-validation blocking.

## Self-review

- Frozen mode is detected only through `readFrozenRuntime({ runDir })`; downstream code projects `runtime.families` and materialized target paths without reopening the manifest.
- Normal mode still takes the existing retrieval/dispatch paths. The frozen tests pass throwing live-retrieval sentinels or assert source-agent dispatch remains untouched.
- Frozen Phase 1 uses the existing finalization/completeness path and skips sibling retrieval.
- Supplemental gap records halt at the post-validation boundary before the phase validator is invoked.

## Concerns

- The default XF replay expects a materialized JSON selection record containing `articles`; capture/materialization must provide that ordinary-shaped selection artifact.
- Phase 0 frozen replay relies on the upstream materializer’s already-verified `wiki_knowledge_<KEY>.md` target; it does not parse or regenerate that artifact.

## Commit

Initial provider seam: `55183e4a60169d81c633ebf8a1d534a83244d7af`.

## Fix round 1/5

### RED evidence

Added malformed truthy provider tests, then ran:

```text
npx vitest run skills/qa-plan-orchestrator/scripts/test/capability/prepareCapabilityEvidence.test.mjs skills/qa-plan-orchestrator/scripts/test/xfAudit/resolveXfReservoir.test.mjs
```

Result: both new tests failed as expected. A capability provider result of `{}` resolved with an empty matrix-path list; an XF provider result of `{}` was treated as an empty successful reservoir.

Added public Phase 0 frozen-runtime coverage before injection wiring. It failed as expected because the supplied refresh sentinel was never called: the public boundary had no injectable provider seam for the catalog/live sentinels.

### GREEN evidence

Added validation that capability replay requires a non-empty string-path array and XF replay requires a non-array selection object with an `articles` array. Added public Phase 0 coverage for refresh plus Jira/Confluence/wiki/runtime-probe sentinels, and public `runSpawnPhase` Phase 1 frozen finalization coverage with a throwing source-dispatch sentinel.

```text
npx vitest run skills/qa-plan-orchestrator/scripts/test/frozenEvidence skills/qa-plan-orchestrator/scripts/test/phase0/runPhase0.test.mjs skills/qa-plan-orchestrator/scripts/test/phase0/wikiKnowledgeRetrieval.test.mjs skills/qa-plan-orchestrator/scripts/test/capability/prepareCapabilityEvidence.test.mjs skills/qa-plan-orchestrator/scripts/test/xfAudit/resolveXfReservoir.test.mjs skills/qa-plan-orchestrator/scripts/test/postValidate/runPostValidation.test.mjs skills/qa-plan-orchestrator/scripts/test/promptDrafting/phaseTaskPrompt.test.mjs skills/qa-plan-orchestrator/scripts/test/promptDrafting/phaseAgentBuilders.test.mjs skills/qa-plan-orchestrator/scripts/test/spawn/spawnPhase1.test.mjs skills/qa-plan-orchestrator/scripts/test/spawn/runSpawnPhase.test.mjs
git diff --check
```

Result: 14 test files, 88 tests passed; diff check passed.

### Fix commit

`54389518712a30a70feb89945b793451b6528178` — `fix(qpo): fail closed on malformed frozen providers`.
