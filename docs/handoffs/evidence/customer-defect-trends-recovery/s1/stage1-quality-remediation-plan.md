# Plan: Stage 1 candidate quality and binding remediation

## Context

Stage 1 product behavior and the S1.G1 gate-format extension are implemented. HEAD remains `66c04fb676abe68b83ad795639195b7bdf4b2ece` on `codex/cdt-recovery-s1`; no Stage 1 commit, PR, or merge exists. Authority is the request to finish this remediation packet so a cold implementer can execute without inventing measurement, split, cleanup, helper, or A1.1-discovery rules. This amendment changes no release population, bundle, API, UI, evidence acceptance, or Stage 2 behavior.

Measured on current worktree bytes with `test-support/functional-size-gate.mjs` / `test-support/qpo-ratchet/measure.mjs` and a Vitest `it`/`test` span walk:

| Owner | Span | Observation |
|---|---|---|
| `skills/customer-defect-trends/scripts/cli.mjs` `parseArgs` | 47–100, 54 lines | Only oversized named production function in CLI |
| `tools/cdt-recovery/scripts/lib/evidence/evidenceLineage.mjs` `validateEvidenceLineage` | 131–200, 70 lines | Module is exactly 200 lines |
| `tools/cdt-recovery/scripts/lib/evidence/gateClosure.mjs` `evaluateClosure` | 125–193, 69 lines | Module is exactly 200 lines |
| Nine test modules | 221–525 lines | `analytics/releaseBundle.test.mjs` 337, `classification/decisionContext.test.mjs` 232, `classification/readerState.test.mjs` 311, `http/releaseSelectionContract.test.mjs` 267, `refresh/assessment.test.mjs` 525, `refresh/releaseBundle.test.mjs` 225, `tools/.../schema.test.mjs` 221, `evidenceLineage.test.mjs` 237, `evidenceReuseGate.test.mjs` 274 |
| `migration/legacyRelease.test.mjs` | 199 lines | Under the module cap; all eight titles are runtime orchestration |
| `it`/`test` callbacks over 50 | three titles | `REF-01` 219–278 (60), `REF-10` 308–364 (57), `closure gate accepts explicitly declared metadata-only delta through a lineage inventory registry` 145–228 (84) |
| Accumulators | `assess.mjs` 46–58, 83–111 | `defaultAssessRecords`/`promoteAssessments` push; `resolveDecisions` assigns `decisions[key]` |
| Duplicate unavailable DTOs | `releaseReadiness.mjs` 14–32; `publishedReaders.mjs` 46–58 | Five literal builders for the same inventory/metrics shape |
| Module-level cleanup arrays | listed below | `afterEach` splices shared arrays |

Canonical `implementation-plan.json` `stageBinding.requirements` is `R01/R05/R06/R09/R15` and omits contract-mapped R12. Focused `stage1-plan.md` lines 7 and 93 still say S1.1–S1.5. S1.5 provenance omits `tools/cdt-recovery/scripts/capture.mjs` and `tools/cdt-recovery/test/cli/capture.test.mjs`. Contract revision 8 `stages.1.automated` A1.1 argv still lists only the pre-split files, so moving titles would fail A1.1 discovery.

