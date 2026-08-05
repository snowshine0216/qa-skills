# Stage 2 Router Review

Reviewed on 2026-08-05 against the focused `armExecution`, `workflow`, `planContract`, and `usage` fixtures.

- `analyze` and `draft` are mandatory route decisions.
- A structurally valid draft with all coverage-lens and journey dispositions terminates after two calls.
- Any named plan-contract gap selects `review`; blocking review findings select `refactor`.
- `recordCompletion` refuses a fifth completion after the four-call ceiling.
- Completed actions emit stage, step, gate, I/O, and LLM trace rows.
- The action report states the completed action, next action, concrete route reason, calls used/remaining, token value, and token source.
- Exact runtime counters remain exact. Missing or all-zero runtime counters fall back to estimated prompt/output tokens. Missing output is unmeasurable rather than zero.

Focused verification: 5 test files, 53 tests passed.
