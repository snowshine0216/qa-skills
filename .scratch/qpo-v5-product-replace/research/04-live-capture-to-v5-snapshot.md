# How a live evidence gather becomes a v5 six-family snapshot

Ticket: `.scratch/qpo-v5-product-replace/issues/04-live-capture-to-v5-snapshot.md`  
Terms follow `CONTEXT.md`: **Dynamic-template-v5**, **Current QPO pipeline**, **Frozen evidence**, **Lock witness**, **Production generator substitution**, **Input adapter**. This note does not call v5 a "dynamic workflow".

## Verdict

A live Current QPO `runDir` is already the `sourceRunDir` shape `buildSourceSnapshot` walks. Matcher-visible files are a subset of what Phase 0, optional local-frame ingest, Phase 1 agents, and Phase 4.5 actually write. `requireFamilies` needs one hit in every one of `jira`, `confluence`, `github`, `figma`, `wiki`, `xf`. A normal `run.sh <KEY>` with no design, no Figma, a wiki miss, and an empty XF reservoir is **not** snapshot-complete: confluence, figma, and wiki are simply never written; XF is written only if Phase 4.5 actually runs (empty reservoir still writes `xf_audit.json`). There is no production caller from live Phase 0–1 into `prepareExperiment`. The Replay Input adapter (`adaptReplaySourceRun`) is Frozen-evidence projection plus Lock witnesses and is not the live path. The smallest honest live path is: keep Current QPO live capture, treat the live `runDir` as `sourceRunDir`, and fail closed when a family has no matcher-visible file — do not mint Lock witnesses, do not recapture, do not invent `qpo-binding.json`.

## Matcher-visible files Current QPO writes

Matchers are local `FAMILY_MATCHERS` in `skills/qa-plan-orchestrator/benchmarks/ablation-v4/lib/sourceSnapshot.mjs` (`sourceFamilyOf`). Required ids are `REQUIRED_SOURCE_FAMILIES` in `skills/qa-plan-orchestrator/benchmarks/ablation-v4/lib/contracts.mjs`. Presence is path-only; bytes are hashed, not schema-checked. One matching file satisfies a family (`requireFamilies` in `sourceSnapshot.mjs`). Omitting any family throws `missing required source family: <id>` (`ablation-v4/test/sourceSnapshot.test.mjs`; `dynamic-template-v5/test/preparation.test.mjs` `'rejects a snapshot missing any intake family'`).

