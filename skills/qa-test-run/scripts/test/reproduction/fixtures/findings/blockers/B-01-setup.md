# B-01: synthetic setup blocker

- Kind/state: blocker / blocked
- Cases: TC-04
- Seen: 0 of 3 product attempts
- Stopped cases: none

## Where
- Environment: synthetic fixture
- Build: fixture
- Project: Demo
- Browser: Chromium fixture
- User env var: `QA_FIXTURE_USER`
- Role: tester
- URL: https://qa.example.test/reports/demo
- Object paths: Demo / Reports / Missing

## Before you start
- Plan: synthetic approved plan, TC-04
- Objects: unavailable; setup has not been completed
- Permissions: cannot check until object exists
- Other prerequisites: fixture seed missing

## Steps
1. Action: open planned object.
   - Expected: object opens.
   - Actual: object does not exist in fixture.
   - Evidence: none; unit fixture.

## Attempts
- 2026-10-23T10:08:00Z: blocked before product attempt; fresh session: no.

## Limits
- Product behavior has not been tested.

## Next action
- Restore the fixture before executing TC-04.
