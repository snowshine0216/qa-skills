# QA Plan XF Retrieval Reliability Design

**Date:** 2026-05-23
**Status:** Design approved for spec review
**Scope:** `qa-plan-orchestrator` Phase 4.5 and `strategy-knowledge` cross-functional retrieval
**Related:** `docs/superpowers/specs/2026-05-21-qa-plan-cross-functional-augmentation-design.md`, `docs/adr/0001-unified-wiki-catalog-with-cross-functional-article-type.md`, `docs/adr/0002-deterministic-token-bag-retrieval-for-xf-patterns.md`, `docs/adr/0003-xf-article-authoring-contract.md`, `docs/adr/0006-xf-audit-schema-version-policy.md`, `docs/adr/0007-stage-a-xf-reservoir-includes-draft-articles.md`, `docs/adr/0008-phase-45-auto-reindexes-xf-catalog-before-retrieval.md`

## Problem

`qa-plan-orchestrator` has a Phase 4.5 cross-functional audit path, but current QA plan creation does not reliably use the saved cross-functional knowledge.

The review found four concrete failure modes:

1. Phase 4.5 is disabled by default because `isXfAuditEnabled()` returns false when `FQPO_XF_AUDIT_ENABLED` is unset.
2. Most saved `knowledge/cross_functional/*.md` articles use `applies_to_feature_keywords` and `applies_to_scenario_keywords`, while retrieval only indexes `applies_to_keywords`.
3. The Phase 4.5 feature keyword bag is narrow. It uses Jira labels, Jira components, and `source_family_analysis`, but not the issue summary, issue description, draft plan, or coverage ledger.
4. Retrieval currently projects articles into a generic wiki shape. Phase 4.5 needs structured reservoir entries with fields such as `pattern_id`, `target_category`, `applies_when`, and `scenario_template`, so "article found" is not the same as "auditor usable".

## Goals

- Make XF audit run by default for normal QA plan creation.
- Make the current `knowledge/cross_functional/` corpus retrievable without requiring a manual rewrite of every article before the fix lands.
- Preserve `applies_to_keywords` as the canonical retrieval field while supporting existing split keyword fields.
- Keep XF retrieval deterministic and explainable.
- Refresh `knowledge/_catalog.json` immediately before Phase 4.5 retrieval so markdown article changes cannot be hidden by a stale catalog.
- Ensure retrieved XF articles are projected into auditor-ready reservoir objects.
- Add tests that fail against the current behavior and pass after the fix.

## Non-Goals

- Redesigning the entire `strategy-knowledge` wiki.
- Replacing deterministic token-bag retrieval with LLM search.
- Automatically promoting draft XF articles to published.
- Rewriting unrelated domain or operational wiki retrieval behavior.
- Changing Phase 5a, Phase 5b, or Phase 6 review semantics except where they consume the Phase 4.5 draft output.

## Proposed Approach

Implement a full retrieval contract repair:

1. Flip Phase 4.5 to default-on.
2. Normalize XF keyword frontmatter at catalog build time.
3. Enrich the Phase 4.5 feature keyword bag from more existing artifacts.
4. Project retrieved XF articles into structured reservoir entries before prompt construction.
5. Add corpus, retrieval, and runtime smoke tests.

This is preferred over a data-only migration because it prevents future generated articles with split keyword fields from silently disappearing again.

## Runtime Behavior

### Default-On Audit

`isXfAuditEnabled(env)` should interpret environment values as follows:

| `FQPO_XF_AUDIT_ENABLED` | Result |
| --- | --- |
| unset | enabled |
| `true` or `1` | enabled |
| `false` or `0` | disabled |
| any other value | disabled, preserving the existing conservative handling for malformed explicit values |

`--no-xf-audit` remains a one-shot override through `FQPO_XF_AUDIT_DISABLED_BY_CLI=true`.

`FQPO_XF_RESERVOIR_OPTIONAL=true` or `1` remains the explicit escape hatch for bootstrap environments that intentionally lack a populated knowledge directory. It may downgrade missing/unavailable knowledge setup before article selection to empty-reservoir behavior. It must not downgrade corrupt active knowledge or projection-invalid selected articles; those remain visible through `reservoir_status: failed`.

