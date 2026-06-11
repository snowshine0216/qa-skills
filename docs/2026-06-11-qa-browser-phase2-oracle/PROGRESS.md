# PROGRESS — qa-browser-test Phase 2 (oracle + persistence + issue-filing)

**Mode:** backlog · **Project type:** non-web · **PR shape:** A
**Feature branch:** `autodev/qa-browser-phase2-oracle-feature` (synthesized off `main`)
**Item order:** 001 → 002 → 003

Legend: ⏳ pending · 🔄 in progress · ✅ done · ⚠️ soft-fail (fix loop) · ⏭️ skipped · ⛔ refused gate

| # | item | spec | grill | plan | branch | impl | drift | PR | verify | review | pr-review | fix | merge |
|---|------|------|-------|------|--------|------|-------|----|--------|--------|-----------|-----|-------|
| 001 | persistence probe | ⏭️ | ⏭️ | ✅ | ✅ `claude/qa-browser-phase2-oracle-001` | ✅ `a1b11723` | ✅ `001-drift.md` | ✅ [#265](https://github.com/xuyin_mstr/qa-skills/pull/265) | ✅ `001-verify.md` | ✅ `001-review.md` | ✅ `001-pr-review.md` | ✅ 1 round | ✅ `ba21f894` |
| 002 | C1 oracle | ⏭️ | ⏭️ | ✅ | ✅ `claude/qa-browser-phase2-oracle-002` | ✅ `d9b6b0ba` | ✅ `002-drift.md` | ✅ [#266](https://github.com/xuyin_mstr/qa-skills/pull/266) | ✅ `002-verify.md` | ✅ `002-review.md` | ✅ `002-pr-review.md` | ✅ 1 round | ✅ `019b39bd` |
| 003 | issue-filing | ⏭️ | ⏭️ | ✅ | ✅ `claude/qa-browser-phase2-oracle-003` | ✅ `cc5c8df8` | ✅ `003-drift.md` | ✅ [#267](https://github.com/xuyin_mstr/qa-skills/pull/267) | ✅ `003-verify.md` | ✅ `003-review.md` | ✅ `003-pr-review.md` | ✅ 1 round | ✅ `a42ec470` |

## Notes

- **spec ⏭️** for all 3 — pre-authored from design §6.x into `items/00N-spec.md` (brainstorming skipped; see MASTER-PLAN authoring adaptation).
- **grill ⏭️** for all 3 — reviewed design; no `items/00N-grill.md` (see MASTER-PLAN).
- **plan** authored inline by the Opus orchestrator → `items/00N-plan.md`.
- **verify** column is the non-web post-ship verifier (`/verify`); no `qa` column (project type non-web → QA⊕verify XOR resolves to verify).
- Feature branch synthesized off protected base `main` (no merge-to-main opt-in).

## Evidence links

### 001 — persistence probe ✅ MERGED (squash `ba21f894`, PR [#265](https://github.com/xuyin_mstr/qa-skills/pull/265))
- impl: 4 atomic commits (pure renderer + `scenarioPersists` + scratch naming + GC builder + `buildScenarioPrompt` gating). Full qa-browser-test suite 1276→1278 green.
- drift PASS (`001-drift.md`); verify PASS (`001-verify.md`, node-e exercise of all 5 ACs).
- review + pr-review PASS-WITH-NITS: both independently flagged 1 latent (`deriveScratchObjectName` empty-sanitize guard) → fixed TDD round 1 (`18b5179d`), suite 1278/1278.
- Ship tier-2 (gh pr create into feature branch) — release ceremony deferred to the Phase-3 final PR (avoids VERSION/CHANGELOG conflicts across sub-merges).
- **Process note:** the plan commit `d0e88fd7` wasn't pushed to the remote feature branch before the sub-branch was cut, so the squash bundled plan+code; harmless (all present in `ba21f894`). For 002/003: push the feature branch after committing the plan, before cutting the sub-branch.

### 002 — C1 invariant oracle ✅ MERGED (squash `019b39bd`, PR [#266](https://github.com/xuyin_mstr/qa-skills/pull/266))
- Cross-skill (qa-plan-orchestrator + strategy-knowledge + qa-browser-test + strategy-test doc); 10 impl commits, 19 files, 876 insertions.
- **QPO:** `operation_class` (article→projection→auditor-prompt→tolerant-validation); `xfInvariants.mjs` (APPLIED-only `invariants.json` + stable `inv_id` from article frontmatter + emit at 4.5 + prune at 5b); empty-reservoir always emits an empty file (AC#3).
- **qa-browser-test:** `invariantOracle.mjs` two-stage binding (operation_class + runtime predicate); **lone-selector control → no assertion** (§10/§13 "0 false defects"); assertion block gated in `buildScenarioPrompt` (default-off byte-identical); `productDefect` optional-field guards.
- drift PASS; verify PASS; review PASS-WITH-NITS; pr-review **was FAIL** (AC#3 latent blocker) → fix round 1 (`5c42db63`) resolved blocker + 2 nits, TDD-covered; all 3 suites green (243 files / 2552 tests).
- relocation.md reframed: `co_copied` gate documented. Live runStage opts-population deferred to Plan-D (like 001).

### 003 — feedback + issue filing ✅ MERGED (squash `a42ec470`, PR [#267](https://github.com/xuyin_mstr/qa-skills/pull/267))
- NEW `defectTriage.mjs` (pure): dedup-by-fingerprint (triage only), severity filter, `redactDefectForOutput` (wires the already-resolved nit#3 `redactEvidenceObject` + nit#5 `serializeDedupedSignal`), defect→issue adapter, precision-gate decision.
- Stage-9 wrapper: ALWAYS writes report-only `product_defects_triage.json`; files issues ONLY behind `QA_BROWSER_FILE_DEFECTS` + `QA_BROWSER_DEFECTS_PRECISION_MEASURED` (both default OFF → **never auto-files**; precision var legit only after Plan-D holdout — SKIPPED.md). Stage-8 conditional Product Defects section. SKILL.md note.
- **No runStage change; shared stageRunner untouched** (env-var gating, house pattern).
- drift PASS; verify PASS (report-only default proven: zero auto-file); review + pr-review PASS-WITH-NITS (pr-review confirmed 0 bugs; the review's "2 latents" downgraded to nits). Fix round 1 (`e665de3e`) resolved 4 nits incl. a never-silent guard for an all-malformed store (TDD). Suite 108 files / 1368 tests green.

## ALL 3 ITEMS MERGED ✅ — proceeding to Phase 3 (doc-sync, final-verify, final PR, ISSUE-REPORT)

## Final status — RUN COMPLETE ✅ (2026-06-11)

- **Items merged:** 3 / 3 (001 PR #265 `ba21f894` · 002 PR #266 `019b39bd` · 003 PR #267 `a42ec470`)
- **Items SKIPPED / BLOCKED:** 0. Deferred *scope* (not items) in `SKIPPED.md`: §6.9 execution→reservoir
  feedback (spec non-goal); the holdout **precision MEASUREMENT** + eval-protocol bars (blocked on Plan D
  + a live defective MSTR build). The issue-filing *machinery* shipped; the measurement did not.
- **Release:** v0.15.16.0 → **v0.15.17.0** (feat) — VERSION + CHANGELOG bumped once on the feature branch
  (per-item sub-PRs were release-ceremony-free to avoid VERSION conflicts across sub-merges).
- **Tests:** full-repo vitest **5049/5049** green on the integrated feature branch (497 files).
- **Phase 3:** workflow-completeness audit PASS (3 ship/drift/verify/pr-review, 0 qa/grill) ·
  doc-sync PASS (`doc-sync.md`; one advisory applied — CONTEXT.md binding glossary updated to the
  two-stage `operation_class` key) · final-verify PASS (`final-verify.md`; integrated cross-module C1
  pipeline + persistence probe exercised end-to-end, false-positive firewall verified).
- **Per-item fix rounds:** each item took 1 review→fix round (001 deriveScratchObjectName guard; 002
  emitEmptyReservoir AC#3 blocker + 2 nits; 003 never-silent malformed-store guard + nits). See
  `ISSUE-REPORT.md` §B.
- **Engineering findings:** `ISSUE-REPORT.md` (no live product defects — this is a build task; the
  deferred live-wiring at `runStage.mjs:1385` + the Plan-D dependency are the key carry-forwards).

```
Feature branch: autodev/qa-browser-phase2-oracle-feature
Final PR: https://github.com/xuyin_mstr/qa-skills/pull/268  (target: main)
Merged into protected branch: no (left open for user review — no opt-in in the invocation)
```
