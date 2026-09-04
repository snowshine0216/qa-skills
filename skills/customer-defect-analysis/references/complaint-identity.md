**Purpose:** Bind investigation identity to the original customer complaint so a
TSE reconstruction copied from a related ticket cannot be treated as the defect.
**Related:** [./read-jira.md](./read-jira.md), [../SKILL.md](../SKILL.md)

## Customer-complaint contract

After attachment review, author `analysis/complaint-contract.json`. It records the
customer's visualization type, slots, filters, target, and symptom, each with a
substantive statement and `ticket/` evidence locators. At least one locator must
point at the original ticket (not `ticket/related/`). When Jira attachments exist,
at least one locator must be under `ticket/attachments/`.

Fill the contract from the customer description and screenshots. Do not copy
related-ticket steps into it.

## Four evidence layers

Author `analysis/evidence-layers.json` with exactly these layers:

- `originalComplaint` — the customer case
- `attachments` — reviewed Jira attachments, empty only when none exist
- `reconstruction` — the TSE/in-house reconstruction and its provenance
- `relatedTickets` — named issue keys snapshotted under `ticket/related/<KEY>.json`

## Borrowed fingerprint

A reconstruction that shares a `documentID=`, Library `/app/<project>/<object>` id,
or three or more numbered steps with a related snapshot is **borrowed**. Record
`provenance: "borrowed"` and `borrowedFrom` as that key. Claiming `original` on a
hit is a fail-closed intake error.

## Conflicts are recorded, not fatal at intake

Reconstruction disagreements on symptom kind, visualization type, or slots are
written to `conflicts`. Intake records them; it does not require equivalence.
Later gates decide whether a reproduction may start.

## Reproduction equivalence

For `reproduce-and-diagnose`, author `analysis/reproduction-equivalence.json`
against the customer-complaint contract. Every load-bearing dimension
(`vizType`, `slots`, `filtersAndParameters`, `target`, `customerSymptom`) must
compare the in-house observation to that contract.

`equivalent` is the only outcome that may confirm a customer reproduction or
start diagnosis-only RCA. A load-bearing mismatch is `nearby-split`: a related
control, not the customer case. Metric-only "window never opens" against a
Date-trend "window opens empty" contract is nearby-split. Unknown load-bearing
rows block rather than confirm.

Dimension `verdict` values are operator-authored. Publish recomputes `outcome`
from those verdicts; it does not parse screenshots. Approve-to-post remains the
semantic check that observed text matches the contract.

## Regression comparison target

`proven-regression` and an `introducing` role require the equivalence matrix to
compare against the customer-complaint contract
(`equivalenceMatrix.comparedTo === "customer-complaint-contract"`). Comparing
against the operator fixture is not enough. See [classify.md](./classify.md).
