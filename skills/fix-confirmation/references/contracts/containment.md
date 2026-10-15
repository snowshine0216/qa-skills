# Optional supplied containment for manual FC

The additive public boundary is `runContainmentConfirmation(input, dependencies)`
in `scripts/lib/domains/containment/workflow.mjs`. It composes the existing
`runFixConfirmation` and evidence store. It performs no tracker add/sweep, live
GitHub/Jenkins/JFrog acquisition, build trigger, Jira mutation, send or release.

Use the existing FC input and dependencies (`store`, `executor`, optional
`source`, `clock`, `evidenceReader`). Optional `trackedFixes` is an array of
canonical `owner/repo#number` identities. The adapter reserves the input field
`containment`; callers supply evidence through an injected
`containmentSource.read(input)`, not a caller-created runtime projection.
Invalid input is rejected before source reads. Missing store/executor is exit 2.

## Supplied owning evidence

The reader returns a sanitized JSON snapshot:

```text
{ receipt, fixes: [{ id, resolved, applicability }] }
```

`receipt` uses the existing source receipt contract: sourceId, kind, status,
coverage and, where supplied, presence, omissions, principal/permitted scope,
asOf and actual extraction time. Built requires owning `kind: "fix-tracker"`
with complete or partial read status. All seven receipt statuses remain visible.
`snapshotDigest` must equal the shared canonical `digestValue(fixes)` SHA-256.
An invalid digest/receipt, unsafe snapshot or malformed root entry becomes a
failed optional read; it never supplies Built. Missing reader is not-read.
Recording time is not substituted for unknown source event/extraction time.

`resolved` is the actual owning fix-tracker resolver/retained result, including
rootPr, release_line, route, hops, propagation.terminal_source, terminal.targets
and every observed match/history field. The adapter reuses the owning route
catalog and classifier, and validates the route/target/correlation binding.
It preserves supplied retained=false rows and observation/retention metadata;
it does not reconstruct discarded builds or merge new sweep history.

The superseding portion of ADR 0011 governs. Source checkout ancestry and
configured embedded artifact ancestry/reference supply correlation. MojoJS
requires its owning artifact-manifest evidence chain to containing WAR and image.
Tags, timestamps, latest-build selection, display version equality and legacy
war/image fields alone supply no Built proof. Every required target needs a
successful containing match; successful optional targets cannot replace it.

An applicable binding has state known, applicable true, sourceId and SHA-256 of
its supporting source; exact rootPr, releaseLine, jiraKey, target and scope;
targetId and matchNumber. Target includes actual artifact/environment/configuration.
The selected containing match must identify that artifact by version or digest,
after owning correlation has been validated. A route's Built status and this
work's applicability are separate facts. Root/work/route/target mismatches are
conflicts. Inapplicability requires state not-applicable, a sourced rationale
and matching root/release/Jira/scope. Unknown applicability stays unknown.

## Retention and continuation

The existing FC intake/checkpoint/closeout stores `fc-containment/v1` alongside
the work snapshot. Its `sourceSnapshot` retains the sanitized source bytes as a
JSON value; `sourceDigest` binds that exact canonical value. Receipt, raw owning
results, applicability, binding, delivery, missing root coverage and competing
records remain inspectable through public `store.read`. Exact duplicate root
snapshots project once. Conflicting snapshots for one root remain competing
records with unknown delivery; no latest-read winner is selected.

The returned card includes containment and containmentPersistence:
saved, unsaved, not-attached or unknown. A write failure retains containment in
the existing pending-import export and never claims it was saved. Snapshot
readback failure remains an execution/persistence failure.

Identical source/request replay appends no work, attempt or revision. A changed
containment snapshot under the same request identity conflicts. An explicit
import of an unchanged `fc-containment/v1` snapshot verifies sourceDigest and
reprojects its original sourceSnapshot, preserving replay identity. This is
containment snapshot intake; recovery import of complete work/revision bundles
remains the owning recovery boundary.

Compatible saved-work continuation uses the existing minimal resume contract
and the pinned saved containment snapshot. It does not perform a new containment
acquisition or claim a newer asOf. Changed target/environment/material scope
creates related work through the existing FC boundary and drops the old
attachment. The card reports not-attached/not-read explicitly; that synthesized
absence projection is not presented as a persisted attachment. A new applicable
attachment uses a new start request/source snapshot, never retargets old evidence.

Several root PRs, matches or attempts remain one unchanged work and one Jira
grouping label. No customer-resolution counts are computed here. Built never
supplies FC confirmation, customer recovery, substantive progress or release
authority. Independent exact-target original-symptom and required regression
evidence can establish a pending confirmed FC with optional containment absent.
All existing behavioral, source-conflict and exact-review gates still apply.

## Manual command

```bash
node skills/fix-confirmation/scripts/containment.mjs --input /absolute/bundle.json
```

The JSON bundle is `{input, observations, containment?}`. Observations use the
existing sanitized/hash-bound supplied executor contract. `containment` is the
raw owning snapshot above or an unchanged saved `fc-containment/v1` snapshot.
This command is a supplied offline/manual leaf; it does not drive a live browser.

Optional `--fixture-root /absolute/temp` injects a real scratch store under its
records subtree. Production defaults use the shared primary-root store resolver.
Exit 0 is workflow completion, including adverse results; it is not behavioral
confirmation or review acceptance. Usage/contract is 1, missing dependency 2,
execution/persistence failure 3. The leaf is invoked explicitly and does not
change the existing skill dispatcher or discovery metadata.
