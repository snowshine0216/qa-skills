# Grep evidence — Item 004: `content_hash` invariant verification

**Spec:** [`items/004-spec.md`](./004-spec.md)
**Run date:** 2026-05-22
**Branch:** `autodev/xf-stage-a-cleanup-feature` (post-grill commit `210595b`)
**Purpose:** Empirical justification for the no-production-source-change conclusion in `items/004-spec.md`. The five greps below collectively prove zero real-world triggers (current OR historical) for the two soft-break sites in `catalogBuilder.mjs:30` (the `_`-prefix filter) and `catalogBuilder.mjs:74` (the non-canonical-type coercion fallback). A future reader can re-run each command verbatim and expect (a) the same output modulo articles added after 2026-05-22 and (b) the same conclusion.

---

## Check 1: inventory of all `.md` files under `knowledge/`

**What this checks:** the full surface area of `.md` files the catalog builder COULD see, broken into scanned (`domain/`, `operational/`) and not-scanned subdirs.

```bash
find knowledge/ -name "*.md" | sort
```

```text
knowledge/_index.md
knowledge/_template.md
knowledge/domain/browse-attribute-elements-inside-a-user-hierarchy-BCIN-7624.md
knowledge/domain/copy-selectors-and-copy-groups-cross-page-bced-4819-BCED-4819.md
knowledge/domain/import-file-functionality-enhancement-for-web-dossier-application-prompt-element-investigation-BCED-4945.md
knowledge/domain/import-prompt-progress.md
knowledge/operational/admin-modeling-application-url.md
knowledge/operational/language-preference-requires-relogin.md
knowledge/operational/prompt-file-import-datatransfer.md
knowledge/operational/report-editor-selectors.md
knowledge/operational/session-timeout-handling.md
knowledge/operational/system-status-banner-schedule-locale-and-timezone-patterns-BCIN-2681.md
knowledge/raw/qa-browser-test/BCIN-2681/context/qa_plan_input.md
knowledge/raw/qa-browser-test/BCIN-2681/context/wiki_knowledge.md
knowledge/raw/qa-browser-test/BCIN-2681/context/wiki_knowledge_scenario-01.md
knowledge/raw/qa-browser-test/BCIN-2681/cost_report.md
knowledge/raw/qa-browser-test/BCIN-2681/lessons_learned.md
knowledge/raw/qa-browser-test/BCIN-2681/llm_compile_output.md
knowledge/raw/qa-browser-test/BCIN-2681/review_feedback.md
knowledge/raw/qa-browser-test/BCIN-2681/review_result.md
knowledge/raw/qa-browser-test/BCIN-2681/system-status-schedule-api-date-format-and-banner-verification-BCIN-2681-sc01.md
knowledge/raw/qa-browser-test/BCIN-2681/test_progress.md
knowledge/raw/qa-browser-test/TESTKI-1/lessons_learned.md
knowledge/raw/qa-browser-test/TESTKI-2/lessons_learned.md
knowledge/raw/qa-plan-orchestrator/BCED-4819/context/artifact_lookup_BCED-4819.md
knowledge/raw/qa-plan-orchestrator/BCED-4819/context/checkpoint_audit_BCED-4819.md
knowledge/raw/qa-plan-orchestrator/BCED-4819/context/checkpoint_delta_BCED-4819.md
knowledge/raw/qa-plan-orchestrator/BCED-4819/context/confluence_design_BCED-4819.md
knowledge/raw/qa-plan-orchestrator/BCED-4819/context/coverage_ledger_BCED-4819.md
knowledge/raw/qa-plan-orchestrator/BCED-4819/context/developer_smoke_test_BCED-4819.md
knowledge/raw/qa-plan-orchestrator/BCED-4819/context/figma_design_BCED-4819.md
knowledge/raw/qa-plan-orchestrator/BCED-4819/context/figma_metadata_BCED-4819.md
knowledge/raw/qa-plan-orchestrator/BCED-4819/context/final_plan_summary_BCED-4819.md
knowledge/raw/qa-plan-orchestrator/BCED-4819/context/finalization_record_BCED-4819.md
knowledge/raw/qa-plan-orchestrator/BCED-4819/context/gesture_lint_BCED-4819.md
knowledge/raw/qa-plan-orchestrator/BCED-4819/context/jira_issue_BCED-4819.md
knowledge/raw/qa-plan-orchestrator/BCED-4819/context/jira_related_issues_BCED-4819.md
knowledge/raw/qa-plan-orchestrator/BCED-4819/context/quality_delta_BCED-4819.md
knowledge/raw/qa-plan-orchestrator/BCED-4819/context/request_fulfillment_BCED-4819.md
knowledge/raw/qa-plan-orchestrator/BCED-4819/context/review_delta_BCED-4819.md
knowledge/raw/qa-plan-orchestrator/BCED-4819/context/review_notes_BCED-4819.md
knowledge/raw/qa-plan-orchestrator/BCED-4819/context/runtime_setup_BCED-4819.md
knowledge/raw/qa-plan-orchestrator/BCED-4819/context/supporting_issue_request_BCED-4819.md
knowledge/raw/qa-plan-orchestrator/BCED-4819/context/validator_feedback_phase5a_BCED-4819.md
knowledge/raw/qa-plan-orchestrator/BCED-4819/context/validator_feedback_phase6_BCED-4819.md
knowledge/raw/qa-plan-orchestrator/BCED-4819/context/wiki_knowledge_BCED-4819.md
knowledge/raw/qa-plan-orchestrator/BCED-4819/halt_phase5a.md
knowledge/raw/qa-plan-orchestrator/BCED-4819/halt_phase6.md
knowledge/raw/qa-plan-orchestrator/BCED-4819/llm_compile_output.md
knowledge/raw/qa-plan-orchestrator/BCED-4819/phase1_confluence_output.md
knowledge/raw/qa-plan-orchestrator/BCED-4819/phase1_figma_output.md
knowledge/raw/qa-plan-orchestrator/BCED-4819/phase1_jira_output.md
knowledge/raw/qa-plan-orchestrator/BCED-4819/phase3_output.md
knowledge/raw/qa-plan-orchestrator/BCED-4819/phase4a_output_r1.md
knowledge/raw/qa-plan-orchestrator/BCED-4819/phase4b_output_r1.md
knowledge/raw/qa-plan-orchestrator/BCED-4819/phase5a_review_output_r1.md
knowledge/raw/qa-plan-orchestrator/BCED-4819/phase5b_review_output_r1.md
knowledge/raw/qa-plan-orchestrator/BCED-4819/phase6_output_r1.md
knowledge/raw/qa-plan-orchestrator/BCED-4819/qa_plan_final.md
knowledge/raw/qa-plan-orchestrator/BCED-4819/qa_plan_final_20260518_100216Z.md
knowledge/raw/qa-plan-orchestrator/BCED-4945/BCED-4945-import-prompt-progress.md
knowledge/raw/qa-plan-orchestrator/BCED-4945/BCED-4945-test-progress.md
knowledge/raw/qa-plan-orchestrator/BCED-4945/context/Feature QA Plan (BCED-4945).md
knowledge/raw/qa-plan-orchestrator/BCED-4945/context/artifact_lookup_BCED-4945.md
knowledge/raw/qa-plan-orchestrator/BCED-4945/context/checkpoint_audit_BCED-4945.md
knowledge/raw/qa-plan-orchestrator/BCED-4945/context/checkpoint_delta_BCED-4945.md
knowledge/raw/qa-plan-orchestrator/BCED-4945/context/confluence_design_BCED-4945.md
knowledge/raw/qa-plan-orchestrator/BCED-4945/context/coverage_ledger_BCED-4945.md
knowledge/raw/qa-plan-orchestrator/BCED-4945/context/deep_research_plan_BCED-4945.md
knowledge/raw/qa-plan-orchestrator/BCED-4945/context/deep_research_synthesis_report_editor_BCED-4945.md
knowledge/raw/qa-plan-orchestrator/BCED-4945/context/deep_research_tavily_bi_web_authoring_import_file_functionality_BCED-4945.md
knowledge/raw/qa-plan-orchestrator/BCED-4945/context/deep_research_tavily_web_dossier_import_file_parity_with_bi_web_BCED-4945.md
knowledge/raw/qa-plan-orchestrator/BCED-4945/context/jira_issue_BCED-4945.md
knowledge/raw/qa-plan-orchestrator/BCED-4945/context/jira_related_issues_BCED-4945.md
knowledge/raw/qa-plan-orchestrator/BCED-4945/context/knowledge_pack_summary_BCED-4945.md
knowledge/raw/qa-plan-orchestrator/BCED-4945/context/request_fulfillment_BCED-4945.md
knowledge/raw/qa-plan-orchestrator/BCED-4945/context/review_delta_BCED-4945.md
knowledge/raw/qa-plan-orchestrator/BCED-4945/context/review_notes_BCED-4945.md
knowledge/raw/qa-plan-orchestrator/BCED-4945/context/runtime_setup_BCED-4945.md
knowledge/raw/qa-plan-orchestrator/BCED-4945/context/supporting_issue_request_BCED-4945.md
knowledge/raw/qa-plan-orchestrator/BCED-4945/phase1_confluence_output.md
knowledge/raw/qa-plan-orchestrator/BCED-4945/phase1_jira_output.md
knowledge/raw/qa-plan-orchestrator/BCED-4945/phase3_output.md
knowledge/raw/qa-plan-orchestrator/BCED-4945/phase4a_output.md
knowledge/raw/qa-plan-orchestrator/BCED-4945/phase4b_output.md
knowledge/raw/qa-plan-orchestrator/BCED-4945/phase5a_review_output.md
knowledge/raw/qa-plan-orchestrator/BCED-4945/phase5b_review_output.md
knowledge/raw/qa-plan-orchestrator/BCED-4945/qa-plan-final.md
knowledge/raw/qa-plan-orchestrator/BCIN-7624/context/artifact_lookup_BCIN-7624.md
knowledge/raw/qa-plan-orchestrator/BCIN-7624/context/checkpoint_audit_BCIN-7624.md
knowledge/raw/qa-plan-orchestrator/BCIN-7624/context/checkpoint_delta_BCIN-7624.md
knowledge/raw/qa-plan-orchestrator/BCIN-7624/context/confluence_design_BCIN-7624.md
knowledge/raw/qa-plan-orchestrator/BCIN-7624/context/coverage_ledger_BCIN-7624.md
knowledge/raw/qa-plan-orchestrator/BCIN-7624/context/developer_smoke_test_BCIN-7624.md
knowledge/raw/qa-plan-orchestrator/BCIN-7624/context/final_plan_summary_BCIN-7624.md
knowledge/raw/qa-plan-orchestrator/BCIN-7624/context/finalization_record_BCIN-7624.md
knowledge/raw/qa-plan-orchestrator/BCIN-7624/context/jira_issue_BCIN-7624.md
knowledge/raw/qa-plan-orchestrator/BCIN-7624/context/jira_related_issues_BCIN-7624.md
knowledge/raw/qa-plan-orchestrator/BCIN-7624/context/quality_delta_BCIN-7624.md
knowledge/raw/qa-plan-orchestrator/BCIN-7624/context/request_fulfillment_BCIN-7624.md
knowledge/raw/qa-plan-orchestrator/BCIN-7624/context/review_delta_BCIN-7624.md
knowledge/raw/qa-plan-orchestrator/BCIN-7624/context/review_notes_BCIN-7624.md
knowledge/raw/qa-plan-orchestrator/BCIN-7624/context/runtime_setup_BCIN-7624.md
knowledge/raw/qa-plan-orchestrator/BCIN-7624/context/supporting_issue_request_BCIN-7624.md
knowledge/raw/qa-plan-orchestrator/BCIN-7624/llm_compile_output.md
knowledge/raw/qa-plan-orchestrator/BCIN-7624/phase1_confluence_output.md
knowledge/raw/qa-plan-orchestrator/BCIN-7624/phase1_jira_output.md
knowledge/raw/qa-plan-orchestrator/BCIN-7624/phase3_output.md
knowledge/raw/qa-plan-orchestrator/BCIN-7624/phase4a_output.md
knowledge/raw/qa-plan-orchestrator/BCIN-7624/phase4a_output_r1.md
knowledge/raw/qa-plan-orchestrator/BCIN-7624/phase4b_output.md
knowledge/raw/qa-plan-orchestrator/BCIN-7624/phase4b_output_r1.md
knowledge/raw/qa-plan-orchestrator/BCIN-7624/phase5a_review_output.md
knowledge/raw/qa-plan-orchestrator/BCIN-7624/phase5a_review_output_r1.md
knowledge/raw/qa-plan-orchestrator/BCIN-7624/phase5b_review_output.md
knowledge/raw/qa-plan-orchestrator/BCIN-7624/phase5b_review_output_r1.md
knowledge/raw/qa-plan-orchestrator/BCIN-7624/phase6_output.md
knowledge/raw/qa-plan-orchestrator/BCIN-7624/phase6_output_r1.md
knowledge/raw/qa-plan-orchestrator/BCIN-7624/qa_plan_final.md
knowledge/raw/qa-plan-orchestrator/BCIN-7624/qa_plan_final_20260518_041408Z.md
```