## Decisions likely to change

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| Work-item identity | Add S1.Q1 and S1.Q2 as explicit Stage 1 remediation items | Hide the work under S1.G1 or S1.5 | Low; explicit IDs keep review and rollback separate |
| Size measurement | Production named functions and `it`/`test` callbacks ≤50 physical lines; touched modules ≤200; `describe` wrappers are not the 50-line gate | Treat `describe` as a 50-line function | High; would force one-or-two tests per file |
| Test sizing | Split only the nine oversized modules plus the runtime mirror; share fixture builders | Exempt tests from the 200-line rule | Low; titles and assertions remain unchanged |
| Runtime test layout | Move all eight current `legacyRelease.test.mjs` titles to `test/runtime/migrateRelease.test.mjs`; leave new pure builder titles in `test/migration/legacyRelease.test.mjs` | Keep a cross-domain test file | Low; imports and A1.1 argv change only |
| Cleanup ownership | Convert the five listed module-level arrays to per-call `try/finally` wrappers | Leave pre-existing `dirs` arrays in files under 200 lines | Low; listed files already change |
| Readiness construction | Export one pure `unavailableReleaseReadiness` from `releaseReadiness.mjs` and reuse it | Retain parallel literal object builders | Low; DTO bytes remain identical |
| Helper splits | `parseArgumentToken`+`applyArgument` stay in `cli.mjs`. `lineageShapeIssues`+`validateDeltaChain` plus the locals they close over move to proposed `tools/cdt-recovery/scripts/lib/evidence/lineageChain.mjs`. `collectClosureContext`+`closureValidationOutcomes` plus the locals they need move to proposed `tools/cdt-recovery/scripts/lib/evidence/closureOutcomes.mjs`. Public `validateEvidenceLineage` and `evaluateClosure` remain the exports of the current files. | Keep helpers in the already-200-line modules | High; those two files cannot absorb new signatures |
| R12 traceability | Bind the Stage 1 R12 slice to S1.3 readiness/withholding | Remove Stage 1 from R12 | Medium; contract already assigns R12 to Stages 1, 5, and 7 |
| A1.1 discovery | Revision 9 inserts the three sibling files immediately after their parents; expectedTests stay | Keep revision-8 argv and duplicate titles in old files | High; split would fail A1.1 |
| Canonical runners | S1.Q2 retargets S1.2/S1.3/S1.4/S1.5/S1.G1 `redTest.path`, `runnerCommand`, and `verification.commands` to census destinations | Freeze those runners as historical and rely only on A1.1 | High; revision-9 packet copies those work items |
| Stage 1 ownedChanges | Revision 9 appends the exact new `tools/cdt-recovery` files listed below | Claim `tools/cdt-recovery/` already covers them | High; Stage 1 has no directory root and dispatch would fail OWNED_PATH_OUTSIDE_STAGE |
| PR ownership | Rebuild from `stage1-pr-candidate-policy.json` ordered union, current-diff filter, exclusion-wins | Reuse the stale 48-file preview | Low; fresh packet/inventory is mandatory anyway |

### Exact test split and fixture map

`stage1-quality-test-title-census.json` binds all 133 currently discovered titles and their exact destinations. Preserve each original title exactly once. New remediation-only quality/binding or pure-migration titles are allowed only when enumerated in the remediation receipt. Split ownership:

| Current test | Destination groups | Shared fixture/helper destination |
|---|---|---|
| `test/analytics/releaseBundle.test.mjs` | Existing v1/v2/path/availability titles remain; eight v3/readiness titles move to `test/analytics/releaseReadiness.test.mjs` | `test/analytics/fixtures/releaseBundle.mjs` exports `releaseBundleFixture` |
| `test/classification/decisionContext.test.mjs` | Four persistence titles remain; two compatibility titles move to `test/classification/decisionContextCompatibility.test.mjs` | `test/classification/fixtures/decisionContext.mjs` exports `decisionContextFixture` |
| `test/classification/readerState.test.mjs` | Decorate/verified titles remain; projection/public-summary titles move to `test/classification/readerStateProjection.test.mjs` | Existing classification fixtures plus named local assertion helpers |
| `test/http/releaseSelectionContract.test.mjs` | Default/pin/legacy-409 titles remain; six inventory failure/descriptor titles move to `test/http/releaseSelectionFailures.test.mjs` | `test/http/fixtures/releaseSelection.mjs` exports `withReleaseSelectionHarness` |
| `test/migration/legacyRelease.test.mjs` | All eight current mixed runtime titles move to `test/runtime/migrateRelease.test.mjs`; `legacyRelease.test.mjs` receives new focused pure builder/validator titles recorded by the remediation receipt | `test/migration/fixtures/legacyRelease.mjs` exports `legacyReleaseFixture`; `test/runtime/fixtures/migrateRelease.mjs` exports `withMigrateReleaseHarness` |
| `test/refresh/assessment.test.mjs` | Three base integration titles remain; REF-01/07/10 move to `assessmentConflict.test.mjs`; changed/re-entry titles move to `assessmentPersistence.test.mjs`; finalization/no-auto-accept/halt/spawn titles move to `assessmentFinalization.test.mjs` | `test/refresh/fixtures/assessment.mjs` exports `withAssessmentHarness` and pure assertion helpers that shrink REF-01 and REF-10 to ≤50 lines |
| `test/refresh/releaseBundle.test.mjs` | Seven core publication/read titles remain; five race/failure/not-collected titles move to `releaseBundleFailures.test.mjs` | `test/refresh/fixtures/releaseBundle.mjs` exports `withReleaseBundlePublication` |
| `tools/.../contract/schema.test.mjs` | Core schema/topology titles remain; eight amendment/requirement/gate titles move to `schemaAmendments.test.mjs` | `test/contract/fixtures/contract.mjs` exports `makeRecoveryContract` and `expectContractIssue` |
| `tools/.../evidence/evidenceLineage.test.mjs` | Core manifest/reuse titles remain; four metadata-only/multi-delta titles move to `evidenceLineageDelta.test.mjs` | `test/evidence/fixtures/lineage.mjs` exports `evidenceLineageFixture` and review helpers |
| `tools/.../evidence/evidenceReuseGate.test.mjs` | Four general v2 closure titles remain; three registry/compatibility titles move to `inventoryRegistryGate.test.mjs` | `test/evidence/fixtures/evidenceReuseGate.mjs` exports `registryEvaluation`; `temporaryRepository.mjs` exports `withTemporaryRepository`; the 84-line registry test becomes a wrapper around `registryEvaluation` |

