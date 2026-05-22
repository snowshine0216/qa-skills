# Item 005 spec — Post-Phase-5b reconciliation pass + `xf_audit_feedback.jsonl` emission + QPO `noFeatureCoupling.test.mjs` forbidden-tokens guard

**Date:** 2026-05-21
**Backlog item:** 005 of 5 (final). See [MASTER-SPEC](../MASTER-SPEC.md), [MASTER-PLAN](../MASTER-PLAN.md).
**Source spec:** [§6.5 Post-Phase-5b reconciliation (new step)](../../superpowers/specs/2026-05-21-qa-plan-cross-functional-augmentation-design.md#65-phase-45-post-subagent-transformation), [§6.7 row "Reviewer disagrees with audit decisions"](../../superpowers/specs/2026-05-21-qa-plan-cross-functional-augmentation-design.md#67-failure-modes-and-guards), [§6.8 Telemetry (`overridden_by_review` field)](../../superpowers/specs/2026-05-21-qa-plan-cross-functional-augmentation-design.md#68-telemetry), [§5.5 Phase 2 transformer (gap-miner reads the jsonl)](../../superpowers/specs/2026-05-21-qa-plan-cross-functional-augmentation-design.md#55-phase-2-transformer), [§9 Acceptance criteria (QPO forbidden-tokens guard)](../../superpowers/specs/2026-05-21-qa-plan-cross-functional-augmentation-design.md#9-acceptance-criteria-for-the-closed-loop), [§7.1 Stage A row "Post-Phase-5b reconciliation pass + `xf_audit_feedback.jsonl` emission"](../../superpowers/specs/2026-05-21-qa-plan-cross-functional-augmentation-design.md#71-stage-a--build-the-tools), [§7.1 Stage A row "`noFeatureCoupling.test.mjs` + `forbidden-tokens.txt` per skill (gap-miner + QPO)"](../../superpowers/specs/2026-05-21-qa-plan-cross-functional-augmentation-design.md#71-stage-a--build-the-tools), [§8.1 row "Phase 5b interaction with injections"](../../superpowers/specs/2026-05-21-qa-plan-cross-functional-augmentation-design.md#81-decisions-made-during-grilling-beyond-the-original-five-open-questions), [§8.1 row "Forbidden-tokens guard"](../../superpowers/specs/2026-05-21-qa-plan-cross-functional-augmentation-design.md#81-decisions-made-during-grilling-beyond-the-original-five-open-questions).
**ADRs:** [ADR-0004 — Reviewer dissent feedback loop](../../adr/0004-xf-article-lifecycle-and-dissent-feedback.md) (the "After 5b, the post-transformer reconciles the audit table by re-counting `[XF-<pattern_id>]` tags … Every reconciliation event appends to `output/qa-plan-orchestrator/<KEY>/xf_audit_feedback.jsonl`" clause — implemented here).
**Status:** spec — ready for plan authoring.
**Predecessor / successor:** depends on item 004 (the `xf_audit.json` shape, `xfAuditTransformer.mjs:summarizeAudit`, `xf_audit_summary.json` artifact, `runPhase4_5.mjs`, `runPhase.mjs:phase5b` branch). Item 003 contributed the gap-miner-side `noFeatureCoupling.test.mjs` + `forbidden-tokens.txt`; this item mirrors that pattern under `skills/qa-plan-orchestrator/`. Final item — no successor. Stage B/C/D are operator activities, not autodev items.

---

## 1. Goal

Close the closed loop. After this item lands:

- **Reconciliation pass:** After QPO Phase 5b completes (the human-driven refactor that may delete or mutate `[XF-<pattern_id>]`-tagged scenarios), a new pure-and-thin-IO step re-reads the merged plan, re-counts `[XF-<pattern_id>]` tags per pattern, and — for any pattern whose injected scenarios were ALL removed by 5b AND whose original verdict in `xf_audit.json` was `APPLIED` — flips that pattern's audit-table row to verdict `OVERRIDDEN_BY_REVIEW`. The audit-table row's scenario count is recomputed (`Applied 5` → `Applied 3` if 5b removed 2 of 5). The plan's `## Cross-Functional Coverage Audit` section is re-rendered with the reconciled verdicts.
- **`xf_audit_feedback.jsonl` emission:** For each pattern flipped to `OVERRIDDEN_BY_REVIEW`, one JSON-line row is appended to `output/qa-plan-orchestrator/<KEY>/xf_audit_feedback.jsonl` with `{ pattern_id, original_verdict, post_review_verdict, reviewer_note }`. The file is append-only across runs (per-feature, since the path is keyed by `<KEY>`); future gap-miner Phase 2 transformer runs aggregate chronic dissent from these files across features (item 003 §5.5 surface, already wired to glob for these files and report `_(no dissent data found)_` when absent).
- **`xf_audit_summary.overridden_by_review` populated:** Item 004's `summarizeAudit` hard-codes `overridden_by_review: 0`. Item 005 extends `summarizeAudit` to accept an optional `overriddenByReview` in `options` (default `0`, preserving backward compatibility with item 004's callers), and the reconciliation pass passes the real count.
- **QPO forbidden-tokens guard:** A new `skills/qa-plan-orchestrator/scripts/test/noFeatureCoupling.test.mjs` + `scripts/test/forbidden-tokens.txt` mirror the item 003 pattern. The guard greps `skills/qa-plan-orchestrator/scripts/lib/**/*.{mjs,sh}` (recursive) against the seed list and fails CI on any match. Scope **excludes** `scripts/test/`, `scripts/fixtures/`, `benchmarks/`, `.github/agents/`, `.claude/agents/`, `SKILL.md`, and `references/`. Pre-existing seed-list violations in QPO `scripts/lib/` (notably `ios` as a substring of `scenarios` — see Open Questions §6 and the pre-grep findings in §3 of this spec) MUST be addressed by the impl agent so the guard ships green from day 1, mirroring item 003 AC-GUARD-4's discipline.

The reconciliation pass and the guard are independent surfaces in this item. The reconciliation pass shares the per-feature `run.json`/`xf_audit_summary.json` shape established by item 004; the guard shares the seed list with item 003 (both files commit the **same** byte-identical `forbidden-tokens.txt`).

This is the final item of the XF-augmentation backlog. After this lands, Stage A is complete. Stage B (human-driven article promotion), Stage C (end-to-end real-feature validation), and Stage D (default-on flip + runbook) are **out of scope** here.

---

## 2. Acceptance criteria

Each criterion is testable by a grep, a unit test, an integration test using `mkdtempSync` real temp dirs, or a subprocess-smoke test. Source spec / ADR citation is parenthesized.

### Reconciliation pass (AC-REC-*)

1. **AC-REC-1 (module placement):** A new pure module `skills/qa-plan-orchestrator/scripts/lib/xfReconciliation.mjs` exports the pure planner — `reconcileXfAudit({ priorAuditJson, mergedDraftMarkdown, removedInjectionsHints, now })` returning `{ reconciledAuditJson, overriddenPatterns: [{ pattern_id, original_verdict, post_review_verdict, reviewer_note }, ...], summaryDelta: { overridden_by_review: N }, errors: [] }`. Pure: no fs, no env, no time read (the `now` parameter, when supplied, is used only as a stamp in error messages — not in output JSON). The fs caller (the thin `runPhase5bReconciliation.mjs` orchestrator — AC-WIRE-1) executes the writes. (CLAUDE.md FP "Separate pure logic from effects".)
2. **AC-REC-2 (tag-counting helper):** The module exports a pure helper `countInlineTags(mergedDraftMarkdown, patternIds)` returning `Map<pattern_id, count>`. Logic: for each `pattern_id` in the input array, count the case-sensitive substring occurrences of `[XF-<pattern_id>]` in the merged draft markdown. The count includes tags inside audit-table rows (which were already present in the Phase 4.5 output) — the helper does NOT attempt to distinguish in-table from in-body tags; instead, AC-REC-3 handles the audit-table-exclusion logic explicitly. Pure: no fs. (§6.5 step 1 from item 004 AC-TRANSFORM-6 — same XF-tag well-formedness — extended to counting; ADR-0004 "re-counting `[XF-<pattern_id>]` tags in the merged plan".)
3. **AC-REC-3 (audit-table-row tag exclusion):** When counting tags per pattern, the reconciliation MUST exclude tags that appear inside the `## Cross-Functional Coverage Audit` section itself (otherwise every pattern's row in the Applied table would count as one "remaining tag"). Logic: split the merged draft at the literal heading `## Cross-Functional Coverage Audit` (the section item 004's `renderAuditTable` writes); count tags only in the pre-audit-section body. If the heading is absent (defensive — should not happen post-Phase-4.5), count the entire draft. Verifiable by a unit test that constructs a synthetic merged-draft with one `[XF-foo]` in the body and one in the audit-table row; assertion: count for `foo` is `1`, not `2`. (§6.5 Post-Phase-5b reconciliation "re-counts `[XF-<pattern_id>]` tags per pattern" — the count is conceptually over the *injected scenarios*, not the audit table itself; ADR-0004 reaffirms.)
4. **AC-REC-4 (verdict-flip rule):** For each verdict in `priorAuditJson.verdicts`:
    - If the verdict's `verdict === "APPLIED"` AND its `target_category !== "cross-cut AC"` AND the tag count (per AC-REC-2 + AC-REC-3) for its `pattern_id` is `0`, the reconciled verdict's `verdict` flips to `"OVERRIDDEN_BY_REVIEW"`, its `reason` is set to the resolved reviewer note (AC-REC-5), and the pattern appears in the returned `overriddenPatterns` array.
    - If the verdict's `target_category === "cross-cut AC"` (which adds `cross_cut_attachments` bullets, not stand-alone scenarios), the reconciliation **does not flip** to `OVERRIDDEN_BY_REVIEW` based on tag count alone — counting bullets in body markdown is a separate concern out of scope for item 005; the verdict stays `APPLIED` and the cross-cut bullet count is left to a future enhancement. Reviewer-driven removal of cross-cut bullets is a known coverage gap surfaced in Open Questions §6.
    - If the verdict's `verdict` was `ALREADY_COVERED` or `SKIPPED`, the verdict is preserved verbatim — these patterns have no injected scenarios that 5b could remove.
    - All other verdict fields are preserved byte-identically (`pattern_id`, `target_category`, `reasoning`, `placeholders_filled`, `cross_cut_attachments`, `already_covered_at`). The `scenarios` array on a flipped verdict is REPLACED with an empty array `[]` (consistent with the "all injected scenarios were removed" semantics). (§6.5 "For any pattern whose injected scenarios were ALL removed by 5b, flips the audit-table verdict to **`OVERRIDDEN_BY_REVIEW`**"; ADR-0004.)