| Family | Path pattern the matcher sees | Writer module / symbol | When absent on a live run |
|---|---|---|---|
| jira | `context/jira_issue_<KEY>.md`, `context/jira_related_issues_<KEY>.md` (`^context/jira_(issue\|related_issues)_`) | Phase 1 jira agent. Prompt: `buildJiraPhase1ArtifactRequirements` in `scripts/lib/promptDrafting/phase1JiraRequirements.mjs`. Declared paths: `getSourceFamilyArtifactPaths('jira')` in `scripts/lib/promptDrafting/sourceFamilyPolicy.mjs`; `PHASE1_FAMILY_ARTIFACTS.jira` in `scripts/lib/cli/phase1EvidenceOutputs.mjs`. | Family is always requested (`workflowStateDefaults.requested_source_families = ['jira']`; `resolveRequestedSources` in `scripts/lib/runtimeSetup/runtimeEnv.mjs`). Files exist only after the agent writes them. Missing files are a **warning**, not a halt (`finalizePhase1State` in `scripts/lib/spawn/spawnPhase1.mjs`; `scripts/test/spawn/spawnPhase1.test.mjs` `'warns and records missing_phase1_artifacts…'`). |
| confluence | `context/confluence_design_<KEY>.md` (`^context/confluence_design_`) | Phase 1 confluence agent. Prompt: `buildConfluencePhase1ArtifactRequirements` in `scripts/lib/promptDrafting/phase1ArtifactRequirements.mjs` (also orders `design_contracts_<KEY>.md`, which the matcher **ignores**). Declared spawn path is design only (`getSourceFamilyArtifactPaths('confluence')`). | Family is **not** default. Added only when `seed_confluence_url` is set (`ensureRequestedSourceFamilies` in `scripts/lib/workflowState/runtimeInputNormalization.mjs`; `applyDesignSeedDecision` in `scripts/lib/phase0/designSeedGate.mjs`; `scripts/test/design/designSeedGate.test.mjs` `'--no-design … does NOT request the confluence family'`). `--no-design` / shard skip → no agent → no file. |
| github | `context/github_diff_<KEY>.md`, `context/github_traceability_<KEY>.md`, `context/github_raw_diff_<KEY>/**` (`^context/github_(diff\|traceability\|raw_diff)_`) | Phase 1 github agent. Prompt: `buildGithubPhase1ArtifactRequirements` in `scripts/lib/promptDrafting/phase1GithubRequirements.mjs`. Declared spawn paths are diff + traceability (`getSourceFamilyArtifactPaths('github')`). Raw-diff index is a declared evidence output (`phase1EvidenceOutputs`) and a non-blocking step (`recordRawDiffEvidence` / `RAW_DIFF_STEP` in `scripts/lib/postValidate/postValidatePhase1.mjs`). | Family is default-on (`resolveRequestedSources` appends `github`; `scripts/test/runtimeSetup/runtimeEnv.test.mjs`). Empty search is still required to write all four artifacts (`phase1GithubRequirements.mjs`: `_no matching changes found_`, `_no raw diffs captured_`). Absent only if the agent never writes (warning, same as jira). |
| figma | `context/figma_metadata_<KEY>.md`, `context/figma_frames_manifest_<KEY>.json`, `context/figma_frames/<png>` (`^context/figma_(metadata\|frames_manifest\|frames/)`) | Two live writers. (1) `--figma-frames-dir`: `run.sh` calls `ingestLocalFramesCli.mjs` → `ingestLocalFrameEvidence` in `scripts/lib/uxEvidence/localFrameEvidence.mjs` writes `context/figma_frames/` + `context/figma_frames_manifest_<KEY>.json` **before Phase 0**. (2) Phase 1 figma agent writes `figma_metadata_<KEY>.md` (`buildFigmaPhase1ArtifactRequirements`). Live metadata alone is enough for the matcher. | Family is **not** default. Added only when `seed_figma_url` or `provided_figma_frames_manifest` is set (`ensureRequestedSourceFamilies`; `scripts/test/runPhaseConfluenceUrl.test.mjs` `'does not add figma when seed_figma_url is null'`). No `--figma-url` and no `--figma-frames-dir` → Phase 0.5 skips (`runPhase0_5`: `PHASE_0_5_SKIPPED: no --figma-url`) → no matcher file. Frozen `context/figma/frames/` (slash) does **not** match; live local ingest uses the underscore path and does. |
| wiki | `context/wiki_knowledge_<KEY>.md` (`^context/wiki_knowledge_`) | Phase 0 `retrieveWikiKnowledge` → `writeWikiKnowledgeArtifact` in `scripts/lib/phase0/wikiKnowledgeRetrieval.mjs`. Body from `formatWikiKnowledgeArtifact` in `scripts/lib/knowledge/wikiHelpers.mjs`. Declared as a Phase 0 material output only when `task.wiki_knowledge_artifact_written === true` (`resolvePhase0MaterialOutputs`; `scripts/test/cli/phaseDeclaredIo.materialOutputs.test.mjs`). | Written **only** when `articles.length > 0`. Zero hits: no file, step `skipped` / `no_matches` (`wikiKnowledgeRetrieval.test.mjs` `'writes nothing and stamps no run fields when no articles are found'`). Retrieval throw: no file, failed step (`'never throws when retrieval fails'`). Wiki retrieval uses `excludeType: 'cross_functional'` — it is not XF. |
| xf | run-root `xf_audit.json`, `xf_audit_summary.json`, `xf_feature_keyword_bag.json` (`^xf_(audit\|audit_summary\|feature_keyword_bag)\.json$`) | Phase 4.5 only. `loadFeatureContextBundle` (`scripts/lib/xfAudit/loadXfFeatureContext.mjs`) writes the keyword bag after reading the Phase 4b draft (`resolvePreviousDraftPath(..., 'phase4_5')` maps to `phase4b` in `scripts/lib/draftPaths/draftPathResolver.mjs`). Empty/failed reservoir: `emitEmptyReservoir` in `scripts/lib/xfAudit/resolveXfReservoir.mjs` writes `xf_audit.json` + `xf_audit_summary.json` with no LLM (`runPhase4_5.empty.test.mjs`). Non-empty: auditor writes `xf_audit.json`; `finalizeXfAuditDraft` writes the summary. Retrieval itself (`safeReservoirRetrieve` in `scripts/lib/xfAudit/xfReservoirRetrieval.mjs`) persists **no** matcher file. | **Never written by Phase 0–1.** After Phase 4.5, empty reservoir still produces matcher-visible xf (`reservoir_status: 'empty'`). `--no-xf-audit` / `FQPO_XF_AUDIT_ENABLED=false` writes **no** xf files (`shortCircuitXfAudit` in `scripts/lib/xfAudit/xfAuditPhaseGate.mjs`; `runPhase4_5.disabled.test.mjs`). Live `context/xf_knowledge*.json` is Frozen-capture only and does not match. |