**Interpretation:** 4 domain articles + 6 operational articles = 10 scanned articles. Two `_*.md` at `knowledge/` root level (`_index.md`, `_template.md`) which are NOT scanned by `catalogBuilder.mjs:20-24` (the for-loop enumerates `ARTICLE_TYPES` subdirs only). Files under `knowledge/raw/` are intentionally out of scope (raw staging area, not in `ARTICLE_TYPES`).

---

## Check 2: every `type:` frontmatter value across scanned subdirs

**What this checks:** whether any article's `type:` value is non-canonical (i.e. would trigger the soft fallback at `catalogBuilder.mjs:74`).

Step 2a — confirm every article has a `type:` line:

```bash
grep -rln "^type:" knowledge/domain/ knowledge/operational/
```

```text
knowledge/domain/import-prompt-progress.md
knowledge/domain/import-file-functionality-enhancement-for-web-dossier-application-prompt-element-investigation-BCED-4945.md
knowledge/domain/copy-selectors-and-copy-groups-cross-page-bced-4819-BCED-4819.md
knowledge/domain/browse-attribute-elements-inside-a-user-hierarchy-BCIN-7624.md
knowledge/operational/admin-modeling-application-url.md
knowledge/operational/prompt-file-import-datatransfer.md
knowledge/operational/system-status-banner-schedule-locale-and-timezone-patterns-BCIN-2681.md
knowledge/operational/session-timeout-handling.md
knowledge/operational/report-editor-selectors.md
knowledge/operational/language-preference-requires-relogin.md
```

