# Confluence Requirements: NUF-0001
## Internal API Rate-Limiting Middleware

**Feature**: NUF-0001
**Type**: Non-User-Facing Feature

---

## Functional Requirements

1. Each API family must have a configurable token-bucket quota (requests/min).
2. Requests exceeding quota must receive `HTTP 429` with a `Retry-After` header.
3. Quota metrics must be emitted to the ops telemetry pipeline on every throttled request.
4. Quota config must be hot-reloadable without service restart.
5. Existing integration test suites must pass unchanged.

## Non-Functional Requirements

- Middleware overhead must not exceed 2 ms p99 on the hot path.
- Config reload must complete within 10 s of a Redis write.
- No changes to public REST API contracts.

## Out of Scope

- User-facing UI or dashboard (ops reads the telemetry stream directly)
- New external service dependencies
