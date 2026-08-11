---
pattern_id: xf_canonical_keyword_wins_conflict_fixture
title: Conflict probe — canonical applies_to_keywords beats applies_to_feature_keywords
applies_when: feature uses the conflict-fixture probe in retrieval tests
skip_if: production retrieval, never matches a real feature
scenario_template: "Synthetic test fixture. Do not consume in production."
placeholders: []
acceptance_invariants: [Retrieval prefers applies_to_keywords over applies_to_feature_keywords when both are present]
target_category: Regression / Known Risks
applies_to_keywords: [canonicalprobetoken]
applies_to_feature_keywords: [compatibilityonlytoken]
tier: domain_tagged
minimum_keyword_overlap: 1
type: cross_functional
status: draft
created_by: xf-retrieval-reliability-plan
version: 1
created_at: 2026-05-24T00:00:00.000Z
---
## Synthetic conflict fixture

This article exists solely to anchor the canonical-vs-compatibility retrieval probe.
It must retrieve on `canonicalprobetoken` but NOT on `compatibilityonlytoken`.