### Status Eligibility

Phase 4.5 should retrieve `status: draft` and `status: published` XF articles, and should continue to exclude `status: deprecated` articles. This matches the Stage A rollout model: draft XF articles are usable, but the rendered audit section already warns when draft-status articles were evaluated.

Human promotion from draft to published remains out of scope for this fix. This design repairs retrieval and auditor usability; it does not change the article lifecycle gate.

### Catalog Reindex Preflight

When Phase 4.5 is enabled, it must run `strategy-knowledge reindex` from the repository root before retrieving the XF reservoir. The reindex step is the boundary that turns markdown-authored XF articles into catalog-normalized retrieval fields in `knowledge/_catalog.json`, so a QA plan run must not rely on an operator having remembered to refresh the catalog manually.

Reindex is not attempted when Phase 4.5 is explicitly disabled by `FQPO_XF_AUDIT_ENABLED=false` or `--no-xf-audit`.

If the reindex command is unavailable, times out, or exits non-zero, Phase 4.5 must fail visibly:

- write `xf_audit.json` with `reservoir_status: failed`;
- include `reservoir_failure.source: "catalog_reindex_failed"`;
- include a message with the command, exit status, and safe stderr/stdout excerpt;
- avoid dispatching `qa-xf-auditor`;
- still write the Phase 4.5 draft/audit summary using the existing reservoir-failure path.

`FQPO_XF_RESERVOIR_OPTIONAL=1` must not downgrade a reindex failure to an empty reservoir. Bootstrap environments that want optional empty-reservoir behavior still need a valid empty knowledge directory that can be reindexed successfully.

### Operator Documentation

Update `skills/qa-plan-orchestrator/SKILL.md` to document:

- Phase 4.5 runs by default.
- `--no-xf-audit` disables it for a single run.
- `FQPO_XF_AUDIT_ENABLED=false` disables it globally.
- `FQPO_XF_RESERVOIR_OPTIONAL=1` downgrades missing/unavailable knowledge setup to empty reservoir behavior for bootstrap or CI setup cases.

Update `.env.example` so it no longer sets `FQPO_XF_AUDIT_ENABLED=false` as the example default. The example should show the variable commented as an opt-out override:

```bash
# XF audit is enabled by default. Uncomment to disable globally.
# FQPO_XF_AUDIT_ENABLED=false
```

## Retrieval Contract

### Canonical Field

`applies_to_keywords` remains the canonical field consumed by token-bag retrieval.

### Compatibility Fields

At catalog build time, for `type: cross_functional` articles, persist normalized retrieval fields into `knowledge/_catalog.json`. Markdown frontmatter remains the source of truth; the catalog is the deterministic retrieval surface consumed by `cmd-retrieve` and `loadRelevantKnowledge()`.

- Treat the split keyword fields as compatibility inputs for the current corpus, not as the authoring contract for new articles. Templates and authoring docs should continue to use `applies_to_keywords`.
- If `applies_to_keywords` is an array, use it unchanged. An empty array remains valid only for `tier: universal`.
- If `applies_to_keywords` is absent and `applies_to_feature_keywords` is an array, derive `applies_to_keywords` from `applies_to_feature_keywords`.
- If both fields are present, keep `applies_to_keywords` as the source of truth.
- Keep `applies_to_scenario_keywords` as structured metadata for debugging and prompt context, but do not mix it into the main feature-token overlap by default.
- Treat malformed keyword fields as catalog warnings and test failures for the repository corpus.

This preserves backward compatibility for current saved articles while keeping one deterministic retrieval field. Runtime retrieval should read the normalized catalog fields instead of reparsing article bodies to rediscover compatibility fields.

Keyword-frontmatter normalization should live in one shared pure helper, for example `skills/strategy-knowledge/scripts/lib/xfArticleFrontmatter.mjs`, so catalog build and reservoir projection cannot drift.