Do not split `classification/loadSidecars.test.mjs`, `classification/schema.test.mjs`, `projection/releaseBundle.test.mjs`, `tools/.../dispatch.test.mjs`, `packet.test.mjs`, or `runtime.test.mjs`: each module is ≤200 lines and has no `it`/`test` callback over 50 lines.

### Exact immutable, cleanup, and readiness rewrites

- `defaultAssessRecords` returns `Promise.all(records.map(async (record) => assessRecord({ key: record.key, snapshotId, lookup: lookups[record.key], proposal: {}, versions, previousAssessment: await loadPreviousAssessment(previousRoot, record.key) })))`.
- `resolveDecisions` returns `Object.fromEntries((records ?? []).map((record) => [record.key, resolveRecordDecision({ assessment: publicAssessment(byKey[record.key]), humanOverlay: humanOverlayFromRecord(record), authorization: null, now, evidenceChangedFields: evidenceChangedFields({ assessment: byKey[record.key], record }) })]))`. Keep the `async` export. Build `byKey` with `Object.fromEntries` as today.
- `promoteAssessments` returns `Promise.all(records.map(async (record) => createPersistedAssessment({ assessment: byKey[record.key], previousAssessment: await loadPreviousAssessment(previousRoot, record.key), record, at })))`.
- `writeAssessments` remains sequential I/O at the process boundary.
- Convert these module-level arrays to one root/server set per call, cleaned in `finally`: `releaseSelectionContract.test.mjs` `opened`/`dirs`; `legacyRelease.test.mjs` `roots`/`servers`; `evidenceReuseGate.test.mjs` `temporaryRoots`; `assessment.test.mjs` `dirs`; `refresh/releaseBundle.test.mjs` `dirs`. Do not require the same rewrite in files outside this list.
- `unavailableReleaseReadiness({ inventoryReason, metricsReason = 'inventory-or-analytics-certification-incomplete', certified = false })` returns `{inventory:{readable:false,certified,reason:inventoryReason},metrics:{readable:false,reason:metricsReason}}`. Invalid/failed callers pass `invalid-release-bundle` for both reasons; captured legacy passes `legacy-query-receipt-missing` plus the default metrics reason; absent legacy passes `inventory-not-collected` plus the default; other unavailable manifest states pass the state plus the default. `fullReadiness` and `v3CapturedReadiness` stay local. Stage 5 acquisition readiness remains a separate DTO.

### Exact production helper splits

