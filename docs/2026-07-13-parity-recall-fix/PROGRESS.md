# PROGRESS — parity-recall-fix

Legend: ⏳ pending · 🔄 in progress · ✅ done (with evidence) · ⚠️ soft fail (fix loop) · ⏭️ skipped by mode · ⛔ refused gate

| id  | spec | grill | plan | branch | impl | drift | PR | QA | verify | review | pr-review | fix | merge |
|-----|------|-------|------|--------|------|-------|----|----|--------|--------|-----------|-----|-------|
| 001 | ✅ | ✅ | ✅ | ✅ claude/parity-recall-fix-001 | ✅ e3d157a4 | ✅ | ✅ #326 | ⏭️ | ✅ | ✅ | ✅ | ✅ 4 rounds | ✅ 9efb2e0f |

<!-- 001 post-ship evidence: PR https://github.com/xuyin_mstr/qa-skills/pull/326 MERGED squash 9efb2e0f (items/001-ship.md) · review PASS-WITH-NITS /ship steps 8+9, 4 fix rounds total incl. round-4 live-verify findings (items/001-review.md) · verify PASS live phase-1+2.5 + qa-spine-resolver spawn, per-axis dims proven (items/001-verify.md + addendum) · pr-review PASS-WITH-NITS comment 4955243964 (items/001-pr-review.md) · drift PASS (items/001-drift.md) · worktree + local branch removed -->

<!-- 001 evidence: spec items/001-spec.md (4415b7d3) · grill items/001-grill.md PASS (82b0b336+b678ca60, ADR 0019) · plan items/001-plan.md (58a0fb17, NUL-byte stripped by orchestrator) -->
| 002 | ✅ | ✅ | ✅ | ✅ claude/parity-recall-fix-002 | ✅ c7922a1d | ✅ | ✅ #327 | ⏭️ | ✅ | ✅ | ✅ | ✅ 2 rounds | ✅ 660b0fe5 |

<!-- 002 post-ship evidence: PR https://github.com/xuyin_mstr/qa-skills/pull/327 MERGED squash 660b0fe5 (items/002-ship.md) · review PASS-WITH-NITS 2 fix rounds, final adversarial CLEAN (items/002-review.md) · verify PASS 15/15 live phase-2.5 legs: v2 stamp+accounting, parity-gate hard error, grandfather (items/002-verify.md) · pr-review PASS-WITH-NITS comment 4956717565, 2 doc nits fixed in 39c492cc (items/002-pr-review.md) · drift PASS 57/57 (items/002-drift.md) · worktree + local branch removed -->

<!-- 002 evidence: spec items/002-spec.md (1c185cab) · grill PASS items/002-grill.md (1a0c2e69, ADR 0020, +6 CONTEXT terms) · plan items/002-plan.md (6a06902f, 8 tasks / 49 TDD steps) -->
| 003 | ✅ | ✅ | ✅ | ✅ claude/parity-recall-fix-003 | ✅ a9ff2f09 | ✅ | ✅ #328 | ⏭️ | ✅ | ✅ | ✅ | ✅ 3 rounds | ✅ 86f4dd99 |

<!-- 003 post-ship evidence: PR https://github.com/xuyin_mstr/qa-skills/pull/328 MERGED squash 86f4dd99 (items/003-ship.md) · review PASS-WITH-NITS 2 in-flow rounds, final adversarial CLEAN (items/003-review.md) · verify PASS 18/18 checkable + crit-19 deferred-to-005 per spec, live flag-ON/OFF runner legs (items/003-verify.md, 913a8b3b) · pr-review FAIL→PASS-WITH-NITS after round 3 (2 latent bugs: phase4c registries + blind retries; comments 4958418905, 4958580642; items/003-pr-review.md af5363ef) · drift PASS 13/92 +1 amendment (items/003-drift.md) · worktree + local branch removed -->

<!-- 003 evidence: spec items/003-spec.md (496ed018, 19 criteria) · grill PASS items/003-grill.md (4adefa55, JST-relocation catch, D3 flag-gating adjudicated, +8 CONTEXT terms) · plan items/003-plan.md (eab8ff74, 13 tasks / 92 TDD steps) -->
| 004 | ✅ | ✅ | ✅ | ✅ claude/parity-recall-fix-004 | ✅ 3264afff | ✅ | ✅ #329 | ⏭️ | ✅ | ✅ | ✅ | ✅ 1 round | ✅ 05016fec |