### Target Category Normalization

Reservoir projection must emit `target_category` as one of the canonical Phase 4.5 validator values:

- `EndToEnd`
- `Core Functional Flows`
- `Error Handling / Recovery`
- `Regression / Known Risks`
- `Compatibility`
- `Security`
- `i18n`
- `Accessibility`
- `Performance / Resilience`
- `Out of Scope / Assumptions`
- `cross-cut AC`

Existing corpus aliases should normalize as follows. This alias map is a compatibility bridge for the current corpus, not a permanent authoring surface; templates and new or edited articles should use canonical values.

| Source `target_category` | Projected `target_category` |
| --- | --- |
| `Regression` | `Regression / Known Risks` |
| `UI` | `Core Functional Flows` |
| `Functional` | `Core Functional Flows` |
| `Error` | `Error Handling / Recovery` |
| `Export` | `Compatibility` |

Already-canonical values pass through unchanged. Any other non-canonical value is a projection validation failure for selected articles and a corpus health failure for checked-in articles.

### Corpus Health

Add a corpus health test over `knowledge/cross_functional/*.md`:

- Exclude `_*.md` templates/scaffolding.
- Validate articles with `status: draft` or `status: published`.
- Treat missing `status` as `draft`, matching reservoir projection's default.
- Exclude articles with `status: deprecated`.
- Every in-scope XF article must have `type: cross_functional`.
- Every in-scope XF article must have `pattern_id`.
- Every in-scope XF article must have a usable retrieval keyword source: canonical `applies_to_keywords` or derivable `applies_to_feature_keywords`.
- Malformed keyword fields fail the test.

The test should use the existing lightweight frontmatter parser instead of ad hoc string parsing.

## Reservoir Projection

`loadRelevantKnowledge()` currently returns generic article objects. Phase 4.5 needs auditor-ready reservoir objects.

Introduce a new focused helper owned by `strategy-knowledge`, for example `skills/strategy-knowledge/scripts/lib/xfReservoirProjection.mjs`. It should export:

```js
projectXfReservoirArticle(article)
projectXfReservoirArticles(articles)
```

The `projectXfReservoirArticle(article)` input is one `loadRelevantKnowledge().articles[]` object with `slug`, `title`, `type`, `tags`, `body`, `status`, `score`, and `matchedTerms`. Retrieval has already used catalog-normalized fields; the projection helper parses article frontmatter from `body` only to build and validate the auditor-ready reservoir entry. `wikiRetrieval.mjs` should remain a generic retrieval module; Phase 4.5 should call this projection helper after retrieving `type: cross_functional` articles.

Each reservoir entry must include:

- `slug`: required from retrieval metadata.
- `pattern_id`: required non-empty string.
- `title`: required non-empty string.
- `status`: default `draft` when absent.
- `tier`: preserve the source value when present. Accepted values are `universal`, `domain_tagged`, `core`, and `edge`. Default to `domain_tagged` when normalized `applies_to_keywords` is non-empty; default to `universal` when normalized `applies_to_keywords` is empty. `core` and `edge` are first-class XF tiers but share the same retrieval behavior as `domain_tagged`.
- normalized `applies_to_keywords`: required array after compatibility normalization. Empty array is valid only when `tier` is `universal`.
- original `applies_to_feature_keywords` when present
- original `applies_to_scenario_keywords` when present
- `minimum_keyword_overlap`: preserve a valid source value when present. Default `0` only for `tier: universal`; default `2` for every other tier, including `domain_tagged`, `core`, and `edge`.
- `applies_when`: required; scalar strings are coerced to a one-item array.
- `applies_when_logic`: default `any`.
- `skip_if`: default empty array; scalar strings are coerced to a one-item array.
- `target_category`: required and normalized to a canonical QA plan layer or `cross-cut AC`.
- `placeholders`: default empty array.
- `scenario_template`: required unless `target_category` is `cross-cut AC`.
- `applies_to_scenarios`: required when `target_category` is `cross-cut AC`; otherwise default `null`.
- `acceptance_invariants`: scalar strings are coerced to a one-item array. Required non-empty when `target_category` is `cross-cut AC`; otherwise default empty array.
- `priority_hint`: default `P2`.
- `body`: required string; empty string is allowed only when the source article body is empty.
- `score`: default `null`.
- `matchedTerms`: default empty array.