Keep each public export name and argument list. `parseArgs` helpers stay in `cli.mjs` (139 lines). Lineage and closure helpers cannot stay in the two 200-line modules.

`parseArgs` token table, consumed in order:

| Token | Kind | Assignment |
|---|---|---|
| `--help`, `-h` | flag | `help=true` |
| `--resume` | flag | `resume=true` |
| `--dry-run` | flag | `publish=false` |
| `--publish` | flag | `publish=true` |
| `--regression-only` | flag | `regressionOnly=true` |
| `--output-dir` | value | `outputDir` |
| `--jira-fixture` | value | `jiraFixture` |
| `--analytics-input` | value | `analyticsInput` |
| `--delivery-index-dir` | value | `deliveryIndexDir` |
| `--host` | value | `host` |
| `--port` | value | `port` |
| `--key` | value | `key` |
| `--overlay` | value | `overlay` |
| `--baseline-dir` | value | `baselineDir` |
| `--from` | value | `from` |
| `--to` | value | `to` |
| `--release` | value | `release` |
| `--feature` | value | `feature` |
| `--gist` | value | `gist` |
| `--source-kind` | value | `sourceKind` |
| `--source-id` | value | `sourceId` |
| `--source-release` | value | `sourceRelease` |
| other | rest | append to `rest` |

`parseArgumentToken(token)` returns `{kind:'flag'|'value'|'rest', name, consumesValue}`. `applyArgument({args, rest}, token, argv, index)` returns `{args, rest, nextIndex}`. `parseArgs` starts from the current default object, folds tokens, then sets `verb: rest[0] ?? null`.

`validateEvidenceLineage` keeps the current algorithm and does not rewrite accepted lineage semantics:

- Proposed `tools/cdt-recovery/scripts/lib/evidence/lineageChain.mjs` exports `lineageShapeIssues` and `validateDeltaChain` and owns every local they currently close over (`issue`, `list`, `parseArtifact`, `baselineIssues`, `structureIssues`, `dispositionIssues`, `receiptRowsIssues`, and the rest of `evidenceLineage.mjs` lines 1–130).
- `lineageShapeIssues(input)` returns the issues currently built at 133–160.
- `validateDeltaChain({deltas, authoritativeTransitions, artifactsByHash, knownIds, active, selected, expectedFrom, previous, metadataOnlyChanges, baselineRecord})` returns `{issues, active, selected, affectedIds}` for the loop currently at 163–186. It must not mutate its arguments; clone `active`/`selected` and return new maps/arrays.
- `evidenceLineage.mjs` keeps only `export const validateEvidenceLineage`, importing the two helpers. It concatenates shape issues, chain issues, unexplained-current-manifest issues, then returns the existing `{valid, effectiveEvidence, affectedIds, issues}` object. The file must stay ≤200 lines.

`evaluateClosure` keeps the current async export signature:

- Proposed `tools/cdt-recovery/scripts/lib/evidence/closureOutcomes.mjs` exports `collectClosureContext` and `closureValidationOutcomes`. Move the late imports currently at `gateClosure.mjs` 194–200 into that module if `evaluateClosure` still needs them there.
- `collectClosureContext(args)` performs the current `Promise.all` reads and validator calls through lineage/bindings/packet/captured construction (125–160) and returns one record.
- `closureValidationOutcomes(context)` returns the current result array at 177–192.
- `gateClosure.mjs` keeps `export const evaluateClosure` as the orchestrator that awaits the context record and returns that array, plus the other current exports (`validateLineageClosure`, `adaptCaptures`, `readRuntimeValue`, `topologyBinding`, `packetBinding`). The file must stay ≤200 lines.

### Exact S1.Q2 identity mutations

Contract `docs/plans/customer-defect-trends-recovery/execution-contract.json` becomes revision 9:

1. `"revision": 9`.
2. `stages.1.workItems` becomes `["S1.1","S1.2","S1.3","S1.4","S1.5","S1.G1","S1.Q1","S1.Q2"]`.
3. `stages.1.ownedChanges` appends these exact rows, each `{ "path": "<path>", "disposition": "proposed" }`. Do not rely on a `tools/cdt-recovery/` directory root; Stage 1 has none.

