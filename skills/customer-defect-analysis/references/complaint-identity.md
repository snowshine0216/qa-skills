**Purpose:** Bind investigation identity to the original customer complaint so a
TSE reconstruction copied from a related ticket cannot be treated as the defect.
**Related:** [./read-jira.md](./read-jira.md), [../SKILL.md](../SKILL.md)

## Customer-complaint contract

After attachment review, author `analysis/complaint-contract.json`. SchemaVersion 2
records the customer's `surface` (`authoring` or `consumption`), `objectKind`
(`grid`, `field-group`, `visualization`, `other`, or `unknown`), visualization
type, slots, filters, target, and symptom, each with a substantive statement and
`ticket/` evidence locators. At least one locator must point at the original ticket
(not `ticket/related/`). When Jira attachments exist, at least one locator must be
under `ticket/attachments/`.

Fill the contract from the customer description and screenshots. Do not copy
related-ticket steps into it. Confirmed reproduction and diagnosis-only RCA require
`surface` and `objectKind` to match this locked primary. A consumption field-group
Submit against an authoring-grid editor contract is nearby-split.

## Ticket-internal complaint lock

After attachment review, if the same ticket names competing narratives — two or more
`documentID=` / Library object ids, authoring keywords in the summary/expected/description
against consumption keywords in Steps to Reproduce, or grid vs field-group object kinds —
author `analysis/complaint-lock.json` before leaving intake.

The lock names exactly one `primary` complaint (`surface`, `objectKind`, `objectId`,
`symptom`, original `ticket/` evidence) and labels every other competing narrative as
`secondary`. Secondary observations cannot start RCA, cannot be the Investigation
result, and cannot be the investigation identity. A missing or unresolved lock fails
intake and v2 publish.

Snapshot every named `documentID=` and Library `/app/<project>/<id>` value under
`ticket/related-objects/<id>.json`. Those snapshots are related objects, not a substitute
identity.

Authoring-editor product defects stay `reproduce-and-diagnose` on the editor surface.
The live action is the editor action named in `lock.primary` (Transaction Conditions
Required vs Disable), not Presentation-mode Submit. `artifact-only` remains
customer-configuration / native-mobile skip only; do not route an editor product
defect to artifact-only because a TSE consumption path also exists.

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

Reconstruction disagreements on surface, objectKind, symptom kind, visualization
type, or slots are written to `conflicts`. Intake records them; it does not require
equivalence. Later gates decide whether a reproduction may start.

## Reproduction equivalence

For `reproduce-and-diagnose`, author `analysis/reproduction-equivalence.json`
against the customer-complaint contract. Every load-bearing dimension
(`vizType`, `slots`, `filtersAndParameters`, `target`, `customerSymptom`, and on
schemaVersion 2 also `surface` and `objectKind`) must compare the in-house
observation to that contract.

`equivalent` is the only outcome that may confirm a customer reproduction or
start diagnosis-only RCA. A load-bearing mismatch is `nearby-split`: a related
control, not the customer case. Metric-only "window never opens" against a
Date-trend "window opens empty" contract is nearby-split. Consumption field-group
Submit against an authoring-grid editor contract is nearby-split. Unknown
load-bearing rows block rather than confirm.

Dimension `verdict` values are operator-authored. Publish recomputes `outcome`
from those verdicts; it does not parse screenshots. Approve-to-post remains the
semantic check that observed text matches the contract.

## Regression comparison target

`proven-regression` and an `introducing` role require the equivalence matrix to
compare against the customer-complaint contract
(`equivalenceMatrix.comparedTo === "customer-complaint-contract"`). Comparing
against the operator fixture is not enough. See [classify.md](./classify.md).