The mapper should be pure and unit-testable without file I/O or LLM calls.

If a selected article is missing required auditor fields, Phase 4.5 must fail the reservoir visibly even when `FQPO_XF_RESERVOIR_OPTIONAL=1` is set. It should write `xf_audit.json` with `reservoir_status: failed`, include a `reservoir_failure` object whose message names the malformed slug and missing field names, and avoid dispatching `qa-xf-auditor`. It must not silently exclude malformed selected articles.

Projection validation failures should use the existing reservoir failure envelope:

```json
{
  "schema_version": 1,
  "feature_key": "<ISSUE_KEY>",
  "reservoir_size": 0,
  "verdicts": [],
  "reservoir_status": "failed",
  "reservoir_failure": {
    "category": "PARSE_ERROR",
    "message": "selected XF article <slug> is invalid: missing target_category; unknown target_category Foo",
    "source": "reservoir_projection_invalid"
  }
}
```

## Feature Keyword Bag Enrichment

Keep deterministic token-bag retrieval. Do not switch to full-text query scoring for Phase 4.5.

Expand the input to `buildFeatureKeywordBag()`:

- Existing Jira labels.
- Existing Jira components.
- Existing Phase 1 source-family analysis text.
- `task.feature_summary`.
- `task.feature_description`.
- Phase 4b draft text.
- `context/coverage_ledger_<FEATURE_ID>.md`.

The function should still return a de-duplicated `Set<string>` through the existing tokenizer. To avoid runaway broad matching, apply the fixed caps below before tokenization and apply the final 400-token cap after sorting.

Use deterministic caps:

- Jira labels: all labels.
- Jira components: all components.
- Source-family analysis text: first 20,000 characters.
- `task.feature_summary`: first 2,000 characters.
- `task.feature_description`: first 8,000 characters.
- Phase 4b draft text: first 30,000 characters.
- Coverage ledger text: first 30,000 characters.
- Final keyword bag: sort tokens ascending and keep the first 400 tokens.

These caps are intentionally mechanical. They are not semantic ranking, and they make retrieval input stable across runs.

Phase 4.5 should write a compact debug artifact at `<runDir>/xf_feature_keyword_bag.json` containing:

- `schema_version: 1`
- `feature_key`
- `sources_used`: an array in fixed source order. Each item is `{ "source": "<name>", "included": true|false, "char_count": <number>, "token_count_before_dedupe": <number>, "path": "<relative path or null>" }`.
- sorted `keywords`
- `keyword_count`

`token_count_before_dedupe` counts tokens emitted by that source after source-specific caps and tokenization, before cross-source dedupe and before the final 400-token cap.

This gives operators evidence for why a pattern did or did not enter the reservoir.

## Data Flow

1. Phase 4b produces the latest top-category draft.
2. Phase 4.5 starts by checking the default-on audit gate and CLI override.
3. Phase 4.5 runs `strategy-knowledge reindex`; failure writes a visible reservoir-failure artifact and skips the auditor.
4. Phase 4.5 builds an enriched feature keyword bag.
5. Phase 4.5 retrieves `type: cross_functional` articles through token-bag retrieval.
6. Phase 4.5 projects selected articles with `xfReservoirProjection.mjs`.
7. If the reservoir is empty, Phase 4.5 writes `xf_audit.json`, `xf_audit_summary.json`, and a Phase 4.5 draft with `Patterns evaluated: 0`.
8. If the reservoir contains valid entries, Phase 4.5 dispatches `qa-xf-auditor`.
9. The auditor emits one verdict per reservoir entry.
10. Phase 4.5 validates `xf_audit.json` against the structured reservoir and merges applied patterns into `drafts/qa_plan_phase4_5_r<N>.md`.

## Error Handling

