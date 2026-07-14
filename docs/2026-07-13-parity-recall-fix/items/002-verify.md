Verdict: PASS

Subagent: sonnet
Source: live phase-2.5 runs (real `runPhase.mjs` CLI subprocess, no vitest mocking) + targeted vitest
Entry point exercised:
  - `SPAWN_BRIDGE=orchestrator node skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs phase2_5 <FEATURE_KEY> <scratch-run-dir>`
    run 4 times against scratch run dirs under `output/qa-plan-orchestrator/` INSIDE this worktree
    (`BCIN-9002F` fresh-authoring leg x2 invocations, `BCIN-9003N` parity-gate-negative leg x2
    invocations, `BCIN-9004G` grandfather leg x1 invocation) — never touched the real repo's
    `output/**`.
  - `npx vitest run` against 10 targeted files from repo root (worktree root):
    `spineCompletenessContract.test.mjs`, `validateSpineShape.test.mjs`, `spineContractInputs.test.mjs`,
    `runPhase2_5.test.mjs`, `runPhase2_5.smoke.test.mjs`, `runPhase2_5.routingHalt.test.mjs`,
    `spineResolverAgentContract.test.mjs`, `refine.spineResolve.test.mjs`,
    `refine.contextFailure.test.mjs`, `refine.spineMalformed.test.mjs`.
    Result: 10 files passed, 83/83 tests passed, 0 failed.

## Per-criterion evidence

1. **Taxonomy-disposition enum.** vitest `spineCompletenessContract.test.mjs:295` "a taxonomy_dispositions
   row with an out-of-enum disposition -> error" — PASS.
2. **Completeness (uncovered+undisposed axis -> error).** vitest `spineCompletenessContract.test.mjs:288`
   "an axis neither covered nor disposed -> error naming the axis" — PASS. Live corroboration: the
   BCIN-9002F fresh-authoring run (below) completed with `taxonomy_dispositions: null` because all 6
   axes were mechanically covered — no axis triggered the completeness error.
3. **Mechanical coverage (value-pool union incl. platform_matrix token segments).** vitest
   `spineCompletenessContract.test.mjs:59` describe block (RD-Q2) — PASS. LIVE: BCIN-9002F's fixture
   (`metric-data-type`→data-type, `object-variant`→object-type, `grid-structure`→structure-permutation,
   `render-behavior`→render-mode, `settings-persist`→settings-persistence, `platform_matrix
   Library-Report`→platform-leg) validated with **zero** `taxonomy_dispositions` rows and exit 0 —
   proves all 6 axes covered mechanically with no resolver-authored rows, live.
4. **`covered` rows name real dimensions / non-covered rows require reason.** vitest
   `spineCompletenessContract.test.mjs:301` "covered row naming a non-existent dimension -> error;
   not-applicable row with no reason -> error" — PASS.
5. **Resolver contract documents the schema; mirror byte-identical.** vitest
   `spineResolverAgentContract.test.mjs:33` "documents the taxonomy_dispositions[] schema +
   orchestrator-computed coverage" plus the file's own byte-diff assertion (criteria 10/11/12 describe
   block) — PASS (both `.github/agents/qa-spine-resolver.agent.md` and the `.claude/agents/` mirror
   files exist and the suite's diff check is green).
6. **`source_accounting` required, exactly one entry per `CONTRACT_SOURCES`, valid outcome enum.**
   vitest `spineCompletenessContract.test.mjs:311` "missing source_accounting / a missing contract
   source / an invalid outcome -> error" — PASS. LIVE: BCIN-9002F's finalized spine
   `source_accounting` = exactly 3 entries, sources `["capability_matrix","sibling_plans",
   "taxonomy_backstop"]` (jq-sorted match), all outcomes in
   `used|empty|unreachable|not-applicable`, all `evidence` non-empty (jq asserted `true`/`true`).
7. **`deriveSourceAccounting` pure helper, all branches.** vitest
   `spineCompletenessContract.test.mjs:209` describe block "deriveSourceAccounting (criterion 7, all
   branches)" — PASS. LIVE: BCIN-9002F's derived entries matched the documented branch semantics —
   `capability_matrix`: `not-applicable` / "no capability_matrix slug (non-parity feature or
   unmapped)" (synthetic feature absent from real `parity-map.json`, confirmed by grep before the
   run); `sibling_plans`: `not-applicable` / "phase-1 sibling fetch produced no manifest" (no phase-1
   ran in this scratch dir); `taxonomy_backstop`: `used`, evidence
   `skills/qa-plan-orchestrator/references/interrogation-taxonomy.md` (real file, readable).
8. **Wiring + no silent skip (fresh spine always gets `source_accounting`).** vitest
   `runPhase2_5.test.mjs:264` "criterion 8/11: a fresh run stamps spine_contract_version 2 and injects
   a complete source_accounting; an empty sibling manifest becomes an 'empty' (not absent) entry" —
   PASS. LIVE: same BCIN-9002F run — `jq` confirmed `source_accounting` is present with all 3 sources
   after the resume; no silent-skip possible since the block is unconditionally injected on the
   freshAuthoring branch and mechanically derived, not resolver-authored.
