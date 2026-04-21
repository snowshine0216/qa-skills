# Confluence Requirements: NEG-0001
## Update Internal Config Constants

**Feature**: NEG-0001
**Type**: Task

---

## Requirements

1. `POOL_IDLE_TIMEOUT_MS` must be updated from `30000` to `45000`.
2. `POOL_ACQUIRE_TIMEOUT_MS` must be updated from `5000` to `8000`.
3. All existing unit tests must continue to pass.
4. No new test cases are required (constants only — no testable surface).

## Out of Scope

- No user-facing changes
- No API contract changes
- No new external dependencies

## Notes

This is a negative gate test fixture: the change has no observable user-facing behavior,
so the expected QA plan verdict is `fail` (nothing testable to plan for).