```text
tools/cdt-recovery/scripts/lib/evidence/lineageChain.mjs
tools/cdt-recovery/scripts/lib/evidence/closureOutcomes.mjs
tools/cdt-recovery/test/quality/stage1CandidateStandards.test.mjs
tools/cdt-recovery/test/contract/stage1Binding.test.mjs
tools/cdt-recovery/test/contract/schemaAmendments.test.mjs
tools/cdt-recovery/test/contract/fixtures/contract.mjs
tools/cdt-recovery/test/evidence/evidenceLineageDelta.test.mjs
tools/cdt-recovery/test/evidence/inventoryRegistryGate.test.mjs
tools/cdt-recovery/test/evidence/fixtures/lineage.mjs
tools/cdt-recovery/test/evidence/fixtures/evidenceReuseGate.mjs
tools/cdt-recovery/test/evidence/fixtures/temporaryRepository.mjs
```

New CDT test/fixture files remain covered by existing `skills/customer-defect-trends/scripts/test/`.

4. `stages.1.automated` A1.1 `argv` inserts three siblings immediately after their parents. Exact argv:

```text
npx vitest run skills/customer-defect-trends/scripts/test/http/releaseSelectionContract.test.mjs skills/customer-defect-trends/scripts/test/http/releaseSelectionFailures.test.mjs skills/customer-defect-trends/scripts/test/migration/legacyRelease.test.mjs skills/customer-defect-trends/scripts/test/runtime/migrateRelease.test.mjs skills/customer-defect-trends/scripts/test/projection/releaseBundle.test.mjs skills/customer-defect-trends/scripts/test/refresh/releaseBundle.test.mjs skills/customer-defect-trends/scripts/test/analytics/releaseBundle.test.mjs skills/customer-defect-trends/scripts/test/analytics/releaseReadiness.test.mjs tools/cdt-recovery/test/cli/capture.test.mjs
```

A1.1 `expectedTests` are unchanged. `amendments` stays `[]`.

Canonical `implementation-plan.json`:

- `stageBinding.contractRevision` is 9.
- `stageBinding.requirements` becomes `["R01","R05","R06","R09","R12","R15"]`.
- `workItems` id `S1.3` `requirementIds` becomes `["R06","R09","R12"]`.
- `workItems` id `S1.5` `currentOwner.paths` and `greenChange.files` gain `tools/cdt-recovery/scripts/capture.mjs` and `tools/cdt-recovery/test/cli/capture.test.mjs`.
- Append the S1.Q1 and S1.Q2 objects from this packet so canonical work-item IDs equal the revision-9 stage list.
- Add every new proposed path from this packet's pathIndex to the canonical pathIndex.
- Retarget live discovery on already-implemented items. Keep expectedTests strings unchanged:

| Item | Current runner | Revision-9 runner |
|---|---|---|
| S1.2 `redTest.path`, `runnerCommand`, `verification.commands[0]` | `.../test/migration/legacyRelease.test.mjs` | `.../test/runtime/migrateRelease.test.mjs`. Add that proposed path to S1.2 `greenChange.files` and canonical pathIndex. |
| S1.3 `verification.commands[1]` | `analytics/releaseBundle.test.mjs` and `refresh/releaseBundle.test.mjs` | Same two files plus `analytics/releaseReadiness.test.mjs` and `refresh/releaseBundleFailures.test.mjs` |
| S1.4 `redTest.path`, `runnerCommand`, `verification.commands[0]` | `.../test/refresh/assessment.test.mjs` | `.../test/refresh/assessmentFinalization.test.mjs`. Command 2 `.../test/refresh` still discovers REF-10 and re-entry after the split. |
| S1.5 `verification.commands[2]` | pre-split four-file list including `legacyRelease.test.mjs` | the focused A1.1 command (three siblings inserted; still no `capture.test.mjs`) |
| S1.G1 `redTest.path`, `runnerCommand`, `verification.commands[0]` | `.../evidenceReuseGate.test.mjs -t "closure gate accepts…"` | `.../inventoryRegistryGate.test.mjs` with the same `-t`. `verification.commands[1]` inserts `schemaAmendments.test.mjs` after `schema.test.mjs`, `evidenceLineageDelta.test.mjs` after `evidenceLineage.test.mjs`, and `inventoryRegistryGate.test.mjs` after `evidenceReuseGate.test.mjs`. |