9. **Parity gate: warning when `unconfirmed[]` present, error when absent.** vitest
   `spineCompletenessContract.test.mjs:325` "parity-port with no capability evidence -> WARNING when
   unconfirmed[] present, ERROR when absent" — PASS. LIVE (error branch): BCIN-9003N, routed to
   `parity-port` via `FQPO_FEATURE_TYPE='parity of Workstation'` (T0), capability_matrix accounting
   `not-applicable` (!= `used`), spine fixture had `unconfirmed: []` (empty) — resume run exited
   **1** with stderr:
   `PHASE_2_5_INVALID_SPINE: SPINE_PARITY_EVIDENCE_MISSING: parity-port routing consumed no
   capability-matrix evidence and carries no unconfirmed[] admission`.
10. **Orchestrator prints `warnings[]` loudly (`console.warn`) at the phase-2.5 validation site.**
    vitest `runPhase2_5.smoke.test.mjs:62` "Criterion 10 (subprocess): the parity-evidence gate prints
    loudly on stderr" — PASS (asserts `SPINE_PARITY_EVIDENCE_MISSING` token on stderr for the
    warning-branch case). LIVE corroboration on the grandfather leg (criterion 12, below): stderr
    printed `SPINE_CONTRACT_PRE_002: ...` via the same `console.warn(warnings[])` loop, live-observed
    on BCIN-9004G. The error-branch case (criterion 9's ERROR path) is live-observed on BCIN-9003N —
    stderr contains the token via the thrown-error path (still stderr, still loud).
11. **`SPINE_CONTRACT_VERSION = 2` stamped only on FRESH authoring (`!wasFinalized`); v2 enforcement
    gated on the stamp.** vitest `runPhase2_5.test.mjs:264` (criteria 8/11) + `validateSpineShape.
    test.mjs:47` "v2 enforcement is gated on the stamp (criterion 11)" — PASS. LIVE: BCIN-9002F
    (freshAuthoring=true, `wasFinalized=false`) got `spine_contract_version: 2` stamped (jq
    confirmed). BCIN-9004G (`wasFinalized=true && rerunRequested=true`, NOT freshAuthoring) did
    **not** get stamped — jq confirmed `spine_contract_version: null` even after the re-entry wrote
    the spine back to disk.
12. **Grandfather: no stamp -> `SPINE_CONTRACT_PRE_002` warning, no hard-fail.** vitest
    `validateSpineShape.test.mjs:28` describe block "pre-002 grandfathering (criteria 12/13)" — PASS.
    LIVE: BCIN-9004G seeded as an already-finalized plan (`current_phase: phase_3_coverage_mapping`,
    `return_to_phase: phase2_5`) with a genuinely pre-002 spine (no `spine_contract_version`, no
    `taxonomy_dispositions`, no `source_accounting` — jq-confirmed absent before the run). Re-entry
    exited **0** with stdout `PHASE_2_5_COMPLETE` and stderr containing
    `SPINE_CONTRACT_PRE_002: no spine_contract_version stamp; v2 completeness/source/parity checks
    skipped (grandfathered)` — no hard fail, exactly the required degrade.
13. **No refine regression (`refine.mjs:515` call path).** vitest `validateSpineShape.test.mjs:36`
    "a spine with no spine_contract_version validates ok:true — the exact call refine.mjs:515 makes
    (no context)" (within the criteria-12/13 describe block) + `refine.spineResolve.test.mjs` (9/9
    green, including the surfaced-validation-errors and platform-token-sanitize regression tests) +
    `refine.contextFailure.test.mjs` (1/1 green, the `REFINE_SPINE_CONTEXT_FAILED` catch-guard) —
    PASS. Not independently re-derived live (spec marks this vitest-only); the live grandfather leg
    (12) exercises the same "no spine_contract_version -> ok:true" code path that criterion 13 pins,
    reinforcing it end-to-end via the real CLI rather than only the unit call.
14. **Purity / file-size / function-size hygiene.** Code review, not a runtime assertion: confirmed by
    reading `spineCompletenessContract.mjs` (284 lines, all exported functions are pure — no
    `readFile`/`fetch`/mutation inside; I/O isolated to `spineResolverInputs.mjs` /
    `runPhase2_5.mjs` edges) and `runPhase2_5.mjs` (`validateSpineShape` returns a fresh
    `{ ok, errors, warnings, v2Errors }` object, no argument mutation observed across all 5 live
    runs — every write went through `writeJsonAtomic`, never in-place mutation of the loaded spine
    object). PASS.
15. **`npm test` green from repo root; new tests in the dedicated `test/` folder; NUL-byte guard.**
    The 10 targeted files above all live under
    `skills/qa-plan-orchestrator/scripts/test/` and were run via `npx vitest run <paths>` from the
    worktree root (repo root) — 83/83 passed. NUL-byte guard re-run on every live-authored fixture
    file plus the finalized BCIN-9002F spine: `tr -cd '\000' < <file> | wc -c` == 0 in all cases
    (spot-checked on the finalized coverage_spine.json). Full-repo `npm test` was NOT re-run in this
    session (spec step 1 scoped it to the targeted suites); the ship record
    (`items/002-ship.md`) already documents a green full-suite run (667 files / 6401 tests) at
    ship time — not independently re-verified here, flagged as a scope note rather than a failure.

## Failures

None. All 15 criteria observed PASS (criterion 13 via vitest + live-adjacent corroboration per
above scope note; criterion 15's full-`npm test` claim relies on the ship record rather than a
fresh full-suite run in this session).
