# Where does the Teams mention directory live, and who approves it?

Type: grilling
Status: resolved
Blocked by: 01

## Question

Corp emails cannot live on `operator-directory.json` (email is a forbidden/unsafe key) or in the audit journal (redacted). Attention Teams still needs `{ accountId, displayName, corpEmail }` for CSS-leads and ≥80% `proposedQePOC`.

Given the emails from [Which corp emails do Teams mentions use for sxiong, yaolli, and live-roster QEs?](01-teams-mention-corp-emails.md):

- Path and schema of a versioned mention directory under `skills/customer-defect-triage/config/`?
- Approval artifact location (live `runtime/approvals/` vs a Stage 6-style gate file)?
- Reviewer (`xuyin`)?
- Fail-closed behavior when a required CSS-lead email is missing (skip that mention, skip the whole card, or fail the hour)?
- Does `nwang` belong in this directory even though nwang is not in operator-directory?

## Answer

Operator approved 2026-08-27 (all recommended).

- Path: `skills/customer-defect-triage/config/teams-mention-directory.json`
- Schema: `{ accountId, displayName, corpEmail }` per row, versioned content hash like other CDT registries
- Approval: live `runtime/approvals/teams-mention-directory.json`, reviewer `xuyin` (not a Stage 6 gate reseal)
- Missing required CSS-lead email: **skip that mention**, still send the card; do not fail the hour
- Include `nwang` (live roster; can be a ≥80% `proposedQePOC`)
- Do not put emails on operator-directory or the journal