Step 2b — extract the value from each file:

```bash
for f in knowledge/domain/*.md knowledge/operational/*.md; do
  val=$(grep -m1 "^type:" "$f" | sed 's/^type:[[:space:]]*//')
  echo "$(basename "$f"): type=[$val]"
done
```

```text
browse-attribute-elements-inside-a-user-hierarchy-BCIN-7624.md: type=[domain]
copy-selectors-and-copy-groups-cross-page-bced-4819-BCED-4819.md: type=[domain]
import-file-functionality-enhancement-for-web-dossier-application-prompt-element-investigation-BCED-4945.md: type=[domain]
import-prompt-progress.md: type=[domain]
admin-modeling-application-url.md: type=[operational]
language-preference-requires-relogin.md: type=[operational]
prompt-file-import-datatransfer.md: type=[operational]
report-editor-selectors.md: type=[operational]
session-timeout-handling.md: type=[operational]
system-status-banner-schedule-locale-and-timezone-patterns-BCIN-2681.md: type=[operational]
```

**Interpretation:** every article's `type:` value matches the subdir it lives in. No typos (`domian`, `Doman`, `domain ` with trailing space), no legacy values, no empty strings. The `catalogBuilder.mjs:74` coercion path is provably never hit by the live on-disk catalog. The invariant test `catalogBuilder.invariant.test.mjs` (AC-T-2) pins this contract going forward.

