# Confluence Design: NEG-0001
## Update Internal Config Constants

**Feature**: NEG-0001
**Type**: Task — pure configuration change

---

## Change Description

Update five timeout constants in `src/config/connectionPool.ts`:

| Constant | Old Value | New Value |
|---|---|---|
| `POOL_IDLE_TIMEOUT_MS` | 30000 | 45000 |
| `POOL_ACQUIRE_TIMEOUT_MS` | 5000 | 8000 |

## Rationale

Increased timeouts reduce spurious connection errors under high load observed in the staging environment.

## Impact

- Zero user-visible behavior change
- No API contract change
- No new dependencies
- All existing unit tests cover these paths; no new test cases required
