# X-01: synthetic deliberately unrun manual case

- Kind/state: excluded / not run
- Cases: TC-05
- Seen: 0 of 0 attempts
- Stopped cases: none

## Where
- Environment: synthetic fixture
- Build: fixture
- Project: Demo
- Browser: Chromium fixture
- User env var: `QA_FIXTURE_USER`
- Role: tester
- URL: https://qa.example.test/admin
- Object paths: Demo / Admin / Audit

## Before you start
- Plan: synthetic approved plan, TC-05
- Objects: existing; not opened because the case is excluded
- Permissions: admin rights unavailable to this run
- Other prerequisites: human administrator required

## Steps
1. Action: not attempted — request an audit export.
   - Expected: administrator can download the export.
   - Actual: not observed; case was deliberately excluded.
   - Evidence: none; unit fixture.

## Attempts
- No product attempt; case deliberately unrun.

## Limits
- Administrator access is unavailable.

## Next action
- Ask the owner whether to schedule a human administrator run.
