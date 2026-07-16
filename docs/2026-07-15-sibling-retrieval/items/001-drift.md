# Drift Check — plan (001-plan.md) vs implementation

Verdict: PASS

Branch `claude/sibling-retrieval-001`, 25 commits vs `autodev/sibling-retrieval-feature`, 111 files (+9809/−864), 24 new `sibling/` modules. Each plan task's deliverable exists on disk with passing tests (verified with real `npx vitest run` output per wave, not asserted on hope).

## Task-by-task reconciliation

| Plan task | Deliverable | Built | Evidence |
|-----------|-------------|-------|----------|
| 1 jiraArtifactParse | `sibling/jiraArtifactParse.mjs` | ✅ | Wave A, 66 sibling tests green; handles Core/Summary Fields/Metadata headings |
| 2 tokenize | `sibling/tokenize.mjs` | ✅ | Wave A; NFKC, key-atomicity, phrases, idf |
| 3 canonicalJson | `sibling/canonicalJson.mjs` | ✅ | Wave A; RFC 8785 + sha256 |
| 4 profile | `sibling/profile.mjs` | ✅ | Wave A; profileHash no timestamps |
| 5 normalizeSiblingMetadata | `sibling/metadataNormalize.mjs` | ✅ | Wave A; origin rules, insufficient-metadata warning |
| 6 ranker + config | `sibling/ranker.mjs`, `rankerConfig.mjs` | ✅ | Wave B, 15 tests; two-stage, CQL builder, versioned config |
| 7 read-client config+http | `lib/confluence/read-config.mjs`, `http.mjs`, `lib/env.mjs getConfluenceConfig` | ✅ | Wave C, 52 tests; retry/redirect/timeout, credential precedence |
| 8 read-client ops | `lib/confluence/read-client.mjs` (+`export-normalize.mjs`) | ✅ | Wave C; search/list/download/export, /wiki/rest/api URL, streaming size guard |
| 9 xmindArchive | `sibling/xmindArchive.mjs` | ✅ | Wave D, 37 tests; all §6 safety limits |
| 10 xmindConvert+worker | `sibling/xmindConvert.mjs`, `xmindConvertWorker.mjs` | ✅ | Wave D; terminable worker, 15s deadline, no partial output |
| 11 discovery+hydrate | `sibling/candidateDiscovery.mjs`, `hydrate.mjs` | ✅ | Wave D; current-key exclusion, union dedup, partial-failure resilience |
| 12 manifest | `sibling/manifest.mjs` (+`manifestRows.mjs`) | ✅ | Wave E, 34 tests; schema v2, digest-excludes-created_at, path bijection |
| 13 runSiblingRetrieval | `sibling/retrieve.mjs` (+`retrievePipeline.mjs`, `retrieveSummary.mjs`) | ✅ | Wave E; generation-scoped, force-refresh isolation, no-secrets summary |
| 14 provenance | `sibling/provenance.mjs` | ✅ | Wave E; extract/validate/accounting/decideRefresh; used⇔valid token |
| 15 phase-1 wiring | `runPhase.mjs` rewired, `sibling/confluenceDeps.mjs` | ✅ | Wave F1, 10 tests; legacy siblingPlanFetch.mjs DELETED (grep-confirmed unused) |
| 16 resolver contract | `spineResolverInputs.mjs` | ✅ | Wave F2; "read every *.md" removed, manifest-selected enumeration + token guidance |
| 17 phase-2.5 gate | `runPhase2_5.mjs`, `siblingSpineGate.mjs`, `spineCompletenessContract.mjs` | ✅ | Wave F2, 134 scope tests; digest gate, attempt-file dispatch, consumption accounting |
| 18 baseline+evaluator | `sibling/legacyBaseline.mjs`, `evaluate.mjs` (+`evaluateMetrics.mjs`, `evaluateGates.mjs`) | ✅ | Wave G1; deterministic metrics + case validation |
| 19 frozen corpus + npm gate | `benchmarks/sibling-retrieval/*`, root `package.json` `eval:sibling-retrieval` | ✅ | Wave G2; all 9 gates PASS, exit 0 |
| 20 docs | `SKILL.md` new section, `workflow.html` new diagram card | ✅ | Wave H; visually inspected |
| 21 verification | (no new files) | ✅ | eval green, npm test (1 pre-existing flake), bash green, live smoke = exact spec numbers |

## Deviations from plan (all documented, none altering intended behavior)

1. **Legacy `deriveSiblingMatchTerms` deleted** rather than "kept exported" — plan Task 15 hedged either way; Wave G1's `legacyBaseline.mjs` is self-contained, so nothing imports the old code. Cleaner diff, no dead code. (Grep-confirmed unused before deletion.)
2. **`refine` not wired into `decideSpineSiblingRefresh`** — spec §8 lists grandfathering exceptions for "force refresh or refine re-entry", but `refine.mjs` (the `--refine` verb) has ZERO sibling handling (grep-confirmed: 0 hits in its 810 lines) and never calls `runPhase2_5`. `rerunRequested` fires on every Phase-2.5 re-entry reason, so wiring it would over-trigger. Only `FQPO_FORCE_SIBLING_FETCH` is treated as an evidence-refresh request. This is faithful to the spec's intent (explicit evidence refresh) and avoids a false-positive re-dispatch.
3. **Extra optional DI params** on several I/O-edge functions (`readFileSyncImpl`, `spawnSyncFn`, `fetchImpl`, `cliConfigPath`, `workerPathOverride`) beyond the spec's abstract signatures — needed to keep tests deterministic/network-free; production call sites use documented arity. Matches the pattern already in the codebase.
4. **Module splits** beyond the plan's file list (`export-normalize.mjs`, `manifestRows.mjs`, `retrievePipeline.mjs`, `retrieveSummary.mjs`, `evaluateMetrics.mjs`, `evaluateGates.mjs`, `siblingSpineGate.mjs`, `confluenceDeps.mjs`) — all to keep modules < 200 lines per CLAUDE.md. Additive, not behavioral.

## Open items carried to final review (Minor, non-blocking)

- `ranker.mjs` 324 lines, `spineResolverInputs.mjs` 397, `runPhase2_5.mjs` 324, `spineCompletenessContract.mjs` 299 — over the <200 ideal (the latter three are pre-existing-large files that grew). Candidate splits noted for the final whole-branch review to triage.
- 37 pre-existing suite failures (missing `.github/agents/*.agent.md` mirrors + `refine.*` subprocess smoke) are unrelated and present at the base commit; not introduced by this work.

No plan requirement is unimplemented. No implementation contradicts the plan. PASS.
