# F-01: Synthetic session blocker

- Kind/state: blocker / open
- Cases: TC-02
- Stopped cases: TC-03
- Environment: local fixture at http://127.0.0.1:4173
- Build: local fixture
- Project: Synthetic
- Browser: Chromium 140
- User env var: `QA_FIXTURE_USER`
- Role: anonymous fixture user
- URL: http://127.0.0.1:4173/
- Object paths: local fixture / Counter fixture
- Prerequisites: page opened; no sign-in or product objects required

## Steps
1. Action: Click the exact **Increase** button.
   - Expected: visible count changes from 0 to 1, as required by the synthetic plan.
   - Actual: visible count stayed at 0.
   - Evidence: `evidence/TC-02-failure.png`

## Attempts
- 2026-10-23 09:34:12: first attempt; same browser session; recovery attempts 0/2.

## Limits
- The cause is unknown; no product conclusion is supported.

## Next action
- Restore the local fixture session and retry TC-02; keep TC-03 blocked by the shared cause.