Focused `stage1-plan.md`:

- Line 7: replace `with exactly S1.1–S1.5` with `with exactly S1.1–S1.5, S1.G1, S1.Q1, and S1.Q2`.
- Line 93: replace `Work items: S1.1, S1.2, S1.3, S1.4, S1.5.` with `Work items: S1.1, S1.2, S1.3, S1.4, S1.5, S1.G1, S1.Q1, S1.Q2.`
- A1.1 command becomes `npx vitest run skills/customer-defect-trends/scripts/test/http/releaseSelectionContract.test.mjs skills/customer-defect-trends/scripts/test/http/releaseSelectionFailures.test.mjs skills/customer-defect-trends/scripts/test/migration/legacyRelease.test.mjs skills/customer-defect-trends/scripts/test/runtime/migrateRelease.test.mjs skills/customer-defect-trends/scripts/test/refresh/releaseBundle.test.mjs skills/customer-defect-trends/scripts/test/projection/releaseBundle.test.mjs skills/customer-defect-trends/scripts/test/analytics/releaseBundle.test.mjs skills/customer-defect-trends/scripts/test/analytics/releaseReadiness.test.mjs`.

Resolve the PR boundary only through `stage1-pr-candidate-policy.json`: ordered union of its `includeRule.sources`, retain a path only when current bytes differ from the fixed point or it is a proposed approved remediation artifact, and let `excludeRule` win.

## Assumptions & open questions

No product decision is delegated to the implementer. R12 in Stage 1 covers truthful readiness and withholding only; Stage 5 still owns formula/source/adapter/UI completion for all 24 metrics. Existing test titles, public exports, response payloads, bundle identities, accepted evidence bytes, and user-facing rendering must remain unchanged. There are no material open questions after approval of this plan.

## Out of scope

- New Customer Defect Trends behavior, data acquisition, bundle publication, metric formulas, or UI design.
- Rewriting accepted evidence baseline/delta 1, prior reviews, or prior acceptance.
- Splitting or cleanup-rewriting `loadSidecars.test.mjs`, `classification/schema.test.mjs`, `projection/releaseBundle.test.mjs`, `dispatch.test.mjs`, `packet.test.mjs`, or `runtime.test.mjs`.
- Foreign QPO/CQT/knowledge/scratch changes, original staged planning files not owned by Stage 1, or either half of the net-clean terminal handoff.
- Running the final closure gate, committing, pushing, opening/merging a PR, or starting Stage 2 in the remediation session.

### Owned paths

S1.Q1 and S1.Q2 may change only the `existing` and `proposed` files in `stage1-quality-remediation-work-items.json` `pathIndex` plus the revision-9 identity files named above. Directory permission is forbidden.

### Protected foreign paths

Exclusion wins. Prefixes: `.scratch/customer-defect-enhancements/`, `docs/handoffs/evidence/qpo-clarification/`, `docs/handoffs/evidence/customer-defect-trends/followup-close/`, `knowledge/sources/cqt-feature-qa/jira/`. Exact: `.scratch/customer-defect-trends-ui-fix-plan.md`, `docs/handoffs/2026-09-12-customer-defect-trends-recovery.md`, `docs/plans/2026-09-12-customer-defect-trends-recovery.md`, `docs/plans/customer-defect-trends-recovery/data-and-ui-implementation.md`, `fresh-session-start.md`, `plan-quality-review.md`, `quantitative-implementation.md`, `requirements-and-evidence.md`, `stage-delivery-implementation.md`, `workflow-hardening.md`, `worktree-disposition.md`.

### Non-goals

No Stage 2 navigation, no metric-formula completion, no recrawl, no protected-branch merge, no mutation of accepted baseline/delta 1 bytes, no reuse of stale v2 aggregate `2101bef454e93214819e2acaf3a4e840d32184906d1310a6dfa578e51c14f1c0` or packet `92173858abf4e18bd9bff509260dbbf8afa5af47c59a5b0cc6e4f066b1cd373a`.

