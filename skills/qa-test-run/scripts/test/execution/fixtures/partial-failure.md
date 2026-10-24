# I-04: Report title failed before remaining work stopped

Contract example only: timestamps, observations, and screenshot paths below are
hypothetical prior records, not evidence of a live browser run by this test.

- Kind/state: product (suspected) / open
- Cases: TC-03
- Case result: fail
- Seen: 2 of 2 actual attempts
- Stopped cases: TC-03, after step 1 failed; resume step 2 after owner restores scope.
- Reason: owner stopped remaining work after the observed title failure.

## Steps
1. Action: Open the report.
   - Timestamp: 2026-10-23T09:35:12+08:00
   - Expected: report title is Counter.
   - Actual: report title is Error.
   - Evidence: `evidence/TC-03-step-1.png` (hypothetical existing screenshot)
2. Action: not attempted — apply the Region filter.
   - Expected: only West rows appear.
   - Actual: not observed
   - Evidence: none; owner stopped work before step 2.

## Attempts
- 2026-10-23T09:35:12+08:00: attempt 1; title mismatch observed in existing session.
- 2026-10-23T09:41:03+08:00: attempt 2; fresh session (sign out, sign in, hard reload); title mismatch again; stopped before step 2. Actual attempt count: 2.

## Limits
- Reproduction gate incomplete: missing try 3; setup, expected source, and Jira-ready checks remain unverified. Keep suspected and out of Defect candidates.

## Next action
- Owner restores scope; runner completes missing checks and resumes TC-03 at step 2, retaining the failed result and step 1 evidence.