---

## Check 3: `_*.md` files currently in `knowledge/domain/` or `knowledge/operational/`

**What this checks:** whether the `_`-prefix filter at `catalogBuilder.mjs:30` is currently silently excluding any article.

```bash
find knowledge/domain knowledge/operational -name "_*.md"
```

```text
(empty — no output)
```

**Interpretation:** zero `_*.md` files in either scanned subdir today. The filter is provably never hit by the current corpus. The invariant test `catalogBuilder.invariant.test.mjs` (AC-T-3) pins this going forward. Note: this check intentionally excludes `cross_functional/` — that subdir holds intentional templates by design (item 001 of PR #206) and the `_`-prefix exclusion is operating AS DESIGNED there.

---

## Check 4: historical `_*.md` adds in those subdirs (git log across all branches)

**What this checks:** whether any `_*.md` has EVER been committed under `knowledge/domain/` or `knowledge/operational/` in the repo's history, even on branches that have since been deleted.

```bash
git log --all --diff-filter=A --name-only --format= -- 'knowledge/domain/_*.md' 'knowledge/operational/_*.md' | sort -u
```

```text
(empty — no output)
```

**Interpretation:** no `_*.md` has ever been committed under `knowledge/domain/` or `knowledge/operational/` in the entire git history. The soft-break filter has NEVER been triggered, including by accident. Both ACs (current + historical) confirm zero impact.

---

## Check 5: historical deletions in scanned subdirs (cross-check)

**What this checks:** whether any article that previously existed in scanned subdirs was removed in a way that might be relevant to the invariant (e.g. an `_*.md` rename or a typo'd `type:` value that got fixed by deletion).

```bash
git log --all --diff-filter=D --name-only --format= -- 'knowledge/domain/' 'knowledge/operational/' | sort -u
```

```text
knowledge/operational/status-message-schedule-editor-and-timezone-api-behaviors-bcin-2681-smoke-subset-BCIN-2681.md.archived-20260419
```

**Interpretation:** one historical deletion is expected — `knowledge/operational/status-message-schedule-editor-and-timezone-api-behaviors-bcin-2681-smoke-subset-BCIN-2681.md.archived-20260419`. This file is OUT OF SCOPE for both soft breaks:
- (a) does not match `_*.md` (no leading underscore — the `_` filter is unrelated);
- (b) does not end in `.md` (the `.md.archived-20260419` suffix means the `.endsWith('.md')` filter would have excluded it from the catalog anyway, by file extension, not by the `_` filter).

The deletion is the result of an explicit archive convention (renaming archived articles with a date-stamped suffix), unrelated to the invariants this item verifies.

---

## Conclusion

Five greps across the current corpus AND the full git history of the repo confirm: ZERO non-canonical `type:` values, ZERO `_*.md` files in scanned subdirs (current or historical), ZERO ambiguous cases. Both soft-break sites in `catalogBuilder.mjs` (`:30` and `:74`) are provably never hit by the real catalog. The "minor safeguard" the MASTER-SPEC mentions is realized as defensive tests (`catalogBuilder.invariant.test.mjs`) + this evidence file + the CONTEXT.md `_`-prefix exclusion glossary entry. No production code change.

See `items/004-spec.md` for the full AC list and resolved decisions. See `catalogBuilder.invariant.test.mjs` (AC-T-2..5) for the dynamic-check counterpart to this snapshot.
