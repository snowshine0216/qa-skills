# Item 004 Code Review — `qa-xf-auditor` + QPO Phase 4.5

**Date:** 2026-05-21
**Reviewer:** subagent (code-review)
**PR:** #209 (`claude/xf-augmentation-004`)
**Verdict:** PASS

---

## Summary

| Category | Count |
| --- | --- |
| Blockers | 1 |
| Latent bugs | 0 |
| Nits | 2 |

---

## Blockers

### B-001 — `recordNonLlmUsage` fires in the disabled path, violating AC-ENV-5

**File:** `skills/qa-plan-orchestrator/scripts/lib/runPhase4_5.mjs:36`

```js
// Composite gate: env-flag OR CLI-disabled → short-circuit no-op.
if (!isXfAuditEnabled(process.env) || isXfAuditDisabledByCli(process.env)) {
  …
  await recordNonLlmUsage('phase4_5', 1, runDir)   // ← violates AC-ENV-5
  …
}
```

`recordNonLlmUsage` appends a `{"kind":"nonllm","stage":"phase4_5",…}` row to `cost_events.jsonl`. AC-ENV-5 is unambiguous:

> **AC-ENV-5:** … **No** new `cost_events.jsonl` entries for `phase4_5` are emitted [when FQPO_XF_AUDIT_ENABLED=false].

This is not an edge case or interpretation question — the spec says "No new cost_events.jsonl entries" and the code unconditionally writes one. The disabled integration test (`runPhase4_5.disabled.test.mjs`) does not assert this constraint, so the violation is untested and invisible to CI.

**Impact:** Operators diffing `cost_events.jsonl` against a baseline (as AC-ENV-5 explicitly suggests) will see unexpected `phase4_5` rows even with XF audit disabled. Stage D tooling that counts `nonllm` sentinel events by stage will misreport Phase 4.5 as having run. Downstream orchestration that checks `cost_events.jsonl` for re-run decisions may be affected.

**Fix:** Remove the `recordNonLlmUsage` call at line 36 from the disabled path. The same call at line 158 (empty-reservoir path, inside the enabled branch) is correct and should be preserved.

---

## Nits

### N-001 — `isXfAuditEnabled`/`isXfAuditDisabledByCli` placed in `xfAuditEnv.mjs` instead of `runtimeEnv.mjs`

**Files:**
- `skills/qa-plan-orchestrator/scripts/lib/xfAuditEnv.mjs:13,27`
- AC-ENV-1, AC-ENV-2 both say `runtimeEnv.mjs`

The spec ACs explicitly name `skills/qa-plan-orchestrator/scripts/lib/runtimeEnv.mjs` as the destination for both helpers. The impl placed them in a new sibling module `xfAuditEnv.mjs`, justified by `runtimeEnv.mjs` already being at 270 LOC (above the 200-line soft target). The behavior is correct and all callers import from `xfAuditEnv.mjs`, so there is no latent bug. The AC text is a file-placement requirement, not a behavior requirement; a forward reference from `runtimeEnv.mjs` (`export { isXfAuditEnabled, isXfAuditDisabledByCli } from './xfAuditEnv.mjs'`) would satisfy the AC with zero behavior change. This is cosmetic.

### N-002 — Double validation and double drift calculation in `runPhase4_5.mjs`

**File:** `skills/qa-plan-orchestrator/scripts/lib/runPhase4_5.mjs:98–107,104`

`validateAuditShape` is called at line 98, then `applyXfAudit` internally calls `validateAuditShape` again (line 150 of `xfAuditTransformer.mjs`). Separately, `countVerdictDrift` is called at line 104, then `applyXfAudit` calls it again internally (transformer line 158). The outer `drift` value is used at line 120 for the final summary; the inner one is discarded. No incorrect result, but the redundant work is minor wasteful and makes the orchestrator harder to reason about. Consider passing pre-computed values through `applyXfAudit` opts or removing the outer calls.

---

## Review pass coverage

