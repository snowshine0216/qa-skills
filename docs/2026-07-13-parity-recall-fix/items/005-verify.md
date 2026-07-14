Verdict: PASS

Subagent: sonnet

Source: live driver scripts importing the REAL `qaPlanValidators.mjs` / `spineCoverageValidator.mjs`
/ `runPhase.mjs` / `phase4aShards.mjs` / `phaseDescriptions/phase4aExhaustive.mjs` (qa-plan-orchestrator)
and `parseQaPlan.mjs` / `commonSetup.mjs` (qa-browser-test) modules — no mocks — run against the REAL
BCIN-8337 acceptance-run artifacts on disk at `output/qa-plan-orchestrator/BCIN-8337/`, plus the full
`npm run test:vitest` and `npm run test:bash` suites.

Verified at git HEAD `02430ebe` on branch `claude/parity-recall-fix-005`. Working tree had only this
doc + `docs/2026-07-13-parity-recall-fix/PROGRESS.md` touched before/after (a pre-existing status-table
edit, not part of this verify pass); no source files were modified during verification.

## Entry points exercised

- `node <scratchpad>/driver1-validators.mjs` — imports `validateCoveragePreservationAudit` and
  `validateArtifactInventoryCoverage` from `skills/qa-plan-orchestrator/scripts/lib/qaPlanValidators.mjs`,
  and `validateSpineCoverage` from `spineCoverageValidator.mjs` (via `buildLedgerMappingTable` /
  `resolveSpineMappingTable` from `runPhase.mjs` and `parseQaPlan` from `qa-browser-test`'s
  `parseQaPlan.mjs`). Run against the real `context/review_notes_BCIN-8337.md`, the real
  `drafts/qa_plan_phase4b_r1.md` (before) / `drafts/qa_plan_phase5a_r1.md` (after) pair phase5a's
  post-validation actually diffs, the real `coverage_spine.json`, the real
  `context/coverage_ledger_BCIN-8337.json`, the real `task.json` (`drafting_mode: "exhaustive"`), and
  the real `drafts/qa_plan_phase6_r1.md` (89 parsed scenarios) — reproducing the exact three gate
  checks (defects 1-3) that unblocked the live acceptance run.
- `node <scratchpad>/driver2-commonsetup.mjs` and `driver2b-commonsetup-allrefs.mjs` — imports
  `parseQaPlan` and `parseCommonSetup` / `resolveCommonSetupRefs` from qa-browser-test's
  `commonSetup.mjs`, run against the real shipped `output/qa-plan-orchestrator/BCIN-8337/qa_plan_final.md`
  (70,334 bytes, 89 scenarios), exactly the way the real production consumer
  (`skills/qa-browser-test/scripts/lib/testPlanBuilder.mjs`'s `formatScenarioSummary`) invokes them.
- `node <scratchpad>/driver3-shardfns.mjs` — imports `planPhase4aShards` from `phase4aShards.mjs` and
  `shardCommonSetupPrefix` / `buildPhase4aShardDescription` from `phaseDescriptions/phase4aExhaustive.mjs`,
  run against the real `context/coverage_ledger_BCIN-8337.md` (19 sections) and against synthetic
  ledgers reproducing the exact cross-section-collision and case-mismatched-header scenarios described
  in `items/005-notes.md`.
- `npm run test:vitest` and `npm run test:bash` from the worktree root
  (`/Users/xuyin/Documents/Repository/qa-skills-worktrees/parity-recall-fix-005`).

## Acceptance criteria (live evidence)

1. **Defect 1 — `validateCoveragePreservationAudit` `isClarifiedBodyPreserved` carve-out.** Live: called
   directly with the real `review_notes_BCIN-8337.md` and the real phase5a before/after draft pair
   (`qa_plan_phase4b_r1.md` → `qa_plan_phase5a_r1.md`, the exact pair `postValidatePhase5a` resolves via
   `resolvePreviousDraftPath`/`resolveDraftPath`). Result: `ok: true`, `failures: []` — the legitimately
   retitled EndToEnd error-recovery scenario (title-overlap 0.467, body-overlap 0.614, per the notes) is
   correctly accepted as `clarified` with preserved steps.
2. **Defect 2 — `validateArtifactInventoryCoverage` dimensional-axis fix.** Live: called directly with
   the same real `review_notes_BCIN-8337.md` (its `## Section Review Checklist` and `## Context Artifact
   Coverage Audit` tables). Result: `ok: true`, `failures: []` — the inventory count is now compared only
   to Context-Artifact-Coverage-Audit rows whose `artifact_section` begins `## ` (real sections), not the
   old `checklistRows + auditRows` sum that produced the live "0 sections but 85 coverage rows" failure.
3. **Defect 3 — `validateSpineCoverage` Applies-to fast-path scoped to `platform-leg`.** Live: built the
   real spine-mapping table via `resolveSpineMappingTable(task, ledger, scenarios, spine)` (task.json's
   sticky `drafting_mode: "exhaustive"` stamp → augmentation path engaged; legacy-mapping size 56,
   augmented-mapping size 56 — no dangling ids left on this clean phase6 draft) with the real
   `coverage_spine.json` and the real 89 scenarios parsed from `qa_plan_phase6_r1.md`. Result: `ok: true`,
   `failures: []`; specifically confirmed `platform-leg:Library-Report` — the exact spine row the seventh
   live defect (item 005) found uncovered — is now proven via its `Applies to: Library-Report/authoring`
   token (`surfaceTokens.has('Library-Report')`, dimension-scoped to `platform-leg` only per the
   ship-review-scoping fix).
4. **Defect 6 — qa-browser-test `commonSetup.mjs` CS-id grammar widening.** `parseCommonSetup` on the
   real `qa_plan_final.md` found **13** `### CS-p*-N` blocks (`CS-p1-1, CS-p1-2, CS-p2-1..4, CS-p4-1..3,
   CS-p5-1..4`), matching the file's real headers exactly (cross-checked against an independent
   `grep -c '^### CS-' `= 13). `parseQaPlan`'s own `commonSetup` field agrees (13). A direct,
   nesting-depth-independent extraction of every raw `From Common Setup CS-...` line in the file (61
   total, cross-checked against `grep -c 'From Common Setup CS-'` = 61) fed through the real
   `resolveCommonSetupRefs` against the real 13 blocks resolved **all 61 with zero warnings**, and every
   one of the 13 distinct referenced ids matched a real parsed block. As a regression check, the OLD
   (pre-fix) `CS-\d+`-only grammar was replayed against the same 61 lines and matched **zero** of them —
   proving the fix is load-bearing: every Common Setup block/reference in this real exhaustive-mode plan
   would have silently failed to resolve (not even surfaced as an "unknown ref" warning) under the
   pre-fix grammar, exactly as the notes claim.
