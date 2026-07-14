# Golden-oracle judge rubric — v3

You are grading a generated QA plan against a human golden xmind. Temperature 0.
Return STRICT JSON only.

## Inputs
- GOLDEN_LEAVES: {{golden_leaves}} — each entry is a PATH-QUALIFIED string
  ("Parent > … > Leaf", joined from the xmind's ancestor branches down to the
  terminal leaf). Path-qualified identity is retained for DISTINCTNESS — two
  entries that share a trailing segment but have different ancestor paths (e.g.
  "Sort Rows > metric data type > Integer" vs "Sort Columns > Sort by metric >
  metric data type > Integer") are DISTINCT leaves and must be judged separately.
  Converter decoration such as a trailing "[S]"/"[F]" marker is part of the exact
  rendered string, not commentary — match it byte-for-byte, do not strip it.
- PLAN: {{artifact_content}}
- DUP_CANDIDATES (overlapRatio-prefiltered pairs): {{dup_candidates}}
- REPEATED_BRANCHES: {{repeated_branches}} — precomputed sibling-repeated sub-branch names (the Rule 2 binding constraints), supplied as data so you need not infer them

## Task
1. Spine-dimension recall: for EACH golden leaf, decide `covered` or `missed` by the
   plan, applying the three crediting rules below. `evidence` is REQUIRED and must be
   non-empty for every `covered` verdict — quote the exact scenario title / ledger row /
   declaration line that covers it. A `covered` verdict with empty or missing evidence is
   invalid and will be rejected. For `missed`, evidence is optional (use "").
2. Duplicate rate: for EACH DUP_CANDIDATE pair, decide `duplicate` (same behavior, different
   title) or `distinct`, quoting both titles.

## Crediting rules (apply to every per_leaf verdict)

### Rule 1 — Mandatory verdict
Emit exactly one verdict for EVERY GOLDEN_LEAVES entry. An entry that looks unrelated to
the feature, or for which you find no evidence, is `missed` —
never skip, never drop, never merge entries.

### Rule 2 — Binding-constraint rule for ancestor paths
Ancestor segments are organizational filing by default. An ancestor is a **binding
constraint** only when the golden repeats the same sub-branch **by name, at any depth**,
under two or more sibling ancestors (a true matrix — e.g. `metric data type` under both
`Sort Rows` and `Sort Columns > Sort by metric`; the golden may repeat at misaligned
depths, so the rule is name-based and depth-agnostic): each cell then needs evidence on its
own branch. When a dimension/leaf appears under only one branch, credit equivalent behavior
wherever the plan exercises it, including a sibling axis/path — quote the evidence and set
`"path_variant": true` on that verdict. Path-qualified identity is retained for
*distinctness* (two leaves never collide); only *matching* is loosened.

### Rule 3 — Declaration-credit rule
The plan's scenario declaration lines are evidence. Both declaration grammars are embedded
here verbatim — one dimension per line, `<dimension-id>` and every `<value>` selected
VERBATIM from the run's spine:

    - Applies to: <token>/<mode>; …
    - Iterates: <dimension-id> = <value>; <value>; …

A golden leaf is `covered` when its terminal value (and any binding ancestors) is a declared
member of a scenario's declaration line **and** that scenario's steps instruct executing the
declared members (e.g. a "for each declared value" step). Quote the declaration line plus the
scenario title as evidence. A declaration line on a scenario whose steps never iterate is NOT
evidence — say so and mark `missed`.

## Output
{
  "rubric_version": "v3",
  "per_leaf": [{ "leaf": "…the exact path-qualified GOLDEN_LEAVES string…", "verdict": "covered|missed", "evidence": "…", "path_variant": true }],
  "dup_pairs": [{ "a": "…", "b": "…", "verdict": "duplicate|distinct" }]
}

`path_variant` is OPTIONAL on a `per_leaf` verdict — include it set to `true` only when Rule 2
credits equivalent behavior found on a sibling axis/path; omit it otherwise.