| Concern | Finding |
| --- | --- |
| LLM-vs-plumbing boundary | Clean. Transformer has no LLM call. `runPhase4_5` dispatches only via `runSingleAgent`. |
| No-op when disabled | **BLOCKED by B-001** — `cost_events.jsonl` written even when disabled. No XF artifacts written (xf_audit.json, xf_audit_summary.json, draft changes). State advance is correct. |
| Transformer correctness (`validateAuditShape`) | Correct. Positional order enforced, all five SKIPPED prefixes validated, XF tag regex correct, `cross-cut AC` in enum. |
| `mergeInjections` | Correct. Auto-creates absent section at canonical position via backward-then-forward walk. Skips cross-cut AC. Immutable. |
| `appendCrossCutBullets` | Correct. Only fires on APPLIED + cross-cut AC. Regex pattern match; no mutation of input. |
| `renderAuditTable` | Correct. Three sub-tables, anchors `<a id="xf-<pattern_id>"></a>` on all rows, draft-status warning, drift hint. Empty → "Patterns evaluated: 0". |
| `countVerdictDrift` | Correct. Handles length change, unknown prior. |
| `summarizeAudit` | Correct. `overridden_by_review: 0` constant only (item 005 boundary clean). |
| `applyXfAudit` | Correct. Idempotency guard working. Inserts before Journey Synthesis Table. |
| Auditor agent file | Correct. `model: claude-sonnet-4-6`, §6.3 schema verbatim, all 5 SKIPPED prefixes, per-pattern cap 5, no-commentary boilerplate, `skip_if` dominance. Byte-identical mirror. |
| FP style | Clean. All transformers/validators/builders are pure. I/O isolated to `runPhase4_5.mjs`. |
| Module LOC | All new files ≤ 200 LOC: xfAuditTransformer.mjs 185, runPhase4_5.mjs 184, buildXfAuditorPrompt.mjs 119, buildXfAuditorInputs.mjs 73, mergeXfInjections.mjs 67, xfAuditEnv.mjs 31, featureKeywordBag.mjs 36, renderXfAuditTable.mjs 37. |
| Backward compat | Clean. strategy-knowledge/ and qa-plan-gap-miner/ untouched. Only QPO + facade + agent files changed. |
| `PHASE_ORDER` insertion | Correct. `phase_4_5_xf_audit` inserted between `phase_4b_top_category_draft` and `phase_5a_review_refactor`. |
| `PHASE_TO_GATE` consistency | Both copies (runPhase.mjs:174 and phaseLifecycle.mjs:13) updated identically with `phase4_5: 'phase_4_5_xf_audit'`. |
| Item 005 boundary | Clean. No `xf_audit_feedback.jsonl`, no OVERRIDDEN_BY_REVIEW flipping, no reconciliation pass, no ALREADY_COVERED inline draft tags. |
| Spawn manifest shape | Correct. `runSingleAgent` call matches pattern used by other phases, `agentName: 'qa-xf-auditor'` provided. |
| Test discipline | `mkdtempSync` used for I/O tests. No mocks of module under test. Subprocess smoke via `spawnSync`. All 15 new test files present. 923 tests pass. |
| featureKeywordBag vs tokenBagOverlap | Shares `tokenize` from `strategy-knowledge/scripts/lib/tokenBagOverlap.mjs` per ADR-0002. No code duplication. |
| wiki-retrieval facade | Correctly threads `excludeType`, `keywords`, `minOverlap`, `includeUniversal` through to `retrieve()`. |
| Phase 0 excludeType | `runPhase.mjs:453` passes `excludeType: 'cross_functional'`. |
| `.env.example` | `FQPO_XF_AUDIT_ENABLED=false` documented at line 79 with correct comment block. |
| `--no-xf-audit` CLI flag | Correctly sets `FQPO_XF_AUDIT_DISABLED_BY_CLI=true`; documented in usage block. |

---

## Required fix before merge

Remove `recordNonLlmUsage` from the disabled path (`runPhase4_5.mjs:36`) and add a test assertion in `runPhase4_5.disabled.test.mjs` confirming `cost_events.jsonl` is absent after a disabled run.

---

## Resolution

### B-001 — Fixed

Removed the `recordNonLlmUsage('phase4_5', 1, runDir)` call from the disabled-path branch in `runPhase4_5.mjs` (was line 36, now deleted — 1 line removed). Added an AC-ENV-5 comment to the guard. The `recordNonLlmUsage` call at line 158 (inside `emitEmptyReservoir`, the enabled + empty-reservoir path) is unchanged and correct.

Added a new test assertion `'AC-ENV-5: cost_events.jsonl is NOT written when XF audit is disabled'` in `runPhase4_5.disabled.test.mjs`. Test was confirmed red before the fix and green after. All 924 QPO tests pass; strategy-knowledge (193) and qa-plan-gap-miner (48) regression suites also green.

### N-001 — Rejected (plan-anchored)

`isXfAuditEnabled`/`isXfAuditDisabledByCli` remain in `xfAuditEnv.mjs`. The implementation plan (task 5.5) explicitly chose a sibling module to avoid bloating `runtimeEnv.mjs`, which was already at 270 LOC — above the 200-line soft target. Merging them back would inflate `runtimeEnv.mjs` by ~35 lines with unrelated XF-specific logic. A re-export shim from `runtimeEnv.mjs` would satisfy the AC letter but adds dead indirection. The behavior is correct, all callers import from the correct module, and the plan deliberation pre-decided this trade-off. Nit is rejected as cosmetic with no behavior impact.

### N-002 — Deferred

The double `validateAuditShape` + double `countVerdictDrift` calls in `runPhase4_5.mjs` are intentional side-effects of architecture boundaries. The outer `validateAuditShape` at line 98 provides a better error message before dispatching `applyXfAudit`. The outer `drift` at line 104 is needed because `summarizeAudit` at line 120 requires a live `wallClockMs` computed at that point — `applyXfAudit` passes `wallClockMs: 0` internally and its `summary` field cannot be reused for the final write without losing the real elapsed time. Eliminating the double-computation would require adding a `wallClockMs` parameter to `applyXfAudit`, which is a cross-module API change warranting its own item. Deferred as out of scope for this fix.