<!-- 004 post-ship evidence: PR https://github.com/xuyin_mstr/qa-skills/pull/329 MERGED squash 05016fec (items/004-ship.md) · review PASS-WITH-NITS 1 fix round, final adversarial CLEAN by execution (items/004-review.md) · verify PASS 10/10 live real-golden driver: 12 credits incl. D6, residual 84/96, binding refusal, zero-Iterates byte-identical back-compat (items/004-verify.md) · pr-review PASS-WITH-NITS comment 4959736619, 1 module-size nit (items/004-pr-review.md f8a96c13) · drift PASS 9 tasks verbatim (items/004-drift.md 78be4db9) · worktree + local branch removed -->

<!-- 004 evidence: spec items/004-spec.md (0bb6df55, 10 criteria + matcher design) · grill PASS items/004-grill.md (bfd519a4, ADR 0022, byte-pin adjudicated, +5 CONTEXT terms) · plan items/004-plan.md (53fdf8dd, 9 tasks / ~49 TDD steps; plan agent forgot the commit — orchestrator committed) -->
| 005 | ✅ | ✅ | ✅ | ✅ claude/parity-recall-fix-005 | ✅ 125b213a (+6) | ✅ | ✅ #330 | ⏭️ | ✅ | ✅ | ✅ | ✅ 0 rounds | ✅ de19cdac |

<!-- 005 evidence: spec items/005-spec.md (77ebaa3d) · grill PASS items/005-grill.md (e665a993, RD-1..6) · plan/runbook items/005-plan.md (78ab3ba1) -->
<!-- 005 impl progress (2026-07-14): acceptance re-run of BCIN-8337 COMPLETE end-to-end
     (=== QA Plan Orchestrator Complete ===; qa_plan_final.md 70,334 bytes / 89 scenarios). The
     earlier mid-phase-5a Fable-5 usage-limit stall (see prior note) turned out to be a red
     herring — the real blocker was a `validation-failed` gate wall. 7 live orchestrator defects
     found+fixed with TDD across the run total; defects 5/6/7 fixed THIS session (commits 239faf65
     phase5a coverage-preservation clarified carve-out + artifact-inventory axis count; b8c1c192
     spine coverage Applies-to surface); defects 1-4 (d17ce4d5, 53d54227, dc0aca30, c9eab2aa)
     fixed the prior session. Full suite 684/6607 + bash 83 green after each. Scoring: Q1 gates
     evaluated — recall.combined=0.490 (untrusted, calibration 0.75) MISS, duplicateRate=0 PASS,
     size=69,717B MISS (exhaustive residual). G6 disposition: ship honest + file residual
     (operator-confirmed) — nearly all 49 residual misses are already-documented scope exclusions,
     not lever-fixable. Acceptance doc: `docs/2026-07-13-parity-recall-fix/ACCEPTANCE-RUN-2026-07-13.md`.
     Drift PASS-WITH-NITS (`items/005-drift.md`, f61a7323). Details: `items/005-notes.md` "Live
     findings" 5th/6th/7th + "Run complete". -->

<!-- 005 post-ship evidence: PR https://github.com/xuyin_mstr/qa-skills/pull/330 (items/005-notes.md
     "Ship-review findings" + /ship steps 0-15; no standalone 005-ship.md — folded into notes) ·
     ship's own pre-landing + adversarial review found 3 MORE live defects
     (surfaceTokens.has(v) dimension-scoping gap flagged independently by both pr-review-toolkit
     subagents; cross-section Common-Setup-prefix collision + case-sensitive AC-row column lookup
     found by the general-purpose adversarial subagent; qa-browser-test commonSetup.mjs
     producer/consumer id-grammar drift found by codex, confirmed LIVE against the real shipped
     qa_plan_final.md — 13 CS-p*-N blocks / 61 references would have silently failed to resolve at
     execution time, unfixed) — all fixed w/ TDD, commit 125b213a, documented in 005-notes.md "Ship-
     review findings" · verify PASS live driver against real BCIN-8337 artifacts (items/005-verify.md,
     554d858a) — replayed the OLD pre-fix commonSetup regex against the real plan's 61 references and
     confirmed it matched zero, proving the fix load-bearing · pr-review PASS-WITH-NITS via
     /code-review, comment 4965952683 (items/005-pr-review.md, 3 cosmetic nits, no amendment) · 0
     fix rounds needed (verify+pr-review both landed at accept threshold on first pass) -->

