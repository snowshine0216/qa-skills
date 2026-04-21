# NUF-0001 — Internal API Rate-Limiting Middleware

**Type**: Feature  
**Classification**: Non-User-Facing  

## Summary
Add rate-limiting middleware to all internal REST APIs. Prevents abuse from
internal tooling, enforces fair use between teams, and provides quota metrics
for the ops dashboard.

## Acceptance Criteria
- Each API family has a configurable token-bucket quota (requests/min)
- Requests exceeding quota receive HTTP 429 with Retry-After header
- Quota metrics are emitted to the ops telemetry pipeline
- Quota config is hot-reloadable without service restart
- Existing integration test suites pass unchanged

## Technical Notes
- Implemented as Express middleware, injected at the router layer
- Quota config stored in Redis with TTL-based hot reload
- No UI surface; ops dashboard reads the telemetry stream separately

## Constraints
- Must not change any public REST contract
- No new external dependencies (Redis already in infra)
