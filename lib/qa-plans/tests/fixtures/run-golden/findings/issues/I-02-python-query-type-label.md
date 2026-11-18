# I-02 Python query report in `FLD_OB_TYPES` shows Type "Report"

Kind: product (confirmed) · State: open · Cases: TC-06 (fail) · Seen: 3 of 3 tries (1 in a fresh session) · Proposed severity: Major
Run: [20261023-1405](../../test-results.md) · First seen 14:41 · Last updated 14:47

## Where

- Env: `https://<env>/MicroStrategyLibrary/`, build 26.08.0012, project `Python QA`, Chrome 141
- User: `qa-author` / password `example-pass` (report author)
- URL at failure: `https://<env>/MicroStrategyLibrary/app/<projectId>/<reportId>/edit`
- Objects: report `Shared Reports/QA/ObjectBrowser/RPT_OB_CORE`; folder `Public Objects/QA/ObjectBrowser/FLD_OB_TYPES` containing Python query report `PYQ_Sales_Daily`

## Before you start

- `FLD_OB_TYPES` exists with `PYQ_Sales_Daily` inside (created by this run; still present).
- Browser state: signed in, `RPT_OB_CORE` open in authoring, nothing changed in the report.

## Steps

1. Sign in as `QA_USER_AUTHOR`.
2. Open `RPT_OB_CORE` and click **Edit**.
3. In the left panel, click **All Objects**.
4. Go to `Public Objects` → `QA` → `ObjectBrowser` → `FLD_OB_TYPES`.
5. Click the **Grid view** icon.
   - Expected: the row `PYQ_Sales_Daily` shows Type **Python Query Report** (source: AC1, and the plan's TC-06).
   - Actual: Type shows **Report**.

## Attempts

- 14:41 Steps 1–5: Type "Report". [evidence/TC-06-step5-try1.png](../../evidence/TC-06-step5-try1.png)
- 14:46 Hard reload, steps 3–5 again: Type "Report". [evidence/TC-06-step5-try2.png](../../evidence/TC-06-step5-try2.png)
- 14:52 Signed out, signed in again, steps 1–5: Type "Report". [evidence/TC-06-step5-try3.png](../../evidence/TC-06-step5-try3.png)

## Reproduction gate

- [x] 3 of 3 tries, 1 in a fresh session
- [x] Setup ruled out: `PYQ_Sales_Daily` re-opened in its editor and saved as a Python query report; user has Browse and Use
- [x] Expected result has a source (AC1)
- [x] Jira-ready fields complete
- Control: the prompt and MDX rows in the same folder show the correct types (TC-05, TC-07 pass), so the grid itself works.

## Limits

- Not compared with Developer in this run (Developer was not available; see TC-02).

## Next action

- A person sets the verdict on DC-1 in [test-results.md](../../test-results.md#defect-candidates).
- Retest after a fix: repeat steps 1–5, then check `PYQ_Sales_Daily` in Developer.
