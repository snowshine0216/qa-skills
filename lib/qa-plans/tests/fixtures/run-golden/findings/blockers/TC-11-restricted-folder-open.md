# TC-11 blocker: `QA_USER_LIMITED` can open `FLD_OB_ALT/Restricted`

Kind: setup · State: open · Cases: TC-11 (blocked) · Stopped at: step 1
Run: [20261023-1405](../../test-results.md) · First seen 14:58

## Where

- Env: `https://<env>/MicroStrategyLibrary/`, build 26.08.0012, project Tutorial, Chrome 141
- User: `QA_USER_LIMITED` (env var; role: report author with limited folder rights)
- Objects: report `RPT_OB_CORE`; folder `Public Objects/QA/ObjectBrowser/ALT/Restricted`

## What stopped the case

TC-11 needs the access-denied message when the limited user opens `Restricted`. The folder opened normally, so the check could not be reached. This is a setup problem, not a product result.

## Done before stopping

1. Signed in as `QA_USER_LIMITED`. Opened `RPT_OB_CORE` → **Edit** → **All Objects**.
2. Went to `ALT` and opened `Restricted`. Expected: access denied. Actual: 4 objects listed.

Nothing was changed in the environment.

## To unblock

1. In Workstation, open `Restricted` → **Properties** → **Security**.
2. Remove **Browse** for `QA_USER_LIMITED` (or its group).
3. Re-run only TC-11; it starts a partial run.
