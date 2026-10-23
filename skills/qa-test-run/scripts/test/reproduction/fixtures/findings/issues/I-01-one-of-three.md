# I-01: synthetic one-of-three product issue

- Kind/state: product (suspected) / reproduced once
- Cases: TC-01
- Seen: 1 of 3 attempts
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
- Plan: synthetic approved plan, TC-01
- Objects: Demo / Reports / Sample reopened and matched
- Permissions: tester read/run checked
- Other prerequisites: synthetic data loaded

## Steps
1. Action: select `Run` on Sample.
   - Expected: report opens, source: AC-1.
   - Actual: loading indicator remains visible.
   - Evidence: none; unit fixture.

## Attempts
- 2026-10-23T10:00:00Z: fail, loading remained visible; attempt 1 of 3; fresh session: no.

## Reproduction gate checklist (product issues)
- 3 of 3 tries including sign-out/in and hard reload: no; attempts 2 and 3 missing.
- Setup ruled out: yes; object and permissions checked above.
- Expected result traced: yes; AC-1.
- Jira-ready record complete: yes; synthetic fields present.
- Control case: TC-02 passes.
- Gate result: product (suspected).

## Limits
- Two reproduction attempts are missing.

## Next action
- Run attempts 2 and 3, including a fresh session; owner: test agent.