5. **AC-REC-5 (reviewer-note resolution):** The `reviewer_note` for a flipped pattern is resolved in priority order:
    - **(i)** If `removedInjectionsHints` (a parsed parameter — see AC-REC-9) contains an entry for the `pattern_id` with a non-empty `reason` field, use that reason verbatim.
    - **(ii)** Otherwise, set `reviewer_note` to the literal string `"no reason given"`.
    The default `"no reason given"` (path ii) is the expected runtime path in Stage A because Phase 5b's existing checkpoint-delta agent does NOT currently emit a structured `removed_xf_injections` block (verified by `grep -rn "removed_xf_injections" skills/qa-plan-orchestrator/` returning zero hits as of pre-item-005 baseline — see Open Questions §1). The reconciliation tolerates absence gracefully. (§6.5 "with the reviewer's reason (sourced from the 5b refactor's `removed_xf_injections: [...]` block) or `\"no reason given\"` if 5b omitted one"; defensive null-tolerance per CLAUDE.md FP "Separate pure logic from effects" — failures surface as data, not exceptions.)
6. **AC-REC-6 (scenario-count update on reconciled verdicts):** When a verdict is preserved as `APPLIED` (not flipped) but some — not all — of its injected scenarios were removed by 5b (e.g., original count 5, tag count after 5b = 3), the reconciled verdict's `scenarios` array is REWRITTEN to contain only the entries whose `title` substring still appears in the merged draft body (excluding the audit-table-row range per AC-REC-3). Logic: for each `s` in `priorAuditJson.verdicts[i].scenarios`, retain it iff `mergedDraftBody.includes(s.title)` is true. The reconciled `verdicts[i].scenarios.length` reflects the actual surviving count. The audit-table row's "Scenarios added" column (via item 004's `renderAuditTable`) will then render the new shorter count automatically — no additional work in `renderAuditTable`. Verifiable by unit test: synthetic prior verdict with `scenarios: [{title:"A"}, {title:"B"}, {title:"C"}]`, merged draft contains `"A"` and `"C"` but not `"B"` ⇒ reconciled verdict carries `[{title:"A"}, {title:"C"}]` and the table shows `2`. (§6.5 "Updates per-pattern scenario counts (`Applied 5` → `Applied 3` if 5b removed 2)"; ADR-0004.)
7. **AC-REC-7 (audit-section re-render):** The pure planner returns `reconciledAuditJson` (the new `xf_audit.json` shape). The thin I/O orchestrator (AC-WIRE-1) then composes item 004's existing `applyXfAudit({ auditJson: reconciledAuditJson, reservoir, draftMarkdown: mergedDraftMarkdown, priorAuditJson, now })` to re-render the `## Cross-Functional Coverage Audit` section in-place. **Reuse, not re-implement:** item 004's `applyXfAudit` is already idempotent (AC-TRANSFORM-13: detects existing `## Cross-Functional Coverage Audit` section and **replaces** it). The reconciliation pass leverages that idempotency to swap in the reconciled verdicts without re-injecting scenarios (which were already injected at Phase 4.5 and possibly mutated/removed by 5b — re-injecting would undo 5b's work). (§6.5 "Updates per-pattern scenario counts" + "the audit-table verdict to **`OVERRIDDEN_BY_REVIEW`**"; item 004 AC-TRANSFORM-13 idempotency invariant.)
8. **AC-REC-8 (renderAuditTable Overridden-By-Review handling):** Item 004's `renderAuditTable` (in `xfAuditTransformer.mjs` — read-only from item 004's perspective, but extended here) MUST recognize the new `verdict === "OVERRIDDEN_BY_REVIEW"` value and render those rows under a new fourth table-section in the audit:
    ```markdown
    ### Overridden by review (5b removed the injected scenarios)
    | Pattern | Original verdict | Reviewer note |
    | --- | --- | --- |
    | <a id="xf-<pattern_id>"></a>[XF-<pattern_id>] | APPLIED | <reviewer_note> |
    ```
    The section appears between `### Already covered` and `### Skipped` (in that order: Applied, Already covered, Overridden by review, Skipped). When zero patterns are overridden (Phase 4.5 fresh output before any 5b reconciliation has run), the section is suppressed entirely — `renderAuditTable` must continue to omit the section header to keep the Phase 4.5 first-write output byte-identical with the item 004 baseline (AC-X-3 backward-compat). The opener paragraph counter is also updated to `"<applied> applied, <already_covered> already covered, <overridden> overridden by review, <skipped> skipped."` only when `<overridden> > 0`; otherwise the prior `"<applied> applied, <already_covered> already covered, <skipped> skipped."` text is preserved verbatim. (§6.5 "the audit-table verdict to **`OVERRIDDEN_BY_REVIEW`**"; item 004 AC-TRANSFORM-9.)
9. **AC-REC-9 (`removedInjectionsHints` parser — optional, defensive):** A pure helper `parseRemovedInjectionsHints(checkpointDeltaMarkdown)` returns `Array<{ pattern_id, reason }>` extracted from a `## Removed XF Injections` (or `### Removed XF Injections`) section in the Phase 5b checkpoint-delta artifact, when present. Parser behavior:
    - Locate the first occurrence of a heading matching `/^#{2,3}\s+Removed XF Injections\s*$/m`.
    - Capture body until the next same-or-higher-level heading or EOF.
    - Each list bullet matching `/^[-*]\s+\[XF-([a-z0-9_]+)\](?:\s*[—:-]\s*(.+))?$/` contributes one `{ pattern_id, reason }` entry (reason is the captured trailing string after the dash/colon, or `null` if absent).
    - If the section is absent OR the file is unreadable, returns `[]` (no hints — the runtime path falls to "no reason given" per AC-REC-5(ii)).
    Pure: no fs (the file read happens at the I/O edge in `runPhase5bReconciliation.mjs`); the helper takes the markdown string. The "no reason given" path is the expected default in Stage A; the hint parser is forward-compatible for when Phase 5b's agent is taught to emit the structured block. (§6.5 "sourced from the 5b refactor's `removed_xf_injections: [...]` block" — the heading-and-bullet format is the structured-markdown analog of the YAML/JSON block the source spec sketches; the YAML form is an alternative — see Open Questions §1.)
10. **AC-REC-10 (idempotent re-runs):** Calling `reconcileXfAudit` twice with identical inputs (`priorAuditJson`, `mergedDraftMarkdown`, `removedInjectionsHints`, `now`) returns objects whose `JSON.stringify(...)` outputs are byte-identical. Furthermore, calling reconciliation a second time on a draft that already reflects the first reconciliation (i.e., `mergedDraftMarkdown` is the post-first-reconciliation output) is a no-op: the second call's `overriddenPatterns` is empty (all already-overridden patterns have empty scenarios and stayed at zero tags), and the `reconciledAuditJson` is byte-identical to the first call's output. Item 004's `applyXfAudit` idempotency (AC-TRANSFORM-13) propagates through to the second-pass audit-section render. (CLAUDE.md FP "Immutability" + "Determinism".)
11. **AC-REC-11 (no-op when audit was empty):** When `priorAuditJson.verdicts.length === 0` (the empty-reservoir Stage A day-0 path — item 004 AC-EMPTY-1), `reconcileXfAudit` returns `{ reconciledAuditJson: priorAuditJson, overriddenPatterns: [], summaryDelta: { overridden_by_review: 0 }, errors: [] }`. No state changes; the audit table continues to render `Patterns evaluated: 0`. (Item 004 AC-EMPTY-1; §6.7 "Empty reservoir (day 0)".)
12. **AC-REC-12 (no-op when xf_audit.json absent):** When the Phase 4.5 `xf_audit.json` artifact does not exist in the run dir (the operator ran QPO with `FQPO_XF_AUDIT_ENABLED=false`, the Stage A default — item 004 AC-ENV-5), the reconciliation pass is a strict no-op: it logs `[phase5b-reconcile] no xf_audit.json (Phase 4.5 was disabled or unrun); skipping reconciliation`, writes nothing, and returns cleanly. The Phase 5b post-validation that PRECEDES the reconciliation continues to run unchanged. (Item 004 AC-ENV-5 backward-compat invariant extended; MASTER-SPEC Acceptance criterion #3.)

### `xf_audit_feedback.jsonl` emission (AC-FEEDBACK-*)

13. **AC-FEEDBACK-1 (file path):** The jsonl is at `output/qa-plan-orchestrator/<KEY>/xf_audit_feedback.jsonl` — where `<KEY>` is the feature key (e.g., `BCDA-9155`) and the directory is the same as `runDir` used by item 004's `runPhase4_5`. Reconciliation writes via append mode (`fs.promises.appendFile`); the file is created if absent. (§6.5 "Appends one row per overridden pattern to `output/qa-plan-orchestrator/<KEY>/xf_audit_feedback.jsonl`".)
14. **AC-FEEDBACK-2 (row shape):** Each appended row is a single JSON object on one line (no embedded newlines in field values; JSON.stringify default behavior on non-newline strings) followed by a `\n`. Shape exactly mirrors §6.5:
    ```jsonc
    {"pattern_id":"xf_lifecycle_reentry_after_state_change","original_verdict":"APPLIED","post_review_verdict":"OVERRIDDEN_BY_REVIEW","reviewer_note":"feature has no shortcut surface; auditor misclassified"}
    ```
    Required fields (in order, for byte-stable serialization): `pattern_id`, `original_verdict`, `post_review_verdict`, `reviewer_note`. NO additional fields. The serializer uses `JSON.stringify({pattern_id, original_verdict, post_review_verdict, reviewer_note})` with object-literal property order (Node guarantees insertion order for string keys per ES2015+). Verifiable by a unit test that captures the serialized line and asserts byte-identity against an expected fixture. (§6.5 jsonl shape.)
15. **AC-FEEDBACK-3 (append-only, multi-run safe):** Calling the reconciliation pass twice on the same feature run (e.g., the operator re-runs `phase5b` after editing) MUST NOT duplicate rows. Logic: before appending, the writer reads the existing jsonl (if present), parses each line as JSON, builds a `Set<pattern_id>` of patterns already emitted in this feature's history, and skips any new row whose `pattern_id` is already in that set. This per-feature dedup is a defensive guard; the `original_verdict` and `post_review_verdict` columns are stable across re-runs (a pattern that overrode on the first 5b can only stay overridden on a re-run — verdicts never un-override unless the auditor itself is re-run and re-flips the verdict, in which case `original_verdict` differs and dedup correctly treats it as a separate row… but per AC-REC-12 the reconciliation requires `xf_audit.json` to be present, and re-running Phase 4.5 over-writes that file, so the dedup boundary remains per-`pattern_id` in this feature's jsonl). (§6.5 "Appends one row per overridden pattern" — the spec is silent on dedup; AC-FEEDBACK-3 adds the defensive guard.)
16. **AC-FEEDBACK-4 (zero-override no-op):** When `overriddenPatterns.length === 0` (the common case where 5b accepted all injected scenarios), the jsonl is NOT created and NOT touched. An existing jsonl from a prior run is left untouched (append-only invariant). Verifiable by an integration test: pre-state has an empty `output/qa-plan-orchestrator/<KEY>/` dir; reconciliation runs with zero overrides; post-state still has no `xf_audit_feedback.jsonl`. (§6.5 emission is conditional on overrides existing.)
17. **AC-FEEDBACK-5 (cross-feature aggregation surface):** Item 003's `qa-plan-gap-miner` Phase 2 transformer already globs `output/qa-plan-orchestrator/*/xf_audit_feedback.jsonl` for cross-feature dissent aggregation (per item 003 AC-P2-7). Item 005 emits the files this consumer expects. **No changes to item 003's code are required** — the consumer is already wired. Verifiable by a quick `grep -n "xf_audit_feedback" skills/qa-plan-gap-miner/scripts/lib/` returning at least one hit (item 003 implementation). (§5.5 "The transformer also reads any `output/qa-plan-orchestrator/<KEY>/xf_audit_feedback.jsonl` files across features … and aggregates patterns with chronic `OVERRIDDEN_BY_REVIEW` verdicts".)

### `summarizeAudit` extension + `xf_audit_summary` update (AC-SUMMARY-*)

18. **AC-SUMMARY-1 (chosen approach — option (b) extend `summarizeAudit`):** `skills/qa-plan-orchestrator/scripts/lib/xfAuditTransformer.mjs:summarizeAudit` is extended to accept an optional `overriddenByReview` in `options`, default `0`. After this item:
    ```js
    export function summarizeAudit(auditJson, options = {}) {
      // ...
      return {
        // ... existing fields ...
        overridden_by_review: Number(options.overriddenByReview || 0),  // CHANGED: was hard-coded 0
        // ... remaining fields ...
      }
    }
    ```
    Rationale for option (b) over option (a) (the alternative was: the reconciliation builds a fresh `xf_audit_summary` object from scratch without changing `summarizeAudit`):
    - The single existing callsite (`runPhase4_5.mjs` lines 120 + 151) already passes `options`; adding one optional field is a non-breaking signature extension.
    - The "Approach (a) — reconciliation builds a fresh summary" alternative would duplicate the derivation logic for `applied`/`already_covered`/`skipped`/`scenarios_injected`/`cross_cut_bullets_attached` in two places (the original Phase 4.5 path and the reconciliation path), violating CLAUDE.md "Composition — Build complex behavior from small, composable functions" + the FP DRY principle.
    - Backward compatibility: existing callers that omit `options.overriddenByReview` continue to get `0` (the item 004 behavior). No existing test breaks. (§6.8 "`overridden_by_review`: 0 // populated after Phase 5b reconciliation"; CLAUDE.md FP "Composition".)
19. **AC-SUMMARY-2 (callsite update — runPhase4_5.mjs is read-only):** The two existing `summarizeAudit` callsites in `runPhase4_5.mjs` (lines 120 and 151) are **not modified** by item 005 — they continue to call `summarizeAudit(auditJson, { wallClockMs, driftCount })` without `overriddenByReview`, which defaults to `0`. The reconciliation pass introduces a **new** callsite in `runPhase5bReconciliation.mjs` that passes the resolved override count. This preserves the Phase 4.5 first-write semantics (`xf_audit_summary.json.overridden_by_review === 0` at end of Phase 4.5, exactly as item 004 ships); the reconciliation pass overwrites `xf_audit_summary.json` after Phase 5b completes if any overrides occurred. (Item 004 AC-X-6 "no edits to other items' code" symmetric — item 005 adds; does not edit item 004's `runPhase4_5.mjs`.)
20. **AC-SUMMARY-3 (xf_audit_summary.json re-write):** After reconciliation, the thin I/O orchestrator writes the **complete** new `xf_audit_summary` object to `<runDir>/xf_audit_summary.json` (overwriting the Phase 4.5 first-write). The `applied`/`already_covered`/`skipped`/`scenarios_injected`/`cross_cut_bullets_attached` counters are re-derived from the **reconciled** `xf_audit.json` (which carries the flipped verdicts) via `summarizeAudit(reconciledAuditJson, { wallClockMs: prior_wallClockMs, driftCount: prior_driftCount, overriddenByReview: overriddenPatterns.length })`. The `wall_clock_ms` and `verdict_drift_count` fields are PRESERVED from the prior summary (they are Phase 4.5 metrics, not reconciliation metrics — reconciliation is fast and does not invoke an LLM); the reconciliation reads them from the existing summary file and passes them through. When the prior summary is unreadable or absent (defensive), they default to `0`. (§6.8 schema; AC-REC-12 no-op on missing summary cascades.)
21. **AC-SUMMARY-4 (counter semantics after reconciliation):** After reconciliation, `applied` = count of verdicts with `verdict === "APPLIED"` in the RECONCILED audit (i.e., the count drops by the override count); `overridden_by_review` = count of `OVERRIDDEN_BY_REVIEW` verdicts; `applied + already_covered + overridden_by_review + skipped === reservoir_size`. Invariant verifiable by unit test on `summarizeAudit(reconciledAuditJson, { overriddenByReview: N })`. (§6.8 telemetry invariant — derivable; item 004 AC-TEL-3 extended.)

### Lifecycle wiring (AC-WIRE-*)

22. **AC-WIRE-1 (new orchestrator module):** A new thin I/O module `skills/qa-plan-orchestrator/scripts/lib/runPhase5bReconciliation.mjs` exports `runPhase5bReconciliation(featureId, runDir)`. It does:
    - Read `<runDir>/xf_audit.json`. If absent ⇒ log skip, return (AC-REC-12).
    - Read the merged Phase 5b draft via `resolveDraftPath(state.task, runDir, 'phase5b')` (the existing helper used by `postValidatePhase5b` at `runPhase.mjs:1021`).
    - Optionally read `<runDir>/context/checkpoint_delta_<featureId>.md` and call `parseRemovedInjectionsHints` for the hints (AC-REC-9).
    - Call `reconcileXfAudit({ priorAuditJson, mergedDraftMarkdown, removedInjectionsHints, now })`.
    - If `reconciliation.overriddenPatterns.length === 0` ⇒ no further work; log `[phase5b-reconcile] 0 patterns overridden by review; no changes`; return.
    - Otherwise:
      - Re-render the audit section by calling `applyXfAudit({ auditJson: reconciledAuditJson, reservoir, draftMarkdown: mergedDraftMarkdown, priorAuditJson, now })` and write the result to a new draft at `<runDir>/drafts/qa_plan_phase5b_r<N>_reconciled.md` (sibling to the existing `qa_plan_phase5b_r<N>.md`) — see AC-WIRE-3 for whether to overwrite or sibling.
      - Overwrite `<runDir>/xf_audit.json` with `reconciledAuditJson`.
      - Overwrite `<runDir>/xf_audit_summary.json` with the updated summary (AC-SUMMARY-3).
      - Append rows to `output/qa-plan-orchestrator/<KEY>/xf_audit_feedback.jsonl` for each `overriddenPatterns` entry (AC-FEEDBACK-1..3).
      - Log `[phase5b-reconcile] <N> patterns overridden by review; appended to xf_audit_feedback.jsonl`.
    - Use the runtime gate from item 004 (`isXfAuditEnabled(process.env) && !isXfAuditDisabledByCli(process.env)`) as a fast-path skip: if false, log `[phase5b-reconcile] FQPO_XF_AUDIT_ENABLED is false; skipping` and return without reading any files. (Item 004 AC-ENV-5 symmetry.)
    Side effects isolated here; the pure `reconcileXfAudit` does no I/O. (CLAUDE.md FP "Separate pure logic from effects"; item 004 `runPhase4_5.mjs` structural mirror.)
23. **AC-WIRE-2 (where to read the merged Phase 5b draft):** The merged plan path comes from `resolveDraftPath(state.task, runDir, 'phase5b')` — the same helper `postValidatePhase5b` uses at `runPhase.mjs:1021`. **Critical:** do NOT hard-code the filename pattern (`qa_plan_phase5b_r<N>.md`) — always go through `resolveDraftPath` so the convention stays consistent with Phase 5b's actual output (the round number is tracked by `state.task.phase5b_round`, which the helper resolves correctly). (Item 004 OQ-1 same discipline applied here.)
24. **AC-WIRE-3 (reconciled-draft sibling vs overwrite):** The reconciliation produces a new draft file with the re-rendered `## Cross-Functional Coverage Audit` section. Two routes are AC-equivalent — plan author picks one with rationale:
    - **(i) Sibling** — write to `<runDir>/drafts/qa_plan_phase5b_r<N>_reconciled.md`. Phase 6 reads `state.task.latest_draft_path`, which the reconciliation updates. **Recommended** because it preserves the byte-exact pre-reconciliation Phase 5b output for debugging and is the conservative route.
    - **(ii) Overwrite** — write back to `qa_plan_phase5b_r<N>.md` directly. Simpler downstream but loses the pre-reconciliation snapshot.
    **Recommendation:** ship route (i) for Stage A; the snapshot is cheap and operators can grep for `_reconciled.md` to spot when reconciliation ran. Plan author updates `state.task.latest_draft_path` to the reconciled path so Phase 6 reads the reconciled draft. (No source-spec preference; AC-X-3 backward-compat is preserved either way since item 004 doesn't depend on this filename.)
25. **AC-WIRE-4 (hook point in runPhase.mjs):** `runPhase.mjs:postValidatePhase5b` (lines 1020–1068) is extended to call `runPhase5bReconciliation(featureId, runDir)` AFTER the existing post-validation completes (specifically: after the `requestFulfillment` check at line 1056–1059 and BEFORE the `state.task.current_phase = 'phase_5b_checkpoint_refactor'` write at line 1061). Calling order matters: the reconciliation may rewrite `latest_draft_path`, so it must complete before `updateLatestDraftMetadata` at line 1063 — **OR**, alternatively, the reconciliation runs after `updateLatestDraftMetadata` and updates the state itself before `saveState` at line 1066. Plan author picks one; the simpler route is to insert the call between lines 1059 and 1061, with the reconciliation taking the loaded `state` as a parameter and mutating `state.task.latest_draft_path` directly. **Critical:** the reconciliation is a non-fatal step — it MUST be guarded by a `try { ... } catch (err) { console.warn(...) }` so a reconciliation failure does NOT cause Phase 5b to fail post-validation. Failure logs but proceeds. Rationale: reconciliation is feedback-loop machinery, not coverage gating. (§6.7 row "Reviewer disagrees with audit decisions" — dissent is logged, not enforced; ADR-0004.)
26. **AC-WIRE-5 (runtime-gate symmetry):** Reconciliation honors the same env gate as Phase 4.5: when `isXfAuditEnabled(process.env) === false` OR `isXfAuditDisabledByCli(process.env) === true`, the call is a strict no-op (logs single line, no fs reads beyond what's needed to log). This means: in Stage A's default-off mode, reconciliation NEVER runs even though `postValidatePhase5b` calls it — the function returns immediately. Verifiable by integration test: `FQPO_XF_AUDIT_ENABLED=false` + a fully-populated `xf_audit.json` ⇒ no jsonl emission, no draft rewrite. (Item 004 AC-ENV-5 invariant extended to reconciliation.)
27. **AC-WIRE-6 (no `runPhaseCli` branch needed):** Reconciliation is NOT a standalone phase invokable from `run.sh` or `runPhase.mjs:runPhaseCli`. It runs implicitly at the tail of Phase 5b's post-validation. No `phase5b_reconcile` entry in `PHASE_TO_GATE`. No new `run_phase phase5b_reconcile` line in `run.sh`. This keeps the orchestrator's phase enumeration stable and avoids introducing a phase that has no LLM dispatch. (CLAUDE.md "single responsibility" — the reconciliation is a Phase 5b *follow-up*, not a phase of its own.)

### QPO forbidden-tokens guard (AC-GUARD-*)

The guard mirrors item 003's pattern exactly. Where applicable, this section cites item 003's AC-GUARD-* by number for traceability.

28. **AC-GUARD-1 (test file):** `skills/qa-plan-orchestrator/scripts/test/noFeatureCoupling.test.mjs` exists. Test asserts: for every `.mjs` and `.sh` file under `skills/qa-plan-orchestrator/scripts/lib/` (recursive — including `phaseDescriptions/` and any other subdirs), the file content (lowercased) contains zero substrings from `forbidden-tokens.txt`. First match fails the test with a clear message naming the file, line number, and matching token. The test imports the shared scanner `scanForForbiddenTokens` from `skills/qa-plan-gap-miner/scripts/lib/forbiddenTokenScanner.mjs` (item 003) — **read-only cross-skill import**, no edits to the imported module. (Mirrors item 003 AC-GUARD-1.) (§5.8 + §8.1 "Forbidden-tokens guard" + §9 acceptance criterion + MASTER-SPEC Acceptance criterion #2.)
29. **AC-GUARD-2 (seed list file):** `skills/qa-plan-orchestrator/scripts/test/forbidden-tokens.txt` exists, committed, with the **byte-identical** seed list from source spec §9 and item 003 AC-GUARD-2 (one token per line, lowercase, no trailing whitespace):
    ```
    # Seed list from source spec §9. Add tokens on PR catches. Lowercased; matched case-insensitively.
    personal view
    dark mode
    ios
    image
    dossier
    shortcut
    library mobile
    selkey
    ```
    Verifiable by `diff skills/qa-plan-orchestrator/scripts/test/forbidden-tokens.txt skills/qa-plan-gap-miner/scripts/test/forbidden-tokens.txt` returning empty (the two files MUST be byte-identical to keep the seed list a single source of truth across the two skills). Plan author MAY relocate the seed list to a shared path in a future cleanup; for Stage A both copies coexist intentionally. (Mirrors item 003 AC-GUARD-2.) (§9; §8.1 "Forbidden-tokens guard".)
30. **AC-GUARD-3 (scan glob + exclusions):** The grep glob is `scripts/lib/**/*.{mjs,sh}` (recursive — uses the shared scanner which already walks subdirs). Files OUTSIDE that glob are NOT scanned — explicitly: `scripts/test/**/*` (tests, including this guard's own test), `scripts/fixtures/**/*` (none currently, but reserved), `benchmarks/**/*` (none currently for QPO; out of scope for the guard), `.github/agents/qa-xf-auditor.agent.md`, `.claude/agents/qa-xf-auditor.agent.md`, `SKILL.md` (covered separately by an author-time grep — see AC-GUARD-7), and `references/**/*` (existing under QPO). Verifiable by adding a synthetic `scripts/test/fixtureWithToken.txt` containing `dossier` — guard still passes. (Mirrors item 003 AC-GUARD-3.) (§5.8 + §8.1 "Out of scope" rules.)
31. **AC-GUARD-4 (guard passes on a clean tree):** **The guard MUST ship green from day 1.** This is the central discipline of this AC and the most consequential difference vs item 003 — QPO's pre-item-005 `scripts/lib/` tree contains **pre-existing seed-list violations** (76 findings as of pre-item-005 baseline; see §3 "Pre-grep findings" below and §6 Open Questions row 2 for the breakdown). The impl agent MUST resolve every pre-existing violation before the guard test ships green. Acceptable resolution strategies (mirroring item 003 AC-X-1's "abbreviation" discipline + new strategies for QPO's surface):

    | Violation source | Acceptable fix |
    |---|---|
    | `ios` as substring inside `scenarios` (≈ 69 hits) | **DO NOT** rename the field `scenarios` (it's the §6.3 JSON schema field name and item 004 AC-AGENT-8 prescribes it). Instead, **refine the scanner** to support **whole-word** matching for tokens explicitly flagged in `forbidden-tokens.txt` via a sigil — see AC-GUARD-5. The seed list grows a new convention: tokens prefixed with `\b` (e.g., `\bios\b` instead of bare `ios`) match only as a whole word, leaving `scenarios` unmatched. This is the **chosen** path; it preserves item 003's substring-default behavior (which catches `SelKey` inside `mySelKeyVar`, intentional per item 003 AC-GUARD-5) AND distinguishes the rare token (`ios` as a standalone iOS reference) from its common substring (the word `scenarios`). |
    | `personal view` / `dossier` in `phaseDescriptions/phase4a.mjs` and related prompt-template files (≈ 7 hits) | **Relocate the prompt content** out of `scripts/lib/` into agent files or `references/` (which are out of the guard's scope per AC-GUARD-3), OR rephrase the prompt text to use generic terms (`saved object views`, `data objects`) and let the agent infer from feature context. Plan author confirms strategy in implementation plan. Acceptable to split into a hybrid: rephrase generic guidance in `scripts/lib/`, keep concrete domain examples in agent prompt files. |
    | Any new `[XF-<id>]`-tag literal in `xfAuditTransformer.mjs` / `renderXfAuditTable.mjs` containing a tokenized feature name | Use the slug as-supplied by the auditor (snake_case), which per item 003 AC-X-1 + ADR-0003 is domain-neutral by article-authoring discipline — no fix needed for the literal `[XF-...]` syntax. |
    (Mirrors item 003 AC-GUARD-4 + item 003 AC-X-1 "audit the lib code for seed-list collisions even on identifier names"; §9 invariant.)
32. **AC-GUARD-5 (scanner whole-word extension):** `skills/qa-plan-gap-miner/scripts/lib/forbiddenTokenScanner.mjs` (item 003) is extended to support whole-word matching for tokens prefixed with `\b` in the seed list. New behavior:
    - Tokens parsed from `forbidden-tokens.txt` are checked: if a token starts AND ends with `\b` (literal four-character sequence `\b<token>\b`), the scanner strips the sigils and matches the inner token as a whole word using `/\b<token>\b/i` regex over each line.
    - Tokens without the sigils continue to match as case-insensitive substrings (item 003 AC-GUARD-5 unchanged).
    - The seed list both skills share gains entries like `\bios\b` for the iOS reference; bare `image`, `dossier`, etc. continue as substring matches.
    Verifiable by:
    - Item 003's existing `noFeatureCoupling.guard.test.mjs` continues green (no regression on substring matching).
    - A new test case in `noFeatureCoupling.guard.test.mjs` (added by item 005 — touching item 003's test file is an explicit allowance under "cross-skill test additions") asserts `\bios\b` does NOT match `scenarios` but DOES match `iOS device` and `iOS-specific` (with `-` being a word boundary).
    Pure: the scanner remains a single function; no new dependencies. (Item 003 AC-GUARD-5 extended; §9 invariant rationale "`selkey` (a real CSS test ID) … is bound to a feature, not a generic word, so the substring approach reduces false negatives" — but `ios` is the rare counter-case where the substring approach over-matches.)
33. **AC-GUARD-6 (seed list updated to use `\bios\b`):** Both `skills/qa-plan-orchestrator/scripts/test/forbidden-tokens.txt` AND `skills/qa-plan-gap-miner/scripts/test/forbidden-tokens.txt` are updated to replace bare `ios` with `\bios\b`. The two files remain byte-identical (AC-GUARD-2). Item 003's existing guard tests continue green (no `\bios\b` regression since gap-miner's `scripts/lib/` doesn't currently use the word `scenarios` — verified by `grep -rn "scenarios" skills/qa-plan-gap-miner/scripts/lib/`; if it does, the impl agent re-runs and the substring-vs-word semantics distinguish correctly). (§9 seed list update — narrow, in-spirit refinement; not a relaxation of coverage.)
34. **AC-GUARD-7 (SKILL.md author-time check):** `skills/qa-plan-orchestrator/SKILL.md` is **NOT** auto-scanned by the guard test (per AC-GUARD-3 exclusion list, mirroring item 003 AC-GUARD-3). Authors are responsible for not introducing seed-list tokens via PR review (mirrors item 003 AC-SK-3 discipline). A one-line manual grep before PR: `grep -ciFf skills/qa-plan-orchestrator/scripts/test/forbidden-tokens.txt skills/qa-plan-orchestrator/SKILL.md` should return `0`. If it returns non-zero pre-item-005 (i.e., SKILL.md already contains domain-language strings), the impl agent rewrites those references generically. (Mirrors item 003 AC-SK-3.)
35. **AC-GUARD-8 (substring-vs-word documentation):** Both `forbidden-tokens.txt` files gain a one-line header comment documenting the `\b` sigil convention, so future PR authors understand why some tokens are wrapped and others are not. Example:
    ```
    # Seed list from source spec §9. Add tokens on PR catches. Lowercased; matched case-insensitively.
    # Tokens wrapped \btoken\b match whole words only (e.g., \bios\b matches "iOS" but not "scenarios").
    # Bare tokens match as substrings (e.g., selkey matches "mySelKeyVar").
    ```
    Verifiable by a `head -3` of either file containing the two-line convention block. (AC-GUARD-5 / AC-GUARD-6 supporting documentation; defensive for the next contributor.)

### Tests (TDD-ordered) (AC-T-*)

Tests are listed in TDD order: pure unit tests first, then integration tests using `mkdtempSync`, then subprocess smoke tests last. Each AC above maps to one or more of the tests below.

36. **AC-T-1 (reconciliation — tag counting):** `skills/qa-plan-orchestrator/scripts/test/xfReconciliation.tagCount.test.mjs` covers AC-REC-2 + AC-REC-3. Pure tests: synthetic merged-draft markdown with `[XF-foo]` appearing twice in the body and once in the audit-table row ⇒ count for `foo` is `2`. Adversarial: same pattern_id mentioned in two separate sentences ⇒ count is 2. Edge: pattern_id with underscores and digits matches only the literal slug. The body-vs-audit-table split is exercised: same draft with a synthetic `## Cross-Functional Coverage Audit` section containing `[XF-foo]` ⇒ that occurrence is excluded.
37. **AC-T-2 (reconciliation — verdict-flip rule):** `skills/qa-plan-orchestrator/scripts/test/xfReconciliation.flip.test.mjs` covers AC-REC-4. Synthetic prior audit with one APPLIED (count 0 in merged draft), one APPLIED with `target_category: "cross-cut AC"` (count 0; should NOT flip per AC-REC-4 cross-cut clause), one ALREADY_COVERED, one SKIPPED, one APPLIED with surviving tags ⇒ assert exactly one verdict flipped to `OVERRIDDEN_BY_REVIEW`; assert the surviving APPLIED's `scenarios` array is rewritten per AC-REC-6.
38. **AC-T-3 (reconciliation — reviewer-note priority):** `skills/qa-plan-orchestrator/scripts/test/xfReconciliation.reviewerNote.test.mjs` covers AC-REC-5 + AC-REC-9. Three cases: (i) `removedInjectionsHints` provides a reason for the pattern ⇒ verbatim use; (ii) hints empty ⇒ `"no reason given"`; (iii) hints provide an entry but with an empty/null reason ⇒ also `"no reason given"`. Adversarial: hints entry whose `pattern_id` doesn't match any flipped pattern ⇒ ignored (no orphan rows in jsonl).
39. **AC-T-4 (reconciliation — parser):** `skills/qa-plan-orchestrator/scripts/test/parseRemovedInjectionsHints.test.mjs` covers AC-REC-9. Synthetic checkpoint-delta markdown with a `## Removed XF Injections` section and three bullets ⇒ three `{pattern_id, reason}` entries; bullet without trailing dash-or-colon ⇒ `reason: null`. Absent section ⇒ `[]`. Both `## Removed XF Injections` and `### Removed XF Injections` heading levels parse. Section terminated by next same-or-higher-level heading.
40. **AC-T-5 (reconciliation — idempotency):** `skills/qa-plan-orchestrator/scripts/test/xfReconciliation.idempotent.test.mjs` covers AC-REC-10. Run reconciliation twice on identical inputs ⇒ byte-identical JSON. Run reconciliation a second time on the post-first-reconciliation output ⇒ no new overrides (already-overridden patterns have 0 surviving scenarios and stay flipped).
41. **AC-T-6 (reconciliation — no-op on empty audit):** `skills/qa-plan-orchestrator/scripts/test/xfReconciliation.empty.test.mjs` covers AC-REC-11 + AC-REC-12. Cases: empty `xf_audit.json` (`verdicts: []`) ⇒ zero overrides, byte-identical pass-through; absent `xf_audit.json` ⇒ thin I/O orchestrator logs skip and returns (handled by `runPhase5bReconciliation.mjs`, but the pure planner is exercised separately with empty inputs).
42. **AC-T-7 (renderAuditTable — OVERRIDDEN_BY_REVIEW row):** `skills/qa-plan-orchestrator/scripts/test/xfAuditTransformer.overridden.test.mjs` covers AC-REC-8. Synthetic audit with one APPLIED, one OVERRIDDEN_BY_REVIEW ⇒ rendered markdown contains both Applied table AND a new "### Overridden by review" section between Already covered and Skipped. Counter line reflects the override. When no OVERRIDDEN_BY_REVIEW present ⇒ section + counter clause are suppressed (item 004 backward-compat).
43. **AC-T-8 (jsonl emission — append shape):** `skills/qa-plan-orchestrator/scripts/test/xfAuditFeedbackEmitter.test.mjs` covers AC-FEEDBACK-1..3. Uses `mkdtempSync` for a fake output dir. Cases: empty input ⇒ no file written (AC-FEEDBACK-4); two override entries ⇒ two lines appended; running twice on the same input ⇒ still two lines (dedup per AC-FEEDBACK-3). Each line is a parseable JSON object with the four required fields in order.
44. **AC-T-9 (summarizeAudit signature extension):** `skills/qa-plan-orchestrator/scripts/test/summarizeAudit.overridden.test.mjs` covers AC-SUMMARY-1. Existing test pattern (from item 004 AC-T-12) is preserved; new cases: omit `overriddenByReview` ⇒ default `0`; pass `overriddenByReview: 3` ⇒ field reflects `3`; pass a non-numeric ⇒ Number-coerced (defensive). Invariant: `applied + already_covered + overridden_by_review + skipped` (where overridden is treated as a separate verdict in the reconciled audit) sums to `reservoir_size` (AC-SUMMARY-4).
45. **AC-T-10 (runPhase5bReconciliation — disabled path):** `skills/qa-plan-orchestrator/scripts/test/runPhase5bReconciliation.disabled.test.mjs` covers AC-WIRE-5. With `FQPO_XF_AUDIT_ENABLED=false`, `runPhase5bReconciliation` is a strict no-op: no file reads beyond the env check, no writes, returns cleanly. Same with `FQPO_XF_AUDIT_DISABLED_BY_CLI=true`.
46. **AC-T-11 (runPhase5bReconciliation — missing audit file):** `skills/qa-plan-orchestrator/scripts/test/runPhase5bReconciliation.noAudit.test.mjs` covers AC-REC-12. `FQPO_XF_AUDIT_ENABLED=true`, but no `xf_audit.json` in `runDir` ⇒ logs skip, returns without writes.
47. **AC-T-12 (runPhase5bReconciliation — full integration):** `skills/qa-plan-orchestrator/scripts/test/runPhase5bReconciliation.integration.test.mjs` covers AC-WIRE-1..3 + AC-FEEDBACK-1..5 end-to-end. Uses `mkdtempSync` for `runDir`. Pre-state: a synthetic `xf_audit.json` with three APPLIED verdicts (one with `target_category: "cross-cut AC"`, two with regular target categories), a synthetic `qa_plan_phase5b_r1.md` where one of the two regular-APPLIED patterns has its `[XF-foo]` tags removed and the other survives, and a synthetic `xf_audit_summary.json` from item 004 with `overridden_by_review: 0`. Run reconciliation. Assertions: (a) `xf_audit_feedback.jsonl` has one row for the removed pattern; (b) `xf_audit.json` is rewritten with that pattern flipped to `OVERRIDDEN_BY_REVIEW` and the cross-cut pattern + surviving APPLIED unchanged; (c) `xf_audit_summary.json` has `overridden_by_review: 1`; (d) a new draft `qa_plan_phase5b_r1_reconciled.md` exists with the audit table re-rendered showing the override row; (e) `state.task.latest_draft_path` updated to the new draft path.
48. **AC-T-13 (guard — exists and passes):** `skills/qa-plan-orchestrator/scripts/test/noFeatureCoupling.test.mjs` covers AC-GUARD-1..2 + AC-GUARD-4. Asserts the seed-list file exists with the §9 seed list; asserts `scanForForbiddenTokens('skills/qa-plan-orchestrator/scripts/lib', ...)` returns an empty `findings` array. **THIS TEST FAILS UNTIL AC-GUARD-4 pre-existing violations are resolved by the impl agent.** Plan author orders the implementation so violations are fixed *before* writing the guard test (TDD inverted in this special case — the guard's "green from day 1" discipline requires the cleanup to land first, then the test).
49. **AC-T-14 (guard — self-validation):** `skills/qa-plan-orchestrator/scripts/test/noFeatureCoupling.guard.test.mjs` covers AC-GUARD-3 + AC-GUARD-5 + AC-GUARD-6. Uses `mkdtempSync` and writes a synthetic lib file containing `dossier` ⇒ guard fires. Synthetic lib file containing `scenarios` AND a seed list with `\bios\b` ⇒ guard does NOT fire (whole-word match). Synthetic seed list with `\bios\b` + lib content `iOS device` ⇒ guard fires. Files outside the lib glob (test/, fixtures/, agents/, references/) ⇒ never scanned. Honors comments + blank lines in `forbidden-tokens.txt`.
50. **AC-T-15 (guard — gap-miner regression):** A new test case appended to `skills/qa-plan-gap-miner/scripts/test/noFeatureCoupling.guard.test.mjs` (item 003's file) verifies that introducing the `\bios\b` sigil convention does NOT regress item 003's existing substring-matching tests. The existing test cases continue to pass; the new test case from AC-T-14 (whole-word matching) is also covered there. (AC-GUARD-5 cross-skill regression.)
51. **AC-T-16 (vitest suite green):** All new tests pass under `npm test` from the repo root. The full `skills/qa-plan-orchestrator/` test suite remains green. The full `skills/qa-plan-gap-miner/` test suite remains green (item 003's guard tests continue to pass after the `\bios\b` extension). No pre-existing test in any other skill is modified. Verifiable by `git diff --stat skills/strategy-knowledge` returning zero edits.

### Cross-cutting (AC-X-*)

52. **AC-X-1 (no new top-level npm deps):** Zero new top-level dependencies added to the repo `package.json`. All helpers are zero-dep beyond `node:fs`, `node:path`. The cross-skill scanner import from `skills/qa-plan-gap-miner/scripts/lib/forbiddenTokenScanner.mjs` is a **read-only consumption** (modified in this item per AC-GUARD-5, but no new dependency). (CLAUDE.md "no new top-level dependencies".)
53. **AC-X-2 (FP-style + immutability):** All new modules under `skills/qa-plan-orchestrator/scripts/lib/` (`xfReconciliation.mjs`, `runPhase5bReconciliation.mjs`) follow CLAUDE.md FP rules — no `let` except for a single accumulator pattern documented in comments. `reconcileXfAudit` returns freshly-constructed objects via spread; does not mutate `priorAuditJson`. Tests assert immutability for `reconcileXfAudit` (snapshot input JSON before/after the call, assert equality), mirroring item 004 AC-X-4. The thin I/O orchestrator `runPhase5bReconciliation.mjs` MAY have a few `let` bindings for accumulator patterns (file-read results, state mutations) — same allowance as item 004's `runPhase4_5.mjs`. (CLAUDE.md FP; item 003/004 mirror.)
54. **AC-X-3 (backward compat with item 004):** With `FQPO_XF_AUDIT_ENABLED=false` (the Stage A default), Phase 5b post-validation runs exactly as it did before item 005 — reconciliation is a strict no-op (AC-WIRE-5), and `postValidatePhase5b` continues to advance state and return cleanly. With `FQPO_XF_AUDIT_ENABLED=true` AND zero `xf_audit.json` in the run dir (e.g., the audit phase ran with empty reservoir or was skipped), reconciliation is also a strict no-op (AC-REC-12). The merged draft `qa_plan_phase5b_r<N>.md` is byte-identical pre/post item-005 on a no-override path. Critically: item 004's `runPhase4_5.mjs` is **NOT modified** by item 005 — the Phase 4.5 first-write of `xf_audit.json` and `xf_audit_summary.json` stays exactly as item 004 shipped. (Item 004 AC-ENV-5 + AC-X-6 invariants extended.)
55. **AC-X-4 (file-size discipline):** Every `.mjs` file added or modified by this item stays under the CLAUDE.md soft target of **< 200 lines** after the change. Suggested approximate sizes:
    - `xfReconciliation.mjs` (new): ≤ 180 lines (the pure planner + helpers).
    - `runPhase5bReconciliation.mjs` (new): ≤ 120 lines (thin I/O orchestrator).
    - `xfAuditTransformer.mjs` (modified): +20 lines for the OVERRIDDEN_BY_REVIEW table-section render (AC-REC-8) + the `overriddenByReview` option in `summarizeAudit` (AC-SUMMARY-1). Existing file is ~165 lines (post-item-004); post-item-005 ≤ 190 — under soft target.
    - `runPhase.mjs` (modified): +5–8 lines for the `try/catch` reconciliation call inside `postValidatePhase5b`. Existing file is ~1760 lines (post-item-004); post-item-005 ≤ 1770 — over the soft target but unchanged from a "creep-rate" standpoint per item 004 AC-X-3 same rationale.
    - `forbiddenTokenScanner.mjs` (modified): +12 lines for the `\b<token>\b` sigil parsing. Existing file is 47 lines; post-item-005 ≤ 60 — under soft target.
56. **AC-X-5 (LLM-vs-plumbing boundary):** The ONLY LLM-bound surface in this item is — **none**. The reconciliation pass is a pure transformer + thin I/O orchestrator; no agent files added. The Phase 5b agent itself (which produces `checkpoint_delta_<feature>.md` and is invoked by `runSpawnPhase('phase5b')`) is NOT modified by this item; its prompt may be taught to emit `## Removed XF Injections` in a Stage B follow-up (Open Questions §1), but for Stage A item 005 ships with the `"no reason given"` default and the optional parser ready for forward-compat data. All JS code is either a pure planner (`xfReconciliation.mjs`, the extended `xfAuditTransformer.mjs`) or a thin I/O dispatcher (`runPhase5bReconciliation.mjs`). Verifiable by grep: `grep -rE "(callBridge|runSubagent|spawn_manifest_|runSingleAgent)" skills/qa-plan-orchestrator/scripts/lib/xfReconciliation.mjs skills/qa-plan-orchestrator/scripts/lib/runPhase5bReconciliation.mjs` returns ZERO hits. (§5 "Pure plumbing"; MASTER-SPEC invariant; item 004 AC-X-5 symmetric.)
57. **AC-X-6 (no edits to other skills' lib code, with one allowed exception):** Item 005 modifies files inside `skills/qa-plan-orchestrator/` AND ONE file inside `skills/qa-plan-gap-miner/scripts/lib/` — namely `forbiddenTokenScanner.mjs` (AC-GUARD-5 `\b<token>\b` extension). The cross-skill modification is justified because the scanner is the single source of truth for the seed-list semantics used by both skills' guards; duplicating the scanner under QPO would violate FP composition. Item 005 also touches `skills/qa-plan-gap-miner/scripts/test/forbidden-tokens.txt` (AC-GUARD-6 `\bios\b` update) and appends one test case to `skills/qa-plan-gap-miner/scripts/test/noFeatureCoupling.guard.test.mjs` (AC-T-15 regression coverage). Item 005 does NOT modify any file in `skills/strategy-knowledge/` or any other skill. Verifiable by `git diff --stat skills/strategy-knowledge` returning zero edits. (Symmetry with item 004 AC-X-6, with the cross-skill scanner extension explicitly carved out and justified.)
58. **AC-X-7 (telemetry epilogue unchanged):** No change to the existing telemetry epilogue in `skills/qa-plan-orchestrator/SKILL.md`. Item 005 ships under the existing telemetry stream. (CLAUDE.md "Telemetry"; item 004 AC-X-7 symmetric.)
59. **AC-X-8 (Stage B/C/D scope guard):** Item 005 does NOT implement: (a) Stage B promotion of articles to `published`, (b) Stage C end-to-end validation on a new feature, (c) Stage D default-on flip (`FQPO_XF_AUDIT_ENABLED=true` as the new default), (d) modifying defects-analysis or gap-miner skills beyond the cross-skill scanner extension (AC-GUARD-5) and the one regression test (AC-T-15), (e) extending Phase 5b's agent to emit a structured `removed_xf_injections` block (Open Questions §1 — a Stage B follow-up), (f) modifying any `phaseDescriptions/*.mjs` content beyond what AC-GUARD-4's pre-existing-violation cleanup requires. If the plan author finds the implementation pulled toward any of these, the orchestrator re-scopes — not silent inclusion. (MASTER-SPEC OUT-of-scope table; §7.1–§7.4.)

---

## 3. Files in scope

Exactly these paths may be touched. Anything not on the list is out of scope; if the plan author finds they need to touch something else, that signals a re-scope, not silent inclusion.

**Pre-grep findings (impl agent context for AC-GUARD-4 cleanup):**

Running the item 003 scanner against `skills/qa-plan-orchestrator/scripts/lib/` (current post-item-004 baseline) returns **76 findings**:

| Token | Hit count | Notes |
|---|---|---|
| `ios` (substring) | 69 | Almost all are inside the word `scenarios`. AC-GUARD-5 + AC-GUARD-6 resolve via the `\bios\b` whole-word sigil. |
| `personal view` | 6 | All inside `phaseDescriptions/phase4a.mjs` prompt-template backticks (e.g., `"saved Personal Views"`, `"### Test Personal Views"`). Resolution per AC-GUARD-4 row 2 (rephrase generically OR relocate to agent files). |
| `dossier` | 1 | Inside `phaseDescriptions/phase4a.mjs` prompt-template backticks (`"dashboards, dossiers, datasets"`). Resolution per AC-GUARD-4 row 2. |
| `dark mode`, `image`, `shortcut`, `library mobile`, `selkey` | 0 | Clean — no pre-existing violation. |

Top offending files:
```
14 hits  skills/qa-plan-orchestrator/scripts/lib/phaseDescriptions/phase4a.mjs
14 hits  skills/qa-plan-orchestrator/scripts/lib/qaPlanValidators.mjs            (all `ios` inside `scenarios`)
 9 hits  skills/qa-plan-orchestrator/scripts/lib/xfAuditTransformer.mjs           (all `ios` inside `scenarios` — item 004 surface)
 7 hits  skills/qa-plan-orchestrator/scripts/lib/mergeXfInjections.mjs            (item 004)
 7 hits  skills/qa-plan-orchestrator/scripts/lib/phaseDescriptions/phase4b.mjs    (mostly `scenarios`)
 6 hits  skills/qa-plan-orchestrator/scripts/lib/finalPlanSummary.mjs             (all `ios` inside `scenarios`)
 5 hits  skills/qa-plan-orchestrator/scripts/lib/buildXfAuditorPrompt.mjs         (item 004; `ios` inside `scenarios`)
 ...
```

After AC-GUARD-5/AC-GUARD-6 land (`ios` becomes `\bios\b`), the 69 `scenarios`-substring hits all disappear. The remaining 7 hits (6 `personal view` + 1 `dossier`, all in `phaseDescriptions/phase4a.mjs`) require the impl agent to rephrase or relocate per AC-GUARD-4 row 2.

**Added (new files):**

```
skills/qa-plan-orchestrator/scripts/lib/
├── xfReconciliation.mjs                                      # AC-REC-1..11 pure planner
└── runPhase5bReconciliation.mjs                              # AC-WIRE-1 thin I/O orchestrator

skills/qa-plan-orchestrator/scripts/test/
├── xfReconciliation.tagCount.test.mjs                        # AC-T-1
├── xfReconciliation.flip.test.mjs                            # AC-T-2
├── xfReconciliation.reviewerNote.test.mjs                    # AC-T-3
├── parseRemovedInjectionsHints.test.mjs                      # AC-T-4
├── xfReconciliation.idempotent.test.mjs                      # AC-T-5
├── xfReconciliation.empty.test.mjs                           # AC-T-6
├── xfAuditTransformer.overridden.test.mjs                    # AC-T-7
├── xfAuditFeedbackEmitter.test.mjs                           # AC-T-8
├── summarizeAudit.overridden.test.mjs                        # AC-T-9
├── runPhase5bReconciliation.disabled.test.mjs                # AC-T-10
├── runPhase5bReconciliation.noAudit.test.mjs                 # AC-T-11
├── runPhase5bReconciliation.integration.test.mjs             # AC-T-12
├── noFeatureCoupling.test.mjs                                # AC-T-13 + AC-GUARD-1
├── noFeatureCoupling.guard.test.mjs                          # AC-T-14 + AC-GUARD-3..5
└── forbidden-tokens.txt                                      # AC-GUARD-2 seed list (byte-identical to gap-miner's)
```

**Modified:**

- `skills/qa-plan-orchestrator/scripts/lib/xfAuditTransformer.mjs` — extend `summarizeAudit` signature with `overriddenByReview` option (AC-SUMMARY-1); extend `renderAuditTable` to emit the `### Overridden by review` section + counter clause (AC-REC-8). +~20 lines.
- `skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs` — insert a `try { await runPhase5bReconciliation(featureId, runDir, state) } catch (err) { console.warn(...) }` call inside `postValidatePhase5b` between lines 1059 and 1061 (or after `updateLatestDraftMetadata` line 1063, plan author chooses). +~8 lines.
- `skills/qa-plan-gap-miner/scripts/lib/forbiddenTokenScanner.mjs` — extend token parsing to recognize `\b<token>\b` whole-word sigil. +~12 lines. (AC-GUARD-5; the single cross-skill modification, justified by AC-X-6.)
- `skills/qa-plan-gap-miner/scripts/test/forbidden-tokens.txt` — change bare `ios` to `\bios\b`; add header comment explaining the sigil convention. (AC-GUARD-6 + AC-GUARD-8.)
- `skills/qa-plan-gap-miner/scripts/test/noFeatureCoupling.guard.test.mjs` — append one test case verifying the `\bios\b` whole-word semantic. (AC-T-15.)
- `skills/qa-plan-orchestrator/scripts/lib/phaseDescriptions/phase4a.mjs` (and possibly `phase4b.mjs`, `phase5a.mjs`, `phase6.mjs`) — rephrase or relocate the 7 `personal view`/`dossier` substring hits per AC-GUARD-4 row 2. Plan author confirms the exact strategy in the implementation plan.

**Read-only (referenced or imported, but not modified):**

- `skills/qa-plan-orchestrator/scripts/lib/runPhase4_5.mjs` (item 004) — referenced for the `summarizeAudit` callsite shape; NOT modified per AC-SUMMARY-2.
- `skills/qa-plan-orchestrator/scripts/lib/workflowState.mjs` — `loadState`, `saveState`, `resolveDraftPath` consumed by `runPhase5bReconciliation.mjs`.
- `skills/qa-plan-orchestrator/scripts/lib/xfAuditEnv.mjs` (item 004) — `isXfAuditEnabled`, `isXfAuditDisabledByCli` consumed for the gate.
- `skills/qa-plan-orchestrator/scripts/lib/mergeXfInjections.mjs`, `renderXfAuditTable.mjs`, `buildXfAuditorPrompt.mjs`, `buildXfAuditorInputs.mjs`, `featureKeywordBag.mjs` (item 004) — read-only.
- `skills/qa-plan-gap-miner/scripts/lib/forbiddenTokenScanner.mjs` (item 003) — imported by the new QPO `noFeatureCoupling.test.mjs` (the modification is to extend semantics, not API; the existing API is preserved).
- `docs/superpowers/specs/2026-05-21-qa-plan-cross-functional-augmentation-design.md` — referenced as authority.
- `docs/adr/0004-xf-article-lifecycle-and-dissent-feedback.md` — referenced as authority.

---

## 4. Constraints

- **FP-style (CLAUDE.md).** Every new module under `skills/qa-plan-orchestrator/scripts/lib/` is either a "pure" module (`xfReconciliation.mjs`) or a thin "I/O-at-edge" module (`runPhase5bReconciliation.mjs`). Tests for pure modules use no mocks. Tests for the I/O module use `mkdtempSync` real temp dirs and `vi.spyOn` to observe (but not replace) the file-system effects.
- **Immutability.** No `let` in pure modules. Pure functions construct return values via spread; no `this.x = y`. Verified by AC-X-2 + immutability tests on `reconcileXfAudit`.
- **TDD red-green-refactor (CLAUDE.md).** Write all new test files first; confirm they fail; then implement red→green per file. **Exception for the guard test (AC-T-13):** because the guard ships green from day 1 (AC-GUARD-4), the pre-existing-violation cleanup MUST land before the guard test, inverting the usual TDD order. Plan author documents this in the implementation order.
- **Test location (CLAUDE.md).** Tests for `skills/qa-plan-orchestrator/scripts/lib/*.mjs` live at `skills/qa-plan-orchestrator/scripts/test/*.test.mjs`. Not colocated with source.
- **No LLM in transformers (MASTER-SPEC "Pure plumbing" invariant).** Verified by AC-X-5 grep — no LLM dispatch in this item at all.
- **No new top-level dependencies.** Helpers are hand-rolled or imported from existing `node:` builtins.
- **Backward compatibility (item 004 invariants).** Per AC-X-3, with `FQPO_XF_AUDIT_ENABLED=false` or zero `xf_audit.json`, Phase 5b post-validation is byte-identical pre/post item-005.
- **No edits to other skills, with one carved-out exception.** Per AC-X-6, the cross-skill modification to `forbiddenTokenScanner.mjs` is justified and bounded.
- **File-size soft target (AC-X-4).** No new `.mjs` crosses 200 lines.
- **Guard ships green from day 1 (AC-GUARD-4).** This is the single most consequential discipline difference vs item 003 — QPO's `scripts/lib/` tree has pre-existing violations that the impl agent MUST resolve before the guard test ships.

---

## 5. Out of scope

The following are explicitly *not* part of item 005. If during implementation the team feels pulled toward any of these, that signals the orchestrator should re-scope, not silent inclusion.

- **Teaching Phase 5b's agent to emit a structured `removed_xf_injections` block** — a Stage B follow-up. Item 005 ships with the `"no reason given"` default (AC-REC-5(ii)) and the optional parser (AC-REC-9) ready for forward-compat data. Modifying the Phase 5b agent prompt template (`phaseDescriptions/phase5b.mjs`) is out of scope here.
- **Cross-cut AC bullet reconciliation.** Per AC-REC-4, cross-cut-AC patterns are NOT flipped to `OVERRIDDEN_BY_REVIEW` based on tag count alone — counting cross-cut bullets in the body markdown is a separate concern. Stage B follow-up if evidence of removed cross-cut bullets accumulates.
- **Aggregating dissent across features into a summary report.** Item 003's gap-miner Phase 2 transformer already does this via the `xf_audit_feedback.jsonl` glob (item 003 §5.5); item 005 emits the files but does NOT produce a cross-feature aggregation report.
- **Promoting articles to `published`** — Stage B.
- **Stage C end-to-end validation on a new feature** — operator activity post-Stage-A.
- **Stage D default-on flip** (`FQPO_XF_AUDIT_ENABLED=true` as the new default) — Stage D.
- **Modifying defects-analysis or gap-miner skills** beyond the cross-skill scanner extension (AC-GUARD-5) and one regression test (AC-T-15).
- **Adding a `--reconcile-only` CLI flag** (run only the reconciliation pass against an existing `xf_audit.json` + draft, for operator debugging) — possibly useful but out of scope.
- **A runbook under `docs/agents/`** — Stage D deliverable.
- **`benchmarks/` eval fixtures for the reconciliation pass** — out of scope.
- **Extending the forbidden-tokens seed list with new tokens beyond the §9 seed** — out of scope. PR catches add tokens iteratively (per item 003 AC-GUARD-2 header comment "Add tokens on PR catches").
- **Auto-adding `<a id="xf-...">` anchors for OVERRIDDEN_BY_REVIEW rows in pre-existing audit tables** — covered automatically by item 004's `renderAuditTable` extension in AC-REC-8.
- **Modifying `runPhase4_5.mjs` to populate `overridden_by_review` from the prior reconciliation jsonl on subsequent runs** — out of scope; the field's contract is "populated by reconciliation pass after Phase 5b", and re-running Phase 4.5 resets it to `0` (which the next Phase 5b's reconciliation will re-populate if any overrides occur).

---

## 6. Open questions

1. **`removed_xf_injections` structured block — does Phase 5b's current agent emit it?**

   **Verified: NO.** A repo-wide grep `grep -rn "removed_xf_injections" .` returns one hit only — the source-spec §6.5 itself (a forward-looking sketch of the schema). The Phase 5b agent (dispatched via `runSpawnPhase('phase5b')` at `runPhase.mjs:265`; its prompt template lives in `skills/qa-plan-orchestrator/scripts/lib/phaseDescriptions/phase5b.mjs`) currently produces `context/checkpoint_audit_<feature>.md`, `context/checkpoint_delta_<feature>.md`, and a new draft `drafts/qa_plan_phase5b_r<N>.md` — none of which contain a structured `removed_xf_injections` block. AC-REC-9's parser is forward-compatible: it accepts a `## Removed XF Injections` markdown section if present, returns `[]` if absent. The expected runtime path in Stage A is path (ii) of AC-REC-5: `reviewer_note = "no reason given"`.

   **Recommendation:** ship item 005 with the `"no reason given"` default as the Stage A behavior. File a Stage B follow-up to teach the Phase 5b agent (in `phaseDescriptions/phase5b.mjs`) to emit a `## Removed XF Injections` section when its refactor removes `[XF-...]` tags, with one bullet per removed pattern and the reviewer's reason inline. This unlocks better dissent feedback for the gap-miner without blocking item 005. Plan author confirms the recommendation in the implementation plan.

   **Alternative:** scrape `checkpoint_delta_<feature>.md` for any markdown bullets referencing `[XF-...]` near words like "remove", "delete", "drop" using a heuristic regex, and use those as best-effort reasons. **Not recommended** — fragile and bikeshed-prone; ship the clean default and the structured-data Stage B upgrade.

2. **Pre-existing forbidden-tokens violations in QPO `scripts/lib/`.**

   **Verified: 76 findings as of pre-item-005 baseline.** See §3 "Pre-grep findings" above for the full breakdown. Summary: 69 `ios`-as-substring-of-`scenarios` hits (resolved by AC-GUARD-5/-6 `\bios\b` sigil — the chosen path); 7 hits of `personal view`/`dossier` in `phaseDescriptions/phase4a.mjs` prompt templates (require text rephrase or relocation to agent files per AC-GUARD-4 row 2).

   **Recommendation:** plan author orders the implementation as: (1) extend the scanner with `\b<token>\b` sigil parsing (AC-GUARD-5); (2) update both `forbidden-tokens.txt` files to use `\bios\b` (AC-GUARD-6) + add the convention comment (AC-GUARD-8); (3) re-run the scanner on QPO `scripts/lib/` — only 7 hits should remain; (4) rephrase or relocate the 7 hits in `phaseDescriptions/phase4a.mjs` (and any related prompt files surfaced in the re-grep — possible re-checks in `phase4b.mjs`, `phase5a.mjs`, `phase6.mjs`); (5) finally land the QPO `noFeatureCoupling.test.mjs` test that asserts the empty-findings invariant. This ordering inverts the usual TDD order (red→green) because the cleanup must precede the green-from-day-1 guard.

   **Alternative:** leave the prompt content as-is, and add the offending `phaseDescriptions/*.mjs` files to AC-GUARD-3's exclusion list. **Not recommended** — that defeats the §9 invariant's purpose, which is to keep the *plumbing* code (including prompt templates that ship to LLMs as user-facing instructions) free of feature-coupled language. Article-authoring discipline (ADR-0003) puts domain-language in agent prompt files and `references/`, NOT in `scripts/lib/`. The cleanup is genuinely valuable.

3. **`summarizeAudit` extension — option (a) reconcile-builds-fresh vs option (b) extend signature.**

   **Chosen: option (b) — extend `summarizeAudit` to accept an optional `overriddenByReview` in `options`, default `0`.** Rationale recorded in AC-SUMMARY-1: avoids duplicating derivation logic across two paths; non-breaking signature extension; existing callers continue to behave identically. The single line change in `summarizeAudit` body — `overridden_by_review: Number(options.overriddenByReview || 0)` — is the minimal-creep edit consistent with FP composition.

   **Alternative (a):** the reconciliation builds a fresh `xf_audit_summary` from scratch, leaving `summarizeAudit` unchanged. Plan author may pivot to (a) if implementation reveals that the existing `summarizeAudit` is somehow inflexible — but the verification in this spec (reading `xfAuditTransformer.mjs:122-138`) shows it's a 17-line pure function with a clear `options` extension point. Option (b) is the right choice.

4. **Where to insert the reconciliation call inside `postValidatePhase5b`.**

   Two acceptable insertion points (AC-WIRE-4):
   - (i) Between line 1059 (`unsatisfiedBlockingRequirements` check) and line 1061 (`state.task.current_phase = ...`). The reconciliation receives `state` and mutates `state.task.latest_draft_path` before `updateLatestDraftMetadata` at line 1063 runs.
   - (ii) After `updateLatestDraftMetadata` at line 1063 and before `saveState` at line 1066. The reconciliation overrides `latest_draft_path` immediately after `updateLatestDraftMetadata` sets it.

   **Recommendation:** option (i) — runs immediately after the existing validation gates pass, before any state-mutation. This keeps `updateLatestDraftMetadata`'s output stable in the no-override case (zero override patterns ⇒ `latest_draft_path` stays at the un-reconciled Phase 5b draft, matching item 004 behavior). When overrides exist, the reconciliation rewrites `latest_draft_path` to the reconciled draft and the subsequent `updateLatestDraftMetadata` is overridden (or — cleaner — the plan author rewrites the order so reconciliation comes AFTER `updateLatestDraftMetadata` and overrides the field). Either order is AC-equivalent; the second is slightly more readable.

5. **Reconciled draft filename — sibling `_reconciled.md` vs overwrite (AC-WIRE-3).**

   **Recommendation:** sibling `qa_plan_phase5b_r<N>_reconciled.md`. The pre-reconciliation Phase 5b draft is cheap to keep and aids debugging (operators can `diff qa_plan_phase5b_r1.md qa_plan_phase5b_r1_reconciled.md` to inspect the audit-table reshuffling). The `state.task.latest_draft_path` update routes Phase 6 to the reconciled draft. The cost is one extra file per feature — negligible.

6. **Cross-cut AC bullet reconciliation deferral.**

   AC-REC-4 explicitly DOES NOT flip cross-cut-AC patterns to `OVERRIDDEN_BY_REVIEW` based on tag count, citing the absence of a stable bullet-counter for the `[XF-<pattern_id> applies](#xf-<pattern_id>)` markup. This is a known coverage gap.

   **Recommendation:** ship item 005 as scoped (cross-cut patterns stay APPLIED post-reconciliation even if all their bullets were removed). File a Stage B follow-up to extend the reconciliation with a cross-cut bullet count: scan the merged draft for the anchored-bullet pattern `\[XF-<pattern_id> applies\]\(#xf-<pattern_id>\)` and apply the same zero-count-flip rule. The follow-up is a small, isolated extension to `xfReconciliation.mjs` (10-15 lines) and does not require changes to the audit-table renderer (the OVERRIDDEN_BY_REVIEW row handles both cases uniformly).

7. **Idempotency of `xf_audit_feedback.jsonl` across runs (AC-FEEDBACK-3 dedup).**

   The dedup logic (per `pattern_id` in this feature's existing jsonl) is defensive — designed to handle the operator re-running `phase5b` after editing. A subtle edge case: if the operator re-runs Phase 4.5 (which deletes / rewrites `xf_audit.json`) and a previously-overridden pattern is now classified APPLIED with surviving scenarios after the re-audit, the reconciliation will NOT re-emit the override row (dedup blocks). This is intentional — the override row records that *at some point in this feature's history* the reviewer dissented, which is exactly the signal the gap-miner wants to aggregate. Plan author confirms the dedup semantics in `xfAuditFeedbackEmitter.test.mjs` (AC-T-8).

---

## 7. References

- Source design spec: `docs/superpowers/specs/2026-05-21-qa-plan-cross-functional-augmentation-design.md` (§6.5 Post-Phase-5b reconciliation; §6.7 Reviewer disagrees with audit decisions; §6.8 Telemetry; §5.5 Phase 2 transformer; §9 Acceptance criteria).
- ADR-0004 — Reviewer dissent feedback loop.
- MASTER-SPEC + MASTER-PLAN.
- Items 001 + 002 + 003 + 004 specs/plans (shipped).
- Existing QPO code (read carefully):
  - `skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs` (~1760 lines post-item-004; lines 173–177 PHASE_TO_GATE, 260–263 phase4_5 dispatch, 265–266 phase5b dispatch, 1020–1068 postValidatePhase5b — the hook point).
  - `skills/qa-plan-orchestrator/scripts/lib/xfAuditTransformer.mjs` (item 004; ~165 lines; lines 122–138 summarizeAudit — extended here; the `renderAuditTable` export — extended here for the OVERRIDDEN_BY_REVIEW row).
  - `skills/qa-plan-orchestrator/scripts/lib/runPhase4_5.mjs` (item 004; ~185 lines; read for the thin-I/O orchestrator pattern that `runPhase5bReconciliation.mjs` mirrors).
  - `skills/qa-plan-orchestrator/scripts/lib/xfAuditEnv.mjs` (item 004; `isXfAuditEnabled`, `isXfAuditDisabledByCli`).
  - `skills/qa-plan-orchestrator/scripts/lib/workflowState.mjs` (`loadState`, `saveState`, `resolveDraftPath`, `updateLatestDraftMetadata`).
  - `skills/qa-plan-orchestrator/scripts/lib/renderXfAuditTable.mjs` (item 004; may need extension for the OVERRIDDEN_BY_REVIEW row — plan author confirms whether this file or `xfAuditTransformer.mjs` is the right surface; both files emit table markdown).
  - `skills/qa-plan-gap-miner/scripts/lib/forbiddenTokenScanner.mjs` (item 003; ~47 lines; extended here for the `\b<token>\b` sigil).
  - `skills/qa-plan-gap-miner/scripts/test/noFeatureCoupling.test.mjs` (item 003; ~25 lines; the green-from-day-1 pattern this item mirrors under QPO).
  - `skills/qa-plan-gap-miner/scripts/test/noFeatureCoupling.guard.test.mjs` (item 003; ~53 lines; self-validation pattern + AC-T-15 regression-case append target).
  - `skills/qa-plan-gap-miner/scripts/test/forbidden-tokens.txt` (item 003; the seed list — byte-mirrored under QPO).
  - `skills/qa-plan-orchestrator/scripts/lib/phaseDescriptions/phase4a.mjs` (the file requiring cleanup per AC-GUARD-4 row 2; ~7 of the pre-existing 7 non-`scenarios` violations live here).
- `CLAUDE.md` — FP rules, file-size soft target, telemetry, no new top-level dependencies.
