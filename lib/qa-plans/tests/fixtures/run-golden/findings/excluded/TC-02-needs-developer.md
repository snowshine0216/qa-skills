# TC-02 excluded: needs Developer

Kind: manual · State: open · Cases: TC-02 (P0, not run) · Decided before the run started
Run: [20261023-1405](../../test-results.md)

## Why not run

The plan marks TC-02 `automate: no: needs Developer`. Developer is a Windows desktop client, and this run has only a browser. Nothing was attempted.

## Intended steps (not attempted)

1. In Developer 26.08, open `Public Objects/QA/ObjectBrowser/FLD_OB_MIXED` and note Type and Owner for 3 objects.
2. In Library, open `RPT_OB_CORE` → **Edit** → **All Objects** → `FLD_OB_MIXED`, grid view.
   - Expected: the same Type and Owner for those 3 objects.

## Next action

Run by hand on the Windows VM, then record the result here and in the results table. P0: exit criteria are not met until this is done or waived.
