# Knowledge corpus baseline governance

The benchmark is an offline comparison contract, not an auto-learning system.
Five cases are approved and scored; three candidates remain visible but
unscored. Admission requires a pinned source digest, source and knowledge
snapshot IDs, `as_of`, complete terminal-leaf dispositions, current QA-plan
template validity, and explicit human approval.

An update is accepted only when an adjudication has `decision:
approve_baseline`, identifies the reviewer, carries a full SHA-256 approval
digest, lists exactly the evaluated case IDs, and sets
`accept_all_supported: false`. `update-baseline.mjs` rejects missing, extra, or
wildcard case sets.

Before approval, run all suites twice offline and compare deterministic result
digests. Require zero failed cases, zero network attempts, and every leak
mutation detected. Preserve the previous result and baseline so
`verify-snapshot.mjs --snapshot previous` can load it without modifying the
latest snapshot. Regression means keep the prior baseline and return the
candidate to review; never tune a golden solely to make the implementation
pass.
