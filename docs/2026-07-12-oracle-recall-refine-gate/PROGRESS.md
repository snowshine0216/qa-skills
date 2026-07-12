# PROGRESS — Golden-oracle recall credit + refine UX-evidence gate

Mode: backlog · Project type: non-web · PR shape: A · Feature branch: `autodev/oracle-recall-refine-gate-feature`

Legend: ⏳ pending · 🔄 in-progress · ✅ done · ⚠️ soft-fail (fix loop) · ⏭️ skipped-by-mode · ⛔ refused gate

| id  | item | spec | grill | plan | branch | impl | drift | PR | verify | review | pr-review | fix | merge |
|-----|------|------|-------|------|--------|------|-------|----|--------|--------|-----------|-----|-------|
| 001 | Refine UX-evidence gate | ✅ | ✅ | ✅ | ✅ `…-001` | ✅ `cf6ee9b1..c03f05c3` | ✅ | ✅ [#321](https://github.com/xuyin_mstr/qa-skills/pull/321) | ✅ | ✅ | ✅ | ✅ 1 rnd | ✅ `b7aa53db` |
| 002 | Rubric v3 + calibration pinning | ✅ | ✅ | ✅ | ✅ `…-002` | ✅ `3b87008f..b3466f5b` | ✅ | ✅ [#322](https://github.com/xuyin_mstr/qa-skills/pull/322) | ✅ | ✅ | ✅ | ✅ 1 rnd | ✅ `3b0580a4` |
| 003 | `Iterates:` grammar chain | ✅ | ✅ | ✅ | ✅ `…-003` | ✅ `03f89aab..f4ad8040` | ✅ | ✅ [#323](https://github.com/xuyin_mstr/qa-skills/pull/323) | ✅ | ✅ | ✅ | ✅ 1 rnd | ✅ `8992c096` |

Note: `QA` column omitted — project type is non-web, so the post-ship verifier is `/verify` (XOR); no `<id>-qa.md` is produced.

## Run-level

| gate | status |
|------|--------|
| run-doc-sync | ✅ [run-doc-sync.md](run-doc-sync.md) — PASS (3961f4c5). Round 0 FAIL caught 2 missing item-001 deliverables (ux-evidence-preflight.md refine-leg + SKILL.md pre-flight); filled directly (f7db36a6, additive prose only — no CONTEXT/ADR re-grill), re-check PASS. |
| run-final-verify | ✅ [run-final-verify.md](run-final-verify.md) — PASS (5fef42a9). Both suites green (qa-plan-orch 197/1579 + qa-browser 123/1552); cross-item grammar coupling byte-identical (002 rubric ↔ 003 drafter, md5 match); refine-arm CLI PASS. |
| run-close-out | ✅ — feature-branch PR [#324](https://github.com/xuyin_mstr/qa-skills/pull/324) open into `main` (unmerged); quizzes + QUIZ.md written; `.autodev-current` removed. |

## Artifact links (filled as items complete)

- 001 spec: [items/001-spec.md](items/001-spec.md) — 17 acceptance criteria (commit 973323d5). Flagged: sentinel pin in `promptBuilders.mjs` (recognizer determinism) — in-scope, one file beyond literal list.
- 001 grill: [items/001-grill.md](items/001-grill.md) — PASS, 9 decisions (commit 49cf8330). Docs: [ADR-0016](../../docs/adr/0016-refine-mirrors-phase-0-5-ux-gate-figma-pending-cleared-on-arrival.md) + CONTEXT.md (4 terms), commit b265c10b. No §10 contradiction; code refs re-verified vs HEAD.
- 001 plan: [items/001-plan.md](items/001-plan.md) — 7 tasks / 41 TDD steps (commit 06535218).
- 001 impl: commits cf6ee9b1..c03f05c3 (7). Full qa-plan-orchestrator suite green: 1298 tests / 152 files. New modules: uxEvidenceSentinel / captureArrivalRecognizer / refineUxGate. Deviations: [items/001-notes.md](items/001-notes.md) — 2, both conservative test-harness-only, accepted.
- 001 drift: [items/001-drift.md](items/001-drift.md) — PASS, 41/41 plan steps verified vs diff (commit 472a7a05).
- 001 ship: [items/001-ship.md](items/001-ship.md) — PR [#321](https://github.com/xuyin_mstr/qa-skills/pull/321) into feature branch (base non-protected). VERSION 0.15.32.4 + CHANGELOG. Test gate 191 files/1537 tests green (repo root).
- 001 review: [items/001-review.md](items/001-review.md) — /ship steps 8+9. Round 0 FAIL (2 latent: stale-manifest→false REFINE_NOOP AC-5; 2nd sentinel literal AC-11). Fix round 1 (ef511aa2, d065a689) → re-review PASS-WITH-NITS (commit 0017a672). Remaining nits: F3 duplicate marker predicate (deferred → follow-up chip task_6328fe6b), F4 doc cwd trap (documented in notes). New tests: refine.uxGateStaleManifest.test.mjs + broadened sentinel sweep.
- 001 verify: [items/001-verify.md](items/001-verify.md) — PASS. Real `run.sh --refine` CLI exercised live 4× (AC-13/14/15/16 observed: exit 3+byte-identical+marker retained / provisional retained / arrival clears / no-marker skip); full suite 153 files/1300 tests green.
- 001 pr-review: [items/001-pr-review.md](items/001-pr-review.md) — PASS-WITH-NITS ([comment](https://github.com/xuyin_mstr/qa-skills/pull/321#issuecomment-4950701921)). Independently re-verified F1+F2 fixed in isolated worktree. 3 nits (F3 deferred, F4 documented, +sentinel-guard grep non-recursive = test-coverage gap, zero live impact → folded into F3 follow-up).
- 001 fix: 1 round (during ship, the 2 latent bugs). Exit contract met: verify PASS + review PASS-WITH-NITS + pr-review PASS-WITH-NITS.
- 002 spec: [items/002-spec.md](items/002-spec.md) — 14 ACs (commit 5b886806). Finding: extractRubricVersion reads JSON `rubric_version` (not heading) → both change; scoreGoldenOracle today has NO separate replay (reuses main-recall verdicts = the defect).
- 002 grill: [items/002-grill.md](items/002-grill.md) — PASS, 10 decisions (commits 0f1b300d, 49fa06d2). Docs: [ADR-0017](../../docs/adr/0017-golden-oracle-calibration-pinned-to-frozen-plan-snapshot-separate-replay-judge.md) + CONTEXT.md. Corrections: multi-form leaf line 307 not 306; negative control = 19th/last label. No §10 contradiction.
- 002 plan: [items/002-plan.md](items/002-plan.md) — 6 TDD tasks / 35 steps (commit 759d4ad0). Offline judge stubs; live ≥90% replay drawn as separate /verify step. Judgment call: AC-13 tested as focused judgeAgreement unit (24-row union = 23/24 ≈ 0.958, can't drop <0.9).
- 002 impl: commits 3b87008f..b3466f5b (6). Full suite 194 files/1556 tests green. No deviations. plan-snapshot byte-identical to baseline; rubric_version v3 both places; multi-form covered→missed w/ reconciliation; replay separate + incl. neg control; recall manifest untouched. ⚠️ Weak-RED note (impl author, honest): at Task-5 RED only 1 of ~4 predicted tests actually failed pre-rewire (plan-drift-invariance test passed trivially vs old code) → drift + review must scrutinize test strength.
- 002 drift: [items/002-drift.md](items/002-drift.md) — PASS, 35/35 steps (commit 39d3a489). Core separate-replay behavior genuinely test-proven (a strong test throws TypeError vs old code). Found 2 weak tests (don't discriminate old/new) → **strengthened pre-ship** (commit af361ab8: `toBe(0)`+`untrusted===true`; and non-null calibration object equality — both proven RED vs old / GREEN vs new). Plan doc RED-prediction over-broad → amended inline.
- 002 pr-review: [items/002-pr-review.md](items/002-pr-review.md) — round 0 FAIL (commit 96740f7d, [comment](https://github.com/xuyin_mstr/qa-skills/pull/322#issuecomment-4950952448)): evidence-bypass latent bug in `scoreCalibrationReplay` (replay `per_leaf` fed to `judgeAgreement` without `assertLeafHasEvidence`), reproduced live. Fix round 1 (commits 00bee3ea, 1bb3bdcd, 03455fb2) → re-review **PASS-WITH-NITS** ([comment](https://github.com/xuyin_mstr/qa-skills/pull/322#issuecomment-4950971643)). Independently re-verified: full suite 230/230 green; pre-fix goldenOracle.mjs swapped in makes exactly the new negative test go RED (18 others stay green); 3 stale-comment nits confirmed corrected. Remaining 2 nits (module length, duplicated `<P\d+>` regex) stay non-blocking/deferred.
- 002 fix: 1 round (evidence-bypass blocker from pr-review round 0). Exit contract met: pr-review PASS-WITH-NITS.
- 003 spec: [items/003-spec.md](items/003-spec.md) — 17 ACs (commit e949bdc7). Key grounding: phase-6 validator consumes the SAME qa-browser-test parseQaPlan output (one grammar/parser, no drift); `;` lint → validateSpineShape (reused by refine); grammar byte-pinned to merged rubric v3 rule 3.
- 003 grill: [items/003-grill.md](items/003-grill.md) — PASS, 8 decisions (commit 38b76506). Docs: [ADR-0018](../../docs/adr/0018-declared-dimension-iteration-is-credited-coverage.md) + CONTEXT.md (5 terms). **Grammar byte-for-byte match confirmed (hexdump)** spec ↔ merged rubric v3 rule 3 ↔ origin §4 → recall-credit loop intact. No §10 contradiction.
- 003 impl: commits 03f89aab..f4ad8040 (9). Both suites green: qa-plan-orchestrator 197/1577, qa-browser-test 123/1552. No deviations. Byte-identity runtime test passes; validateVocabulary dimensions threaded at runPhase.mjs:1524.
- 003 drift: [items/003-drift.md](items/003-drift.md) — PASS, 54/54 steps (commit a8249fa0). Grammar byte-identity + validator threading both confirmed GENUINE; rewritten tests + snapshot regens verified intended-only.
- 003 ship: [items/003-ship.md](items/003-ship.md) — PR [#323](https://github.com/xuyin_mstr/qa-skills/pull/323). VERSION 0.15.32.6 + CHANGELOG. Test gate qa-plan-orch 197/1579 + qa-browser 123/1552 green.
- 003 review: [items/003-review.md](items/003-review.md) — /ship 8+9. Round 0 PASS-WITH-NITS but flagged 1 latent (duplicate-title last-write-wins in per-value proof) → fix round 1 (858f16ea grouping-map + RED/GREEN test; 96bf3b51 ADR-0018 site-list correction) → re-review PASS-WITH-NITS (edba723a). Remaining nit: String.includes substring (accepted, spec Q5).
- 003 verify: [items/003-verify.md](items/003-verify.md) — PASS. Parser+validator suites + throwaway e2e: (a) Iterates→both values covered, (b) mapped-but-undeclared→REJECTED (P1b closed), (c) off-menu→hard-fail. All 17 ACs.
- 003 pr-review: [items/003-pr-review.md](items/003-pr-review.md) — PASS-WITH-NITS ([comment](https://github.com/xuyin_mstr/qa-skills/pull/323#issuecomment-4951202950), "No issues found"). Full 5-agent /code-review + Haiku scoring. 2 sub-80 nits (dead appliesToBlob carve-out dup; stale validator header comment) — non-blocking, recorded.
- 003 fix: 1 round (latent duplicate-title from ship review, fixed pre-push). Exit contract met: verify PASS + review PASS-WITH-NITS + pr-review PASS-WITH-NITS.

## Event log

- 2026-07-12 — Intake: backlog mode, non-web, feature branch `autodev/oracle-recall-refine-gate-feature` synthesized off `main`. 3 IN items, 1 OUT (operator-triggered acceptance re-run). Design artifacts committed.
- 2026-07-12 — Dependency scan (Sonnet): all 3 items code-independent, zero cross-imports. Item order LOCKED 001→002→003.
- 2026-07-12 — **Item 001 MERGED** (PR #321 → squash `b7aa53db` into feature branch). VERSION 0.15.32.4. 1 fix round (2 latent bugs caught by /ship review, fixed pre-push). All gates green.
- 2026-07-12 — **Item 002 MERGED** (PR #322 → squash `3b0580a4` into feature branch). VERSION 0.15.32.5. 1 fix round (evidence-bypass latent bug caught by /code-review — replay path skipped `assertLeafHasEvidence`; fixed + new negative test). ⚠️ OPERATOR NOTE: live calibration replay measured **83.3% < 90%** in a single trial (judge credited the multi-form row where the amendment withholds it); the ≥90% certification is the OUT-scoped operator acceptance re-run — mechanism is proven, live cert is not yet achieved. Follow-up chip filed for rubric-rule-2 tuning + re-run.
- 2026-07-12 — **Item 003 MERGED** (PR #323 → squash `8992c096` into feature branch). VERSION 0.15.32.6. 1 fix round (latent duplicate-title last-write-wins in per-value proof, caught by /ship review, fixed pre-push). All gates green. **Phase 2 complete — all 3 IN items merged.**
- 2026-07-12 — **Phase 3 complete.** run-doc-sync PASS (after filling a 2-file item-001 reference-doc gap the doc-sync gate caught), run-final-verify PASS. Feature-branch roll-up PR opened into `main`.

## Final status

- **Items merged:** 3 / 3 IN — 001 (PR #321, `b7aa53db`), 002 (PR #322, `3b0580a4`), 003 (PR #323, `8992c096`). All squash-merged into the feature branch.
- **Items SKIPPED:** 1 — operator-triggered full acceptance re-run (see SKIPPED.md; needs live BCIN-8337 regen + authenticated Figma capture).
- **Items BLOCKED:** 0.
- **Feature branch:** `autodev/oracle-recall-refine-gate-feature`
- **Feature-branch PR:** https://github.com/xuyin_mstr/qa-skills/pull/324
- **Merged into protected branch:** no (PR left open for user review — no protected-merge opt-in given).
- **VERSION:** 0.15.32.3 → 0.15.32.6. **New ADRs:** 0016, 0017, 0018.
- **Phase 3 findings:** doc-sync round-0 FAIL caught 2 missing item-001 reference-doc deliverables (`ux-evidence-preflight.md` refine-leg + `SKILL.md` pre-flight); filled directly as additive prose (commit `f7db36a6`, no CONTEXT/ADR re-grill), re-check PASS.
- **Review yield:** 4 real defects caught & fixed before merge across the double-review layers (001: 2 latent; 002: 1 latent evidence-bypass + 2 weak tests; 003: 1 latent duplicate-title). Every item independently reviewed twice + verified.
- **Deviation roll-up (≤5 bullets):**
  1. 001 — subprocess-smoke tests must run from repo root (pre-existing skill-local cwd `resolve()` artifact); conservative, test-harness only, accepted.
  2. 001 — `qa_plan_refine_arm_flag.sh` needed a `HOME` override (`run.sh` sources `~/.nvm`); conservative, test-harness only, accepted.
  3. 002 — none. 003 — none.
  (No deviation changed spec intent.)
- **Quizzes (non-blocking comprehension gate):** index at [QUIZ.md](QUIZ.md); per-item [001](items/001-quiz.md) · [002](items/002-quiz.md) · [003](items/003-quiz.md).
- **⚠️ Operator attention — live calibration NOT yet certified:** item 002's live replay measured **83.3% < 90%** (single trial; judge credited the `multi-form` row the amendment withholds). Mechanism proven; the ≥90% certification is the OUT-scoped operator acceptance re-run. Follow-up filed for rubric-rule-2 tuning + re-run.
- **Follow-ups:** operator acceptance re-run (§8); consolidate the `<P\d+>` scenario-count regex (002 carryover); the `String.includes` word-boundary nit (003, accepted trade-off).

## Post-close-out follow-up (2026-07-12, same session)

- **✅ `figma-pending` marker predicate consolidated** (001 nit chip). `promptBuilders.mjs`'s private `isFigmaProvisional` and `finalPlanHeader.mjs`'s inline check both now delegate to the canonical `hasFigmaPendingMarker` (`captureArrivalRecognizer.mjs`). Both call sites verified byte-identical before refactoring; tests added (figma-pending / non-figma / no-array / undefined). VERSION 0.15.32.6 → **0.15.32.7**, commit `af610973` (feature branch). Full suite 197/1585 green (repo root). The unrelated marker-stripping filter in `buildFigmaRecapturePrompt` was left untouched (single-use, not a duplicate).
- **⚠️ Rubric v3 Rule 2 tuning attempt — negative result.** Sharpened Rule 2 with an explicit decision-order clause (binding-constraint check fires before sibling-axis-credit; `path_variant` forbidden on a matrix-cell leaf) + a generic negative example. Kept `goldenOracle.rubricV3.test.mjs` green (additive, no assertion changes needed); benchmark suite 38/230 green. Re-ran the LIVE calibration replay (2 fresh `claude-opus-4-8` judges against the regenerated manifest): **still 20/24 = 83.3%, byte-identical disagreement set** to the original run (`multi-form` credited covered+path_variant; both "disabled, no selection" row/col siblings under-credited; `Platform > workstation` over-credited). **Root cause the fix didn't touch:** the judge's own reasoning shows it classifies `multi-form` as single-branch (only sees `grid structure` as sibling-repeated) — never reaches the binding-constraint gate at all. This is a name-repetition-detection gap, not a decision-order gap. **Rubric edit reverted** (no measured benefit; avoided unvalidated churn to the calibration contract). Full negative-result writeup + a sharper next-attempt direction in `drafts/inbox.md` (2026-07-12 entry, "golden-oracle rubric v3 Rule 2 tuning attempt"). Item 002's CI-scope acceptance is unaffected — this was always an exploratory, non-blocking follow-up.
- **PR #324 updated** with both outcomes.
