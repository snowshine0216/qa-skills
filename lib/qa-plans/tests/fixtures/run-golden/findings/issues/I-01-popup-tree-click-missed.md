# I-01 Popup-tree click on folder `ALT` missed once

Kind: tool · State: recovered · Cases: TC-04 (pass) · Seen: 1 of 1 run
Run: [20261023-1405](../../test-results.md) · First seen 14:22 · Last updated 14:23

## Where

- Env: `https://<env>/MicroStrategyLibrary/`, build 26.08.0012, project Tutorial, Chrome 141
- User: `qa-author` / password `example-pass` (report author)
- Objects: report `RPT_OB_CORE`; folders `FLD_OB_MIXED` and `FLD_OB_ALT`

## What happened

At TC-04 step 2 (popup tree → `FLD_OB_ALT`), the click landed while the tree was still expanding. The browser stayed on `FLD_OB_MIXED` with no error shown.

## Recovery

Waited for the tree to stop moving, then clicked `FLD_OB_ALT` again. It loaded. The case's real checks then ran and passed.

## Next action

None. If this happens again, add a "tree settled" wait to the `strategy-test` notes for the popup tree.