Files a live run commonly writes that **do not** satisfy any matcher (dropped by `sourceFamilyOf`): `context/design_contracts_<KEY>.md`, `context/evidence_state_<KEY>.json`, `context/runtime_setup_*`, `phase1_<family>_output.md`, `invariants.json`, `xf_injections.md`, sibling-plan trees, coverage ledger, drafts.

`evaluateEvidenceCompleteness` (`scripts/lib/context/contextEvidenceCompletenessContract.mjs`) checks **declared** `spawn_history.artifact_paths`, not disk. `postValidatePhase1` can therefore print `PHASE_1_COMPLETE` while matcher-visible files are missing.

## When a live run is not snapshot-complete

`buildSourceSnapshot` / `prepareExperiment` fail closed on an empty family. Current QPO does **not**. Concrete live conditions:

1. **No design decision yet.** `run.sh <KEY>` with neither `--confluence-url` nor `--no-design` and no persisted `references/design-map/<KEY>.json` exits 7 in Phase 0 (`DESIGN_SEED_EXIT_CODE`, `renderDesignSeedHalt` in `scripts/lib/design/designSeedDecision.mjs`; `designSeedGate.test.mjs` `'exits 7…'`). There is no `sourceRunDir` to snapshot.

2. **`--no-design` or a skipped design shard.** Confluence family is not requested. No `context/confluence_design_<KEY>.md`. Snapshot error: `missing required source family: confluence`. This is a successful Current QPO path.

3. **No `--figma-url` and no `--figma-frames-dir`.** Figma family is not requested. Phase 0.5 skips. No `figma_metadata_*`, no `figma_frames*`. Snapshot error: `missing required source family: figma`. Also a successful Current QPO path.

4. **Wiki miss or wiki error.** Phase 0 completes. `wiki_knowledge_artifact_written` stays `false`. No `context/wiki_knowledge_<KEY>.md`. Snapshot error: `missing required source family: wiki`. Current QPO treats this as a fact about the corpus (`no_matches`), not a halt.

