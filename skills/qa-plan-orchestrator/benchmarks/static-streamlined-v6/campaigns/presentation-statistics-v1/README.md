# Presentation statistics v1 frozen inputs

This campaign makes the `BCIN-8194` `s4-repeat-r3-3` semantic-comparison
projection verifiable in a fresh clone. The original mutable artifacts were
captured under the primary checkout at
`output/qa-plan-orchestrator-static-streamlined-v6/BCIN-8194/runs/s4-repeat-r3-3/`.

Only the sanitized comparison and its digest receipt were promoted. Their
tracked paths, original mutable paths, and SHA-256 values are bound in
`campaign.json`. The receipt's `comparison_sha256` must equal the frozen
comparison hash before consumers project rows.

The presentation fixture projects every source row exactly as
`id = reference_id`, `expected = evaluator_1`, and
`observed = evaluator_2`. Human review confirmed the two-file allowlist and
the absence of credential material before publication. Reports remain
untracked mutable outputs under the benchmark's primary-checkout output root.