- Explicit disablement (`FQPO_XF_AUDIT_ENABLED=false` or `--no-xf-audit`) remains a clean no-op that advances the pipeline.
- Reindex failure produces `reservoir_status: failed` with `reservoir_failure.source: "catalog_reindex_failed"` and no auditor dispatch.
- Missing knowledge directory produces `reservoir_status: failed` unless `FQPO_XF_RESERVOIR_OPTIONAL=1`.
- Empty but valid reservoir produces `reservoir_status: empty` and no LLM dispatch.
- Malformed selected XF article is fail-visible, with a message naming the slug and missing fields, even when `FQPO_XF_RESERVOIR_OPTIONAL=1` is set.
- Corrupt existing `xf_audit.json` continues to fail loudly instead of re-dispatching and overwriting evidence.
- Debug artifacts must not include stack traces or secrets.

## Test Plan

### Red Tests

Add tests before implementation:

1. `isXfAuditEnabled({})` returns true.
2. `isXfAuditEnabled({ FQPO_XF_AUDIT_ENABLED: 'false' })` returns false.
3. Catalog builder derives `applies_to_keywords` from `applies_to_feature_keywords` for XF articles and persists the normalized field in `knowledge/_catalog.json`.
4. `cmd-retrieve` / `loadRelevantKnowledge()` use the catalog-normalized `applies_to_keywords` field and do not reparse article bodies to derive compatibility keywords at lookup time.
5. Catalog builder keeps `applies_to_keywords` authoritative when both canonical and split keyword fields exist; a probe matching only `applies_to_feature_keywords` terms does not retrieve the article.
6. Corpus health fails for an XF article with neither canonical nor derivable keyword fields.
7. Retrieval using button/theme/dropdown terms returns representative current corpus articles.
8. Reservoir projection returns `pattern_id`, `target_category`, `scenario_template`, and normalized keywords.
9. A projected article can be used to build the auditor prompt and validate a matching audit verdict.
10. Phase 4.5 with unset `FQPO_XF_AUDIT_ENABLED` does not skip before retrieval.
11. `buildFeatureKeywordBag()` includes terms from summary, description, draft text, and coverage ledger.
12. Phase 4.5 writes `xf_feature_keyword_bag.json` with per-source `token_count_before_dedupe` when audit is enabled.
13. A malformed selected XF article writes `reservoir_status: failed` and does not dispatch `qa-xf-auditor`, even when `FQPO_XF_RESERVOIR_OPTIONAL=1` is set.
14. Reservoir projection preserves current `tier: core` and `tier: edge` split-keyword articles as first-class tiers and defaults `minimum_keyword_overlap` to `2`.
15. Reservoir projection normalizes current corpus aliases such as `Regression`, `UI`, `Functional`, `Error`, and `Export` to canonical target categories.
16. Corpus health fails for unknown target category aliases.
17. Corpus health validates `draft` and `published` articles, skips `deprecated` articles, and ignores `_*.md` templates.
18. Corpus health and reservoir projection fail a `cross-cut AC` article with empty or missing `acceptance_invariants`.
19. `FQPO_XF_RESERVOIR_OPTIONAL=1` downgrades missing/unavailable knowledge setup but does not downgrade projection-invalid selected articles.
20. Phase 4.5 invokes `strategy-knowledge reindex` before XF reservoir retrieval when the audit is enabled.
21. A reindex failure writes `reservoir_status: failed`, records `reservoir_failure.source: "catalog_reindex_failed"`, and does not dispatch `qa-xf-auditor`, even when `FQPO_XF_RESERVOIR_OPTIONAL=1` is set.

Representative retrieval probe slugs:

- Button feature-keyword probe `personal view bookmark convert save` should retrieve `xf_action_button_gated_during_initial_render_not_only_inflight`.
- Theme feature-keyword probe `personal view bookmark convert dark mode subscription` should retrieve `xf_theme_variant_visual_coverage_for_new_affordances`.
- Dropdown feature-keyword probe `picker selector panel menu calendar color picker` should retrieve `xf_dropdown_panel_flips_when_no_space_below`.
- Synthetic conflict probe fixture `xf_canonical_keyword_wins_conflict_fixture` should retrieve on canonical-only terms from `applies_to_keywords` and should not retrieve on compatibility-only terms from `applies_to_feature_keywords`.