5. **Phase 0–1 only (the ticket's gather window).** Jira + github should be present if agents wrote. Wiki only if retrieval hit. Confluence/figma only if seeded. **XF is always missing** — keyword bag and audit are Phase 4.5 and require a Phase 4b draft (`loadFeatureContextBundle` `readFile`s that draft). Snapshot error: `missing required source family: xf` at minimum.

6. **Empty XF reservoir on a full `run.sh` (Phase 4.5 default-on).** XF is **present**. `emitEmptyReservoir` writes matcher-visible `xf_audit.json` / `xf_audit_summary.json`; `loadFeatureContextBundle` already wrote `xf_feature_keyword_bag.json`. Empty reservoir is **not** an xf-family miss. It is the opposite of the Replay Lock witness: it is live retrieval returning zero articles.

7. **`--no-xf-audit` or `FQPO_XF_AUDIT_ENABLED=false`.** Phase 4.5 advances state and writes no xf files. Snapshot error: `missing required source family: xf`.

8. **Phase 1 agent failed to write.** `PHASE_1_ARTIFACT_WARNING` + `run.missing_phase1_artifacts`; pipeline continues. Whatever family those files belonged to is missing from the snapshot.

9. **First `run.sh` stop at `SPAWN_MANIFEST:`.** `run.sh` exits 0 after Phase 0/1 dispatch (`run.sh` spawn relay). Matcher files appear only after the orchestrator resumes and agents write. A half-dispatched run is not a `sourceRunDir`.

A "normal" `run.sh <KEY>` with `--no-design`, no Figma flags, wiki miss, empty XF, Phase 4.5 on, and agents succeeding, yields matcher hits approximately: **jira yes, github yes, confluence no, figma no, wiki no, xf yes (after 4.5)**. That is three missing families. Stopping at Phase 1 adds a fourth (xf).

## Smallest production path into prepareExperiment

`prepareExperiment` (`skills/qa-plan-orchestrator/benchmarks/dynamic-template-v5/lib/preparation.mjs`) does: `freezeSnapshot(sourceRunDir)` → `buildSourceSnapshot` + `validateSnapshot` → refuse unless `snapshot.sha256 === expectedSourceSha` and template SHA matches → copy into `output/qa-plan-orchestrator-dynamic-template-v5/<featureId>/experiments/…` and a v5 `runDir`. Defaults are the recorded BCIN-8194 pins (`expectedSourceSha = 494820dc…`, `FEATURE = 'BCIN-8194'` in `lib/runContext.mjs`). CLI: `dynamic-template-v5/run.mjs prepare --source-run-dir …` (`run.mjs`). Tests already allow `--feature` plus a computed SHA (`preparation.test.mjs` `'relocates prepare output when featureId is supplied…'`).

There is **no** Current QPO production path that calls this. `scripts/run.sh` never mentions `prepareExperiment` or `buildSourceSnapshot`. Wiki retrieval is already inside Phase 0. XF retrieval is inside Phase 4.5, not Phase 0–1.

### What already exists (compose, do not reimplement)

- Live `runDir` at `output/qa-plan-orchestrator/<KEY>/runs/<run-id>/` is already a QPO-shaped tree. Point `sourceRunDir` at it. Do not project Frozen `qpo-phase1/` paths. Do not call `adaptReplaySourceRun` (`benchmarks/plan-quality/lib/campaign/replayAdapter.mjs`) or `materializeFrozenEvidence` for this destination.
- Phase 0 already runs `retrieveWikiKnowledge`.
- Phase 1 already writes matcher-visible jira/github, and confluence/figma when those families were requested. `--figma-frames-dir` already writes matcher-visible `context/figma_frames*` before Phase 0.
- Phase 4.5 already turns live XF retrieval (including empty) into matcher-visible `xf_*` files — but only after a Phase 4b draft.
- `buildSourceSnapshot` already copies only matcher-visible files and hashes them.
- `prepareExperiment` already accepts `featureId` and `expectedSourceSha`.

### Smallest path that uses only existing writers

Not Phase 0–1. The existing xf writer is Phase 4.5.

1. Live `run.sh <KEY> --confluence-url <url>` and `--figma-url` or `--figma-frames-dir` (otherwise confluence/figma never appear).
2. Let Phase 0 wiki retrieval actually hit (otherwise wiki never appears).
3. Let Phase 1 agents finish (resume past `SPAWN_MANIFEST:`).
4. Continue the Current QPO pipeline through Phase 4b and Phase 4.5 (do not pass `--no-xf-audit`). Empty XF is fine.
5. Treat that live `runDir` as `sourceRunDir`.
6. `buildSourceSnapshot({ sourceRunDir, outputDir: tmp, featureId: KEY })` to learn the live digest.
7. `prepareExperiment({ mainRoot, sourceRunDir, featureId: KEY, trialId, expectedSourceSha: liveDigest, expectedTemplateSha })`.

Step 6–7 are a new production caller. Calling recorded `prepare` without a computed SHA fails `source snapshot digest mismatch` on any live tree that is not the BCIN-8194 pin (`preparation.test.mjs` `'rejects an existing trial id and source/template digest drift'`).

This path is **not** Production generator substitution by itself. `prepareExperiment` still writes the recorded experiment tree (`SKILL = 'qa-plan-orchestrator-dynamic-template-v5'`). Ticket 07 owns where a live generator should live and write.

### What would have to be added to honor "Phase 0–1 plus wiki / XF retrieval"

Describe only; do not implement.

1. **A production seam** that, after live capture, calls `buildSourceSnapshot` then `prepareExperiment` with the live `featureId` and the computed snapshot SHA. Drop or override the recorded BCIN-8194 `expectedSourceSha` default for live keys. Do not retune the recorded harness identity as a side effect of that override.
2. **An early XF retrieve-and-write** if the gather window is really Phase 0–1. Reuse `safeReservoirRetrieve` / `resolveLiveReservoir`. Today `loadFeatureContextBundle` refuses to start without a Phase 4b draft, and retrieval writes no file. For an empty reservoir, the existing `emitEmptyReservoir` object is the live empty-audit (same shape as `runPhase4_5.empty.test.mjs`). For a non-empty reservoir, Current QPO still needs the auditor + 4b draft to emit `xf_audit.json`; a Phase 0–1-only path cannot honestly produce that audit without adding a new writer or accepting that non-empty XF still waits for 4.5.
3. **A six-family gate that Current QPO does not have.** Before `prepareExperiment`, fail closed when any `REQUIRED_SOURCE_FAMILIES` id has zero matcher-visible files. Do not paper over `--no-design`, no Figma, or a wiki miss with a Lock witness. `CONTEXT.md` defines **Lock witness** as a file the **Input adapter** writes from Frozen evidence or the lock. That is the Replay path (`writeLockWitnesses` in `replayAdapter.mjs`). On a live run those absences are real: there is no design, no Figma, no wiki article. Inventing matcher files would be fake evidence, not live capture.
4. **No Replay adapter, no recapture, no fake `qpo-binding.json`.** `adaptReplaySourceRun` materializes Frozen `trial-1.manifest.json` and writes canned `xf_audit.json` / BCFR figma text. That is Frozen-evidence substitute intake. Live Production generator substitution captures from Jira/Confluence/GitHub/Figma/wiki/XF the way `run.sh` already does. Reduced-generator binding is an evaluate-time object (ticket 05 / Replay campaign); it is not a snapshot input.

Open product question already on the map: whether a live family-missing run fails closed or writes a Lock witness. From this source: fail closed. A live Lock witness would reuse a Frozen-evidence name for a file that is not Frozen and not live.

## Must not

- Use Frozen evidence or the Replay Input adapter (`adaptReplaySourceRun`, `materializeFrozenEvidence`, canned Lock witnesses) as the live path.
- Recapture the Replay cohort, or recapture anything already on the live `runDir` in order to feed v5.
- Mint a fake `qpo-binding.json`.
- Treat `phase1_<family>_output.md`, `design_contracts_*`, `xf_knowledge*`, or `context/figma/frames/` as matcher-visible.
- Claim Phase 0–1 alone can satisfy the xf family with today's writers.

## Sources consulted

- `CONTEXT.md` (Dynamic-template-v5, Current QPO pipeline, Frozen evidence, Lock witness, Production generator substitution, Input adapter)
- `skills/qa-plan-orchestrator/benchmarks/ablation-v4/lib/{sourceSnapshot.mjs,contracts.mjs}` and `test/sourceSnapshot.test.mjs`
- `skills/qa-plan-orchestrator/benchmarks/dynamic-template-v5/{lib/preparation.mjs,lib/runContext.mjs,run.mjs,README.md,test/preparation.test.mjs}`
- `skills/qa-plan-orchestrator/scripts/run.sh`
- `skills/qa-plan-orchestrator/scripts/lib/phase0/{runPhase0.mjs,wikiKnowledgeRetrieval.mjs,designSeedGate.mjs,phase0MaterialOutputs.mjs}`
- `skills/qa-plan-orchestrator/scripts/lib/design/designSeedDecision.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/{runPhase0_5.mjs,runPhase4_5.mjs}`
- `skills/qa-plan-orchestrator/scripts/lib/promptDrafting/{phase1ArtifactRequirements.mjs,phase1JiraRequirements.mjs,phase1GithubRequirements.mjs,sourceFamilyPolicy.mjs}`
- `skills/qa-plan-orchestrator/scripts/lib/{spawn/spawnPhase1.mjs,postValidate/postValidatePhase1.mjs,cli/phase1EvidenceOutputs.mjs,runtimeSetup/runtimeEnv.mjs,workflowState/runtimeInputNormalization.mjs,workflowState/workflowStateDefaults.mjs}`
- `skills/qa-plan-orchestrator/scripts/lib/uxEvidence/localFrameEvidence.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/xfAudit/{resolveXfReservoir.mjs,loadXfFeatureContext.mjs,xfReservoirRetrieval.mjs,xfAuditPhaseGate.mjs,xfAuditEnv.mjs,finalizeXfAuditDraft.mjs}`
- `skills/qa-plan-orchestrator/scripts/lib/context/contextEvidenceCompletenessContract.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/draftPaths/draftPathResolver.mjs`
- `skills/qa-plan-orchestrator/benchmarks/plan-quality/lib/campaign/replayAdapter.mjs` and `test/campaign/replayAdapter.test.mjs` (negative example only)
- `docs/superpowers/plans/evidence/qpo-dynamic-template-v5/final-report.md` (XF audit retained; recorded snapshot SHA)
- Tests cited inline above
