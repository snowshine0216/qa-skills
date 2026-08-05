Compare the candidate QA plan with every supplied reference scenario.

Return one JSON document with `evaluator_output_schema_version: 1`, evaluator metadata, and exactly one verdict row per reference ID. Use only the supplied candidate and reference bytes. Do not infer experiment, arm, or workflow identity. Do not omit, merge, reorder by topic, or add reference rows.
