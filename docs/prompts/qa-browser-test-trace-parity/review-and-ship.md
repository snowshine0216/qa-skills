Continue from `docs/handoffs/2026-08-01-qa-browser-test-trace-parity.md` in the
`codex/future-work-20260801` worktree. Read the handoff, progress ledger, approved plan, and
current Git diff before acting.

The implementation and BCIN-8194 P0 trace pilot are complete but uncommitted. First rerun the
recorded verifier command and inspect the finalized evidence bundle for run
`20260801T081000Z-f3033c81`. Confirm that the engineering verdict is `pass` with zero trace
violations while the product-test verdict remains honestly `blocked`. Do not mutate or rerun the
live pilot unless its evidence is invalid.

Review the code for trace completeness, durable `--scenario priority:P0` semantics, resume
safety, proxy handling, secret exposure, and post-completion lifecycle correctness. Run focused
tests for any review fixes and the documented repository gates before claiming success. Preserve
the archived obstacle run and all shared-output evidence. Never print profile passwords.

If and only if the operator asks to ship, use the `ship` skill to commit, push, and create a PR.
Do not merge a protected branch or clean the worktree without explicit authorization.