5. **Defect 4 — cross-section Common-Setup-prefix collision (`shardCommonSetupPrefix`).**
   `shardCommonSetupPrefix('scenario-units-part-1-of-5')` → `su-p1`;
   `shardCommonSetupPrefix('acceptance-criteria-traceability-part-1-of-2')` → `act-p1` — distinct, where
   the pre-ship-review-fix code produced the bare `p1` for both (the exact collision
   `HALT_PHASE4A_SHARD_COLLISION` exists to prevent, reintroduced at the section boundary). Non-part-shaped
   fallback (`explicit-exclusions`) returns unchanged. All 5 real BCIN-8337 shard slugs
   (`scenario-units-part-{1..5}-of-5`) produce 5 distinct prefixes (`su-p1..su-p5`). The rendered shard
   prompt (`buildPhase4aShardDescription`) names the shard-unique prefix (`CS-su-p2-`) and explicitly
   forbids a bare `CS-N` id.
6. **Defect 5 — `findOrphanAcceptanceCriteriaRows` case-insensitive column lookup.** Live:
   `planPhase4aShards` against the real BCIN-8337 ledger produces exactly **5** shards
   (`scenario-units-part-{1..5}-of-5`), all row-ranges of `## Scenario Units` — matching the notes'
   "5-shard manifest" claim, and confirming every real AC row (AC1→S1,S4; AC2→S22; AC3-5→S23) resolves,
   so `acceptance-criteria-traceability` correctly stays OFF the allowlist. Two synthetic ledgers with
   UPPERCASE headers (`ID`, `SCENARIO_UNIT_IDS`) reproduce the ship-review finding: with genuinely
   resolving AC rows, `acceptance-criteria-traceability` correctly does NOT join the allowlist (proving
   the case-insensitive lookup works — a case-sensitive bug would have made every AC row look orphaned
   and wrongly pulled the section in); with one genuinely orphaned row (`S99`, absent from Scenario
   Units), the section correctly DOES join, on the same case-mismatched headers — confirming the fix
   reads casing-tolerant while orphan detection is still correct in the true-orphan case.
7. **`npm test:vitest` is green from the repo root.** **684 files / 6,614 tests passed, 0 failed.**
8. **`npm run test:bash` is green from the repo root.** **83/83 passed** (0 `not ok`), exit code 0.
9. **Acceptance-doc numbers match the real gitignored golden-oracle bundle on disk.** Read
   `output/qa-plan-orchestrator/BCIN-8337/eval/golden_oracle_BCIN-8337.json` directly:
   `size.bytes = 69717` (doc: 69,717 ✓), `recall.combined = 0.4895833333333333` → rounds to `0.490`
   (doc: 0.490 ✓), `duplicateRate = 0` (doc: 0 ✓), `untrusted = true` (doc: `untrusted: true` ✓ — all
   four figures byte/value-identical to `docs/2026-07-13-parity-recall-fix/ACCEPTANCE-RUN-2026-07-13.md`.

## Failures

None against the 9 items above.

## Notes (non-blocking observations, out of item 005's fix scope)

- `parseQaPlan.mjs`'s own naive `parseSteps` (a DIFFERENT, narrower function than `commonSetup.mjs` —
  documented in its own header comment as "used ONLY by `qa-test-planner` to seed its own planning
  input") only lifts 12 of the file's 61 `From Common Setup CS-...` occurrences into actual
  `scenario.steps[].action` strings in the current BCIN-8337 draft, because many scenarios nest their
  post-setup action/expected pairs one level deeper than the CS-reference bullet itself (5-6 levels of
  indentation) — a shape `parseSteps`'s fixed action-at-level-3/expected-at-level-4 assumption doesn't
  capture. This is unrelated to item 005's defect 6 (the `commonSetup.mjs` CS-id grammar, which is what
  was broken and is now fixed and verified above, item 4) and is not something item 005 touched or
  claimed to fix; it is flagged here only as an observation for a possible future follow-up in
  `parseQaPlan.mjs`'s step-nesting model, not a regression or a blocker for this item's verdict.
