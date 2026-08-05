# Semantic evaluator rubric v1

- `full`: executable coverage of the same obligation, including applicable setup, action or transition, observable oracle, and named boundary or route dimensions.
- `partial`: the same core behavior is exercised, but at least one applicable setup, action, oracle, boundary, or route dimension is omitted or weakened.
- `missing`: there is no executable candidate scenario for the obligation, or the candidate only mentions the topic without the required action and oracle.
- `skipped`: the reference is explicitly non-executable or exclusion metadata and the candidate records the same evidence-backed exclusion. Cost, difficulty, or absent candidate detail never justifies this verdict.

For each row emit `reference_id`, `verdict`, and a concise evidence-based `rationale`.
