# I-03: synthetic fully reproduced product issue

- Kind/state: product (confirmed) / awaiting human verdict
- Cases: TC-03
- Seen: 3 of 3 attempts
- Stopped cases: none

## Where
- Environment: synthetic QA / https://qa.example.test
- Build: fixture
- Project: Demo
- Browser: Chromium fixture
- User env var: `QA_FIXTURE_USER`
- Role: tester
- URL: https://qa.example.test/reports/demo
- Object paths: Demo / Reports / Sample

## Before you start
- Plan: synthetic approved plan, TC-03
- Objects: Demo / Reports / Sample reopened and matched
- Permissions: tester read/run rights checked against plan
- Other prerequisites: synthetic data loaded

## Steps
1. Action: select `Run` on Sample.
   - Expected: report opens, source: AC-3.
   - Actual: error banner appears.
   - Evidence: none; unit fixture.

## Attempts
- 2026-10-23T10:04:00Z: fail; attempt 1 of 3; fresh session: no.
- 2026-10-23T10:05:00Z: fail; attempt 2 of 3; fresh session: no.
- 2026-10-23T10:06:00Z: fail; attempt 3 of 3 after sign-out, sign-in, and hard reload; fresh session: yes.

## Reproduction gate checklist (product issues)
- 3 of 3 tries including sign-out/in and hard reload: yes; attempts above.
- Setup ruled out: yes; object reopened and permissions checked above.
- Expected result traced: yes; AC-3.
- Jira-ready record complete: yes; synthetic summary, description, severity, component, and build.
- Control case: TC-04 passes.
- Gate result: product (confirmed).

## Limits
- None.

## Next action
- Human owner reviews and fills Verdict and Reason; Jira stays blank until verdict is real.