## Numbered work items

1. **S1.Q1 — make the Stage 1 candidate conform to repository code-quality gates without behavior change** — requirement: R15; packet: `stage1-quality-remediation-work-items.json#S1.Q1`.
2. **S1.Q2 — reconcile Stage 1 requirement/work-item/ownership identities and rebuild the exact PR candidate boundary** — requirements: R12, R15; packet: `stage1-quality-remediation-work-items.json#S1.Q2`.

## Planning readiness reviews

The 2026-09-13 reviews bound plan SHA-256 `42babdac7e8ea16f91ed3b8742fd38a3427f199886d3548403b8f1f81618edc8` and are stale after this completion. Fresh independent cold-implementer and cross-stage reports must bind this file's SHA-256 and the work-item index SHA-256, report no open-material finding, and sit beside this plan before user approval. Checker success is not that review.

## Stage closure gate hook

The existing Stage 1 literal hook remains authoritative. This remediation must not execute it. Last-known expected `contractSha256` `114718cf50eeab38045c7c18f00bc33276cf19aa59391bdf615575ee97625491` and `packetSha256` `d153fca1a8b539efc811ecc58c8c6701a69034d77175fe39234d14437e6d577b` are stale. After S1.Q1/S1.Q2, the closure continuation rebuilds revision-9 packet/hook expected digests, recaptures A/E, and only then executes this argv from this cwd:

```json
{
  "argv": [
    "node",
    "tools/cdt-recovery/scripts/check.mjs",
    "--stage",
    "1",
    "--contract",
    "docs/plans/customer-defect-trends-recovery/execution-contract.json",
    "--receipt",
    "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-trends/recovery/2026-09-13-stage1/s1/stage-receipt.json",
    "--evidence-root",
    "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-trends/recovery/2026-09-13-stage1/s1"
  ],
  "cwd": "/Users/xuyin/.codex/worktrees/a2cf/qa-skills",
  "contractPath": "docs/plans/customer-defect-trends-recovery/execution-contract.json",
  "receiptPath": "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-trends/recovery/2026-09-13-stage1/s1/stage-receipt.json",
  "evidenceRoot": "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-trends/recovery/2026-09-13-stage1/s1",
  "expected": {
    "schema": "cdt-stage-gate-result/v1",
    "status": "ready",
    "stageId": "1",
    "gate": "stage-evidence",
    "planSha256": "cd597d33a25cc651d24e364cc70c78574698f357fb78fadd9e197d278ff8b2db",
    "packetSha256": "rebuild-after-revision-9",
    "contractSha256": "rebuild-after-revision-9",
    "issues": []
  }
}
```

`expected.planSha256` remains the approved recovery-plan digest until a later user approval replaces the plan. `packetSha256` and `contractSha256` are placeholders and must be replaced with actual SHA-256 values in the revision-9 packet before any closure-gate execution.

## Stages

**Integration branch:** `codex/cdt-recovery`.

### Stage 1 — Restore coherent live release data and original correctness

**Milestone:** All three acquired release inventories are independently readable from persisted bundles, and refresh/calendar behavior preserves the correct population and reviewed history.

**Branch:** `codex/cdt-recovery-s1`

**Files touched:** exact `greenChange.files` in `stage1-quality-remediation-work-items.json` for S1.Q1 then S1.Q2. No directory-wide permission.

**Work items:** S1.Q1, S1.Q2. Product items S1.1–S1.5 and S1.G1 stay implemented and out of this session's code edits except the identity/provenance edits named for S1.Q2.

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Touched Stage 1 modules and changed production/`it`/`test` functions meet the measurement contract without behavior change | A-Q1, A-Q3, A-Q4, A-Q5 |
| 133 original titles remain discovered exactly once at census destinations | A-Q1, A-Q3, A-Q4 |
| R12/S1.G1/S1.Q1/S1.Q2, capture provenance, A1.1 argv, and the PR candidate reconcile | A-Q2, A-Q6 |
| Remediation does not execute Stage 1 closure or recapture E evidence | A-Q1 through A-Q6; eyeball none |

