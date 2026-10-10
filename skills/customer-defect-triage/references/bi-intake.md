# Live BI customer issue intake

The hourly driver composes the existing live seven child projects (BCFR, BCED,
BCDA, BCVE, BCIN, BCSA, QAC) with an independent BI customer lane. Historical
five-project source contracts, approvals and the separate Customer Defect Trends
population remain frozen. The protected SKILL.md describes the earlier source
contract; this companion describes additive hourly discovery.

The customer-bi-live-v1 BI policy admits open Defects and enhancement Stories with
nonempty Affected Customers, mapping their kinds to defect and enhancement. The initial
scan has no escalation or release restriction: it discovers customer issues
before deciding ownership or lifecycle. Closed historical issues and internal
work are excluded. Original Jira key, actual project, type and assignee are kept.
Stories retain original type and explicit enhancement wording in the normal dashboard
and eligible cards. Internal Stories without customer evidence remain excluded, and
child-project discovery remains Defect-only. BI-1420/BI-1421 are sanitized enhancement
examples, not confirmed ownership evidence. Individual investigation uses
[enhancement review](../../customer-defect-analysis/references/enhancements.md) and
retains all existing defect reproduction/proof and approve-to-post controls.

One versioned Scope Assessment follows each admitted BI record into its durable
snapshot, projection, dashboard and eligible attention card. Explicit managed
project identifiers in Jira ownership metadata or mapped components establish
managed scope. Explicit owning-project identifiers outside the managed set establish outside
ownership. Named teams without a confirmed mapping remain Needs scope review,
as do missing or conflicting evidence. Explicit owning-project declarations in
complaints/status/comments are retained as signals; wording alone is not a guess.
Text mentioning Google Sheets or the BI prefix alone does not decide ownership.
Conservative unknowns need source ownership metadata, not a guessed QE owner.

Only confirmed managed, operationally eligible BI records enter normal triage and
existing attention delivery. Out-of-scope and needs-scope-review records persist
but are hidden from normal views, proposals and tagged attention cards; their
Others presentation and untagged delivery belong to T3. Lifecycle-inactive
managed records retain their in-scope assessment, independently of grouping.

Candidate restrictions apply to actual Jira project BI before ranking. The
current approved roster authorizes no BI candidates. Such a ticket still appears
in normal triage, with no QE proposal/tag and disabled assignment; a confirmed
managed domain never grants assignment permission. Existing eligible CSS-lead
attention mentions still apply. Assignment/operator approval controls remain.

Production snapshots use the canonical customer-defect-triage output root:
`bi-intake/runs/<hour-run-id>/source/snapshot.json`, with checksum-bound atomic
`bi-intake/current.json` containing its committed run ID. Snapshots contain
sanitized source identity/evidence and a type-preserving operational row; raw
Jira descriptions and comment bodies are not stored. Every admitted verdict is
included before the cursor advances. The lane's tracked keyset is separate from
legacy source pruning.

The served joined projection remains under `runtime/hours/<hour>/projection.json`.
It publishes only after both lanes are complete and durable. On fetch/hydration
or write failure, the last good rows remain available with degraded health and no
new announcements. Projection publication is atomic. An unchanged refresh does
not announce again. A missing initial prior projection is a silent baseline;
an existing empty prior projection allows normal attention entries. Durable
notification retry reconciliation is the subsequent T4 contract.

Tests inject only boundary reads/transport/clock and use actual temporary storage.
Rollback to the earlier driver leaves additive BI snapshots and historical
contracts intact; it does not require deleting or amending evidence.
