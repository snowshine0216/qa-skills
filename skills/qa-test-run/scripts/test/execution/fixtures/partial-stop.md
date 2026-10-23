# B-02: Owner stopped remaining work

Contract example only: timestamps, observations, and screenshot paths below are
hypothetical prior records, not evidence of a live browser run by this test.

- Kind/state: blocker / blocked
- Cases: TC-01
- Case result: blocked
- Seen: 0 of 1 actual attempts
- Stopped cases: TC-01, after step 1; resume step 2 after owner restores scope.
- Reason: owner excluded remaining work after the report was verified.

## Steps
1. Action: Open the report.
   - Timestamp: 2026-10-23T09:34:12+08:00
   - Expected: report title is Counter.
   - Actual: report title is Counter.
   - Evidence: `evidence/TC-01-step-1.png` (hypothetical existing screenshot)
2. Action: not attempted — apply the Region filter.
   - Expected: only West rows appear.
   - Actual: not observed
   - Evidence: none; owner stopped work before step 2.

## Attempts
- 2026-10-23T09:34:12+08:00: attempt 1; step 1 verified in the existing session; stopped before step 2. Actual attempt count: 1.

## Next action
- Owner restores scope; runner resumes TC-01 at step 2, retaining step 1 evidence.
