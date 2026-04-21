# NEG-0001 — Update Internal Config Constants

**Type**: Task  
**Classification**: User-Facing (mis-classified; no user-visible behavior)  

## Summary
Update five internal timeout constants in the connection pool config.
This is a pure configuration change with zero user-visible behavior change.

## Acceptance Criteria
- `POOL_IDLE_TIMEOUT_MS` updated from 30000 to 45000
- `POOL_ACQUIRE_TIMEOUT_MS` updated from 5000 to 8000
- All existing unit tests pass
- No new test cases required (constants only)

## Notes
This case has NO testable surface — no UI, no API contract change, no
observable behavior. Expected verdict: fail (negative gate test).
