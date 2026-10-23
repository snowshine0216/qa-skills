# T-01: synthetic recovered tool issue

- Kind/state: tool / recovered
- Cases: TC-03
- Seen: 1 of 1 tool recovery
- Stopped cases: none

## Where
- Environment: synthetic fixture
- Build: fixture
- Project: Demo
- Browser: Chromium fixture
- User env var: `QA_FIXTURE_USER`
- Role: tester
- URL: https://qa.example.test/reports/demo
- Object paths: Demo / Reports / Sample

## Before you start
- Plan: synthetic approved plan, TC-03
- Objects: reopened and matched
- Permissions: checked
- Other prerequisites: none

## Steps
1. Action: click `Run`.
   - Expected: run starts.
   - Actual: automation clicked a stale target; retry succeeded.
   - Evidence: none; unit fixture.

## Attempts
- 2026-10-23T10:07:00Z: tool recovered; attempt 1 of 1; fresh session: no.

## Limits
- None.

## Next action
- Continue the case; never add this tool finding to Defect candidates.
