**Purpose:** Durable notes for list view multiselect on library.
**Related:** [./README.md](./README.md)

## Library List View row selection is driven by a MSTR overlay div.mstrd-DossierItemRow-checkboxFocusVisible[role=checkbox] toggled via keyboard Space; clicking the ag-Grid native checkbox does not select.

```text
el = row.querySelector('.mstrd-DossierItemRow-checkboxFocusVisible'); el.focus(); // then: playwright-cli press Space  (aria-label='<name>. Press Space to toggle row selection', role=checkbox, tabindex=0)
```

Evidence: In Library List View (ag-Grid), clicking the native ag-Grid checkbox (.ag-selection-checkbox / input.ag-checkbox-input, which is aria-hidden=true tabindex=-1) did NOT toggle row selection across 3 attempts (aria-selected stayed null). Focusing the MSTR overlay div.mstrd-DossierItemRow-checkboxFocusVisible[role=checkbox] via el.focus() then playwright-cli press Space flipped aria-checked false->true and row aria-selected->true reliably for all 3 rows.
