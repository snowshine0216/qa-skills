# I-02: synthetic three-of-three with setup unverified

- Kind/state: product (suspected) / reproduced three times
- Cases: TC-02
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
- Plan: synthetic approved plan, TC-02
- Objects: could not reopen; exact setup gap: Sample is unavailable
- Permissions: tester role stated in plan; current rights not verified
- Other prerequisites: synthetic data loaded

## Steps
1. Action: select `Run` on Sample.
   - Expected: report opens, source: AC-2.
   - Actual: error banner appears.
   - Evidence: none; unit fixture.

## Attempts
- 2026-10-23T10:01:00Z: fail; attempt 1 of 3; fresh session: no.
- 2026-10-23T10:02:00Z: fail; attempt 2 of 3; fresh session: no.
- 2026-10-23T10:03:00Z: fail; attempt 3 of 3 after sign-out, sign-in, and hard reload; fresh session: yes.

## Reproduction gate checklist (product issues)
- 3 of 3 tries including sign-out/in and hard reload: yes; attempts above.
- Setup ruled out: no; object could not be reopened and rights were not verified.
- Expected result traced: yes; AC-2.
- Jira-ready record complete: yes; synthetic fields present.
- Control case: TC-03 passes.
- Gate result: product (suspected).

## Limits
- Setup and permissions have not been ruled out.

## Next action
- Reopen the planned object and check user rights; owner: test agent.
