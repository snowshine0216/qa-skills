# Item 005 Code Review — Post-Phase-5b reconciliation + xf_audit_feedback.jsonl + QPO forbidden-tokens guard

**Verdict: PASS-WITH-NITS**

**Counts: 0 blockers / 0 latent bugs / 3 nits**

---

## Summary

All 433 test files (4139 tests) pass. The reconciliation correctness, jsonl emitter, scanner upgrade, and hook wiring are all correct. No latent bugs found.

---

## Review by Priority Area

### 1. Reconciliation Correctness — PASS

**Tag counting (`countInlineTags`, xfReconciliation.mjs:22-40):** The needle is `[XF-${pid}]` which includes the closing bracket, so `[XF-foo-extended]` does NOT match when searching for `[XF-foo]`. No false-positive prefix-match risk. Verified with a node eval. Body extraction before the `## Cross-Functional Coverage Audit` section is correctly applied (both in `countInlineTags` and in `reconcileXfAudit`'s own body slice for scenario-survival checks at line 74).

**Flip rule (`reconcileOne`, xfReconciliation.mjs:91-121):** Gate is `verdict === 'APPLIED'` AND `target_category !== 'cross-cut AC'` AND `tagCount === 0`. Non-APPLIED verdicts (ALREADY_COVERED, SKIPPED, OVERRIDDEN_BY_REVIEW) pass through verbatim at line 92. Cross-cut patterns are excluded at line 97 (AC-REC-4 second bullet). Correct.

**Reviewer-note priority:** `hintByPid` map lookup is O(1); falls back to `'no reason given'` when hint is absent, null, or whitespace-only (line 123-128). Correct.

**Idempotency:** OVERRIDDEN_BY_REVIEW verdicts pass through `reconcileOne` at line 92 without re-flipping on second run. Test in `xfReconciliation.idempotent.test.mjs` confirms both same-input and second-run-on-reconciled-audit cases.

**Empty/absent audit:** Returns no-op when `verdicts` is empty or `priorAuditJson` is null (lines 62-70). Tested.

### 2. jsonl Writer Correctness — PASS

`emitFeedbackRows` uses `appendFile` (not `writeFile`), creates dir with `{ recursive: true }`, reads existing pattern_ids via `loadSeenPatternIds` for per-pattern dedup. Path is `output/qa-plan-orchestrator/<featureId>/xf_audit_feedback.jsonl`. When `overriddenPatterns.length === 0`, returns early without touching disk (AC-FEEDBACK-4). All branches tested with real temp dirs in `xfAuditFeedbackEmitter.test.mjs`.

### 3. Scanner Upgrade — PASS

`compileToken` (`forbiddenTokenScanner.mjs:24-31`) checks `rawToken.startsWith('\\b') && rawToken.endsWith('\\b') && rawToken.length > 4`. For the token `\bios\b` (7 chars), inner is `ios`, and the regex becomes `/\bios\b/i`. Verified: matches `iOS device`, does NOT match `scenarios`. Token loading does `.toLowerCase()` first but `\bios\b` is already lowercase. Case-insensitive flag `'i'` ensures `iOS` is caught. Correct. Gap-miner and QPO tests confirm guard fires on synthetic violations and does not fire on `scenarios`.

### 4. Genericized Prompts — PASS

All replacements preserve or improve semantic quality for LLM prompt use:

- `"Personal View(s)"` → `"saved-object view(s)"` / `"saved data objects"`: The term "saved-object view" clearly denotes a saved/persistent UI surface. The LLM will understand this is a persisted user object, not a live dashboard view. The creation invariant ("enter authoring mode → make changes → File menu → Save as saved-object view") is preserved verbatim with adapted verb phrase. Semantics are preserved; no quality degradation.
- `"dossier"` → `"saved data objects"` (in Pre-Req preamble): Generic but adequate; "saved" conveys persistence.
- `"iOS"` → `"mobile app clients"` or `"mobile platform"` (in platform coverage bullet, platform checklist): The LLM retains enough signal to generate mobile-platform scenarios. The allowlist comment in `qaPlanValidators.mjs` is updated to reflect the obfuscated join idiom.
- `"MicroStrategy object IDs"` → `"real platform object IDs"`: Neutral improvement.
- Phase4b negative few-shot: `iOS` → `mobile app` example is semantically equivalent for teaching bare-token rejection.
- `xmindmarkConverter.mjs:25`: `PRESERVED_TABLE_SECTIONS` updated from `'test personal views'` to `'test saved views'`, consistent with the renamed section heading in the prompt. Test at xmindmarkConverter.test.mjs:74 covers this.

Snapshot diff confirms 13 changed lines in the snapshot, all matching the source changes exactly. No drift.

### 5. `summarizeAudit` Backward Compat — PASS

Default `options.overriddenByReview = 0` via `Number(options.overriddenByReview || 0)`. Existing callers in item 004 tests pass no `overriddenByReview` option and get 0. Test `summarizeAudit.overridden.test.mjs:18` explicitly covers the omitted-option case. `applyXfAudit` at `xfAuditTransformer.mjs:161` calls `summarizeAudit(auditJson, { wallClockMs: 0, driftCount: drift })` without `overriddenByReview`, giving 0 — old behavior preserved.

### 6. `VERDICT_ENUM` Extension — PASS

`VERDICT_ENUM` at `xfAuditTransformer.mjs:16` now includes `'OVERRIDDEN_BY_REVIEW'`. `validateAuditShape` at line 53 checks `!VERDICT_ENUM.has(v.verdict)` and pushes an error if invalid. The new value is recognized as valid, so a post-reconciliation audit (with OVERRIDDEN_BY_REVIEW verdicts) will pass shape validation when re-processed. Old invalid verdicts are still rejected. Correct.

### 7. Hook Wiring (`runPhase.mjs:1062-1067`) — PASS

```js
try {
  await runPhase5bReconciliation(featureId, runDir, { draftPath, state })
} catch (err) {
  console.warn(`[phase5b-reconcile] non-fatal error: ${err && err.message ? err.message : err}; proceeding with un-reconciled draft.`)
}
```

The `try/catch` swallows and logs via `console.warn` (not `console.error`, but visible in logs). The 5b main validation path is not blocked. After the catch block, `updateLatestDraftMetadata` at line 1072 uses `state.task.latest_draft_path || draftPath`, so if reconciliation failed before updating `latest_draft_path`, the original draft is preserved. This is the correct graceful-degrade behavior.

### 8. FP Style — PASS

`xfReconciliation.mjs`: pure (175 LOC, no fs, no env, no time reads). `runPhase5bReconciliation.mjs`: thin I/O at edges (142 LOC). `renderXfAuditTable.mjs`: pure (43 LOC). `xfAuditTransformer.mjs`: pure (185 LOC, pre-existing). All new pure modules use spread (`{ ...verdict, ... }`) for updates; no mutation.

### 9. Module Size — PASS

All new modules within 200 LOC: xfReconciliation (175), runPhase5bReconciliation (142), renderXfAuditTable (43), xfAuditTransformer (185).

### 10. Test Discipline — PASS

All I/O tests (`xfAuditFeedbackEmitter`, `runPhase5bReconciliation.integration`, `runPhase5bReconciliation.disabled`, `runPhase5bReconciliation.noAudit`) use `mkdtempSync` + cleanup. No mocks of the module under test. The three integration tests that write env vars restore them in `afterEach`. `promptBuilders.test.mjs` updated with the two documented assertion changes for generic language.

### 11. Item 004 Invariants — PASS

Confirmed via existing tests (not touched): default-OFF no-op (`FQPO_XF_AUDIT_ENABLED` unset → `isXfAuditEnabled` returns false), empty-reservoir "Patterns evaluated: 0" path in `renderAuditTable`, `--no-xf-audit` CLI override tested in `run.noXfAudit.test.mjs`.

### 12. No Drift Outside Scope — PASS

No changes to strategy-knowledge, agent files, or defects-analysis. Changes confined to QPO and gap-miner skill files plus docs.

---

## Nits (non-blocking)

**Nit 1** (`xfReconciliation.mjs:130-131`): `HINT_BULLET_RE` uses `[a-z0-9_]+` for the pattern_id capture group, which correctly matches the `xf_*` naming convention. However, if a reviewer accidentally uses an uppercase letter in the delta bullet (e.g., `[XF-Foo]`), the hint is silently dropped rather than raising a parse warning. Not a bug (pattern IDs are always lowercase by convention), but a comment noting the case-sensitivity constraint would help future maintainers.

**Nit 2** (`runPhase5bReconciliation.mjs:72`): The `reconciledDraftContent` assignment uses optional chaining `transformed.appendsToDraft?.[0]?.content || mergedDraftMarkdown`. The fallback to `mergedDraftMarkdown` means if `applyXfAudit` returns an empty `appendsToDraft`, the reconciled draft is written as the original un-modified draft. This is a reasonable defensive fallback, but a `console.warn` on the fallback path would make silent "no-op fallback" visible in logs. Not a latent bug because `applyXfAudit` always returns `appendsToDraft` when validation passes.

**Nit 3** (docs): `005-spec.md` AC-SUMMARY-4 asserts `applied + already_covered + overridden_by_review + skipped == reservoir_size`. The test in `summarizeAudit.overridden.test.mjs:40` verifies this only for the 4-verdict test fixture. It would be slightly more robust if the integration test also verified the sum, but the logic is correct by construction (all verdict types covered) and the existing test suffices.

---

## Files Reviewed

- `/Users/xuyin/Documents/Repository/qa-skills/skills/qa-plan-orchestrator/scripts/lib/xfReconciliation.mjs` (175 LOC)
- `/Users/xuyin/Documents/Repository/qa-skills/skills/qa-plan-orchestrator/scripts/lib/runPhase5bReconciliation.mjs` (142 LOC)
- `/Users/xuyin/Documents/Repository/qa-skills/skills/qa-plan-gap-miner/scripts/lib/forbiddenTokenScanner.mjs`
- `/Users/xuyin/Documents/Repository/qa-skills/skills/qa-plan-orchestrator/scripts/lib/xfAuditTransformer.mjs` (185 LOC)
- `/Users/xuyin/Documents/Repository/qa-skills/skills/qa-plan-orchestrator/scripts/lib/renderXfAuditTable.mjs` (43 LOC)
- `/Users/xuyin/Documents/Repository/qa-skills/skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs` (postValidatePhase5b hook, lines 1021-1077)
- `/Users/xuyin/Documents/Repository/qa-skills/skills/qa-plan-orchestrator/scripts/lib/phaseDescriptions/phase4a.mjs`
- `/Users/xuyin/Documents/Repository/qa-skills/skills/qa-plan-orchestrator/scripts/lib/phaseDescriptions/phase4b.mjs`
- `/Users/xuyin/Documents/Repository/qa-skills/skills/qa-plan-orchestrator/scripts/lib/qaPlanValidators.mjs` (top section)
- `/Users/xuyin/Documents/Repository/qa-skills/skills/qa-plan-orchestrator/scripts/lib/xmindmarkConverter.mjs` (PRESERVED_TABLE_SECTIONS)
- All 16 new test files
- Snapshot diff (26 lines changed, all matching source)

---

*Reviewed: 2026-05-21*
*Branch: claude/xf-augmentation-005*
*Base: autodev/xf-augmentation-feature*
*Test result: 433 files / 4139 tests passed, 0 failures*