## Steps

1. RED: add `stage1CandidateStandards.test.mjs` that enumerates the measured inventory above and reports current module, named-production-function, `it`/`test`, cleanup, duplicate-readiness, and runtime-mirror violations; bind the 133-title census.
2. GREEN S1.Q1 production: extract parseArgs helpers in `cli.mjs`; move lineage/closure helpers into `lineageChain.mjs` and `closureOutcomes.mjs`; replace assessment accumulation with `Promise.all`/`Object.fromEntries`; reuse `unavailableReleaseReadiness`.
3. GREEN S1.Q1 tests: split only the files in the split map; convert the five listed cleanup arrays to `try/finally` wrappers; shrink the three oversized `it`/`test` titles through the named fixtures.
4. RED/GREEN S1.Q2: add `stage1Binding.test.mjs`; apply the exact identity mutations; resolve the PR boundary only through the candidate policy.
5. Run A-Q1 through A-Q6. Write sanitized `stage1-quality-remediation-test-receipt.json`. Stop for the fresh closure continuation.

## Verification

### Automated checks (blocking)

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A-Q1 | Candidate standards | `npx vitest run tools/cdt-recovery/test/quality/stage1CandidateStandards.test.mjs` | Named test passes; enumerated modules ≤200 lines; named production functions and `it`/`test` callbacks ≤50 lines; listed cleanup arrays gone; one unavailable-readiness builder; runtime tests live under `test/runtime` |
| A-Q2 | Canonical Stage 1 bindings | `npx vitest run tools/cdt-recovery/test/contract/stage1Binding.test.mjs` | R12/S1.G1/S1.Q1/S1.Q2, capture paths, revision-9 A1.1 argv, focused-plan lines 7 and 93, and the policy-derived candidate set reconcile |
| A-Q3 | Focused Stage 1 product | `npx vitest run skills/customer-defect-trends/scripts/test/http/releaseSelectionContract.test.mjs skills/customer-defect-trends/scripts/test/http/releaseSelectionFailures.test.mjs skills/customer-defect-trends/scripts/test/migration/legacyRelease.test.mjs skills/customer-defect-trends/scripts/test/runtime/migrateRelease.test.mjs skills/customer-defect-trends/scripts/test/refresh/releaseBundle.test.mjs skills/customer-defect-trends/scripts/test/refresh/releaseBundleFailures.test.mjs skills/customer-defect-trends/scripts/test/projection/releaseBundle.test.mjs skills/customer-defect-trends/scripts/test/analytics/releaseBundle.test.mjs skills/customer-defect-trends/scripts/test/analytics/releaseReadiness.test.mjs` | Exit 0; zero failures/skips; all pre-split Stage 1 titles remain discovered exactly once |
| A-Q4 | Full CDT domain | `npx vitest run skills/customer-defect-trends/scripts/test` | Exit 0; zero failures/skips |
| A-Q5 | Full recovery gate | `npx vitest run tools/cdt-recovery/test` | Exit 0; zero failures/skips |
| A-Q6 | Structured plan readiness | `node /Users/xuyin/.agents/skills/implementation-plan/scripts/check-readiness.mjs docs/handoffs/evidence/customer-defect-trends-recovery/s1/stage1-quality-remediation-work-items.json --root /Users/xuyin/.codex/worktrees/a2cf/qa-skills` | `ready:true`, zero issues |

### Eyeball checks

Eyeball: none for remediation — it is a behavior-preserving code/test/metadata refactor. The subsequent Stage 1 closure must recapture and re-accept E1.1/E1.2.

## Rollback

Revert only S1.Q1/S1.Q2 refactors, split tests, revision-9 metadata, and the new remediation receipt. Preserve all product implementation, S1.G1 behavior, immutable source/bundle/evidence versions, accepted baseline/delta 1, blocked diagnostics, and foreign work. If the revised packet has been accepted, retain the packet and delta as historical records and create a new reviewed delta rather than rewriting them.