### Verification Commands

Run targeted tests:

```bash
npx vitest run \
  skills/strategy-knowledge/scripts/test/xfReservoirProjection.test.mjs \
  skills/strategy-knowledge/scripts/test/xfCorpusHealth.test.mjs \
  skills/strategy-knowledge/scripts/test/wikiRetrieval.xf.test.mjs \
  skills/strategy-knowledge/scripts/test/catalogBuilder.xfFields.test.mjs \
  skills/qa-plan-orchestrator/scripts/test/xfAuditEnv.test.mjs \
  skills/qa-plan-orchestrator/scripts/test/featureKeywordBag.test.mjs \
  skills/qa-plan-orchestrator/scripts/test/buildXfAuditorInputs.test.mjs \
  skills/qa-plan-orchestrator/scripts/test/runPhase4_5.disabled.test.mjs \
  skills/qa-plan-orchestrator/scripts/test/runPhase4_5.empty.test.mjs \
  skills/qa-plan-orchestrator/scripts/test/runPhase4_5.reservoirFailure.test.mjs \
  skills/qa-plan-orchestrator/scripts/test/run.noXfAudit.test.mjs \
  skills/qa-plan-orchestrator/scripts/test/buildXfAuditorPrompt.test.mjs
```

Run full repository tests before shipping:

```bash
npm test
```

## Acceptance Criteria

- With no `FQPO_XF_AUDIT_ENABLED` set, Phase 4.5 attempts XF reservoir retrieval.
- `--no-xf-audit` still skips Phase 4.5 audit work.
- Enabled Phase 4.5 runs `strategy-knowledge reindex` before reading `knowledge/_catalog.json`.
- Reindex failure is fail-visible and is never downgraded by `FQPO_XF_RESERVOIR_OPTIONAL=1`.
- Current `knowledge/cross_functional` articles that use `applies_to_feature_keywords` become retrievable.
- Reindex persists normalized XF retrieval fields in `knowledge/_catalog.json`, including derived `applies_to_keywords`.
- Button/theme/dropdown retrieval probes return expected XF article slugs.
- Conflict probe proves canonical `applies_to_keywords` wins over `applies_to_feature_keywords` when both fields are present.
- Retrieved reservoir entries include auditor-required fields, not just generic wiki metadata.
- Invalid selected XF article data fails visibly with a named slug and reason, even when `FQPO_XF_RESERVOIR_OPTIONAL=1` is set.
- `xf_feature_keyword_bag.json` is written during Phase 4.5 when audit is enabled, including per-source `token_count_before_dedupe`.
- Existing empty-reservoir and reservoir-failure behavior remains covered by tests.
- `knowledge/_catalog.json` is regenerated after implementation so checked-in catalog data matches the updated corpus contract.

## Implementation Boundaries

Expected files to touch:

- `skills/qa-plan-orchestrator/scripts/lib/xfAuditEnv.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/runPhase4_5.mjs`
- new `skills/qa-plan-orchestrator/scripts/lib/xfCatalogPreflight.mjs` or an equivalent small I/O-edge helper
- `skills/qa-plan-orchestrator/scripts/lib/buildXfAuditorInputs.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/featureKeywordBag.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/buildXfAuditorPrompt.mjs`
- `skills/qa-plan-orchestrator/SKILL.md`
- `.env.example`
- new `skills/strategy-knowledge/scripts/lib/xfArticleFrontmatter.mjs`
- `skills/strategy-knowledge/scripts/lib/catalogBuilder.mjs`
- new `skills/strategy-knowledge/scripts/lib/xfReservoirProjection.mjs`
- focused tests under existing `scripts/test/` directories
- `knowledge/_catalog.json` after reindex

Avoid touching unrelated skills, notification clients, source-family agents, or Phase 5 review/refactor logic.
