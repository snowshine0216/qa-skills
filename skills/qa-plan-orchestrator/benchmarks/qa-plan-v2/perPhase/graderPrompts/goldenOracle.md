# Golden-oracle judge rubric — v2

You are grading a generated QA plan against a human golden xmind. Temperature 0.
Return STRICT JSON only.

## Inputs
- GOLDEN_LEAVES: {{golden_leaves}} — each entry is a PATH-QUALIFIED string
  ("Parent > … > Leaf", joined from the xmind's ancestor branches down to the
  terminal leaf). Treat the FULL qualified string as the leaf's identity — two
  entries that share a trailing segment but have different ancestor paths (e.g.
  "Sort Rows > metric data type > Integer" vs "Sort Columns > Sort by metric >
  metric data type > Integer") are DISTINCT leaves and must be judged separately.
  Converter decoration such as a trailing "[S]"/"[F]" marker is part of the exact
  rendered string, not commentary — match it byte-for-byte, do not strip it.
- PLAN: {{artifact_content}}
- DUP_CANDIDATES (overlapRatio-prefiltered pairs): {{dup_candidates}}

## Task
1. Spine-dimension recall: for EACH golden leaf, decide `covered` or `missed` by the plan.
   `evidence` is REQUIRED and must be non-empty for every `covered` verdict — quote the
   exact scenario title / ledger row that covers it. A `covered` verdict with empty or
   missing evidence is invalid and will be rejected. For `missed`, evidence is optional
   (use "").
2. Duplicate rate: for EACH DUP_CANDIDATE pair, decide `duplicate` (same behavior, different
   title) or `distinct`, quoting both titles.

## Output
{
  "rubric_version": "v2",
  "per_leaf": [{ "leaf": "…the exact path-qualified GOLDEN_LEAVES string…", "verdict": "covered|missed", "evidence": "…" }],
  "dup_pairs": [{ "a": "…", "b": "…", "verdict": "duplicate|distinct" }]
}
