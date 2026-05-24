# MASTER-SPEC — XF Retrieval Reliability

**Mode:** spec
**Date:** 2026-05-24
**Source spec:** [`docs/superpowers/specs/2026-05-23-qa-plan-xf-retrieval-reliability-design.md`](../superpowers/specs/2026-05-23-qa-plan-xf-retrieval-reliability-design.md)
**Scope:** `qa-plan-orchestrator` Phase 4.5 and `strategy-knowledge` cross-functional retrieval

## Scope classification

This is a single-feature spec-mode run. N = 1.

| ID | Item | Class | Rationale |
|----|------|-------|-----------|
| 001 | XF retrieval reliability design (see source spec) | **IN** | Single coherent feature with detailed Acceptance Criteria, Test Plan, and bounded Implementation Boundaries. The five sub-areas (default-on audit, frontmatter normalization at catalog build, keyword bag enrichment, reservoir projection, smoke tests) all belong to one cross-cutting fix for the same retrieval contract. The Proposed Approach section of the source spec explicitly justifies a single change over a data-only migration. |

## Out of scope

None. All five sub-areas of the source spec are IN. See [SKIPPED.md](SKIPPED.md) (empty).

## Acceptance — pulled verbatim from source spec

(See [`items/001-spec.md`](items/001-spec.md) for the full source.)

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