QA column pre-filled ⏭️ for all rows: project type = non-web (MASTER-PLAN.md) → post-ship verifier
is /verify, never /qa.

## Run-level

| gate | status |
|------|--------|
| run-doc-sync | ✅ 2026-07-14 — 001–005 rows + evidence comments cross-checked vs `git log`/`gh pr view` (all 5 merge SHAs match); 2 nits fixed (row-005 impl cell sha, dangling `005-ship` citation → `005-notes.md`) |
| run-final-verify | ✅ 2026-07-14 — **branch-green.** vitest 6,603/6,614 pass + bash 83/83 from repo root. The 11 vitest failures (→4 on isolated re-run) are ALL `spawnSync`-timeout artifacts in `qa-plan-gap-miner`/`strategy-knowledge`/`defects-analysis`/`fix-script-failure` `run.sh` CLI tests — skills untouched by items 001–005. Root cause: **`nvm.sh` sourcing takes a persistent 12.2s** in this env (0.37s CPU / 12.2s wall — blocked I/O), exceeding the tests' 10s `spawnSync` timeout → `status: null`. Scripts verified correct by direct exec (`run.sh --help` → exit 0 + correct usage). NO `goldenOracle`/`qa-plan-orchestrator`/`benchmarks`/`qa-browser-test` test (the branch surface) failed. Env caveat, not a code regression. |
| close-out (feature-branch PR into main, opened not merged) | ✅ 2026-07-14 — PR [#332](https://github.com/xuyin_mstr/qa-skills/pull/332) `autodev/parity-recall-fix-feature` → `main` OPENED, left for operator to land (NOT auto-merged). Body = 5-item table + honest Q1 result (0.490/untrusted, dup 0, size 69,717) + §B residual-follow-up pointer. `.autodev-current` deleted. |

## Notes

- 2026-07-13: run initialized. Feature branch `autodev/parity-recall-fix-feature` synthesized off
  `main` @ 8e71513b and pushed. Item order 001→005 locked from the source plan's Sequencing clause
  (dependency-scan dispatch superseded — see MASTER-PLAN.md).

### Deviations roll-up (close-out, 2026-07-14)

1. **Item 005 mid-5a "Fable-death" was a red herring.** The stall attributed earlier to a Fable-5
   usage-limit was actually a `validation-failed` gate wall in the orchestrator pipeline; once the
   real gate was diagnosed the acceptance re-run completed end-to-end.
2. **7 live orchestrator defects found + fixed with TDD across the run** (3 during the item-005
   session: coverage-preservation false-positive, artifact-inventory double-axis sum, spine-coverage
   `Applies to:` surface recognition; 4 earlier). Full suite green after each. All were real product
   defects surfaced by driving BCIN-8337, not test noise.
3. **G6 deviation — shipped honest WITHOUT the adjustment round + re-run.** MASTER-PLAN §48/G6
   prescribes one adjustment round + one re-run before ship-honest; we went straight to ship-honest
   (operator-confirmed) because the one lever-eligible fix (`object-type` per-axis split) is too small
   to close a 21-point recall gap and cannot touch `untrusted`. Result: `recall.combined=0.490`
   (0.208 deterministic + 0.281 judge), `untrusted` (calibration 0.75 < 0.90), dup 0 PASS, size
   69,717 B MISS. Residual filed for a separate scoped follow-up (HANDOFF §B / `TODOS.md`).
4. **`qa-wiki-compiler` agent type is Write-only** (no Read/Bash), so the standard "write task to a
   scratchpad file, agent reads it" file-indirection dispatch wrapper degrades for it; the phase-6
   wiki draft was never promoted (`STRATEGY_KNOWLEDGE_AUTO_PROMOTE=false`). Follow-up: inline the
   manifest task directly in future dispatches.
5. **Operator/other-session uncommitted files in the MAIN checkout left untouched** (never
   `git add -A`): `drafts/inbox.md`, `skills/qa-plan-orchestrator/docs/qa-plan-orchestrator-workflow.html`,
   `skills/strategy-test/domain-skills/library/dashboard-authoring/README.md`. Close-out commits only
   the run-doc files by explicit path.
