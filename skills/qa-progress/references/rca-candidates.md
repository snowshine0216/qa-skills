# RCA candidate snapshot

Run the read-only candidate acquisition from the repository root:

```sh
node skills/qa-progress/scripts/rca-candidates.mjs --input REQUEST.json
```

`--main-root /absolute/primary/checkout` explicitly selects the primary data root.
`--fixture-root /absolute/temporary/root` isolates test data. Do not combine them.
`--source-package RETAINED.json` replays the existing source-package format through
the same paginated reader. Production uses the shared Jira client and env loader.
The CLI has no clock or observation-time override.

A request for the accepted pilot range is:

```json
{
  "captureId": "customer-selector-20261026",
  "from": "2026-10-07",
  "until": "2026-10-25"
}
```

The paired optional dates are strict Shanghai calendar dates. Resolution selection
is start-inclusive and end-exclusive, converted to the Jira principal's New York
timezone using the shared helpers. Omitting both dates selects all currently
eligible candidates. The ADR0047 selector requires an eligible project, Defect,
a nonempty customer field, Done status category and an eligible resolution.
Only summary, creation/resolution timestamps, status and resolution are requested;
customer field values and comments are never requested or retained.

The result gives the immutable snapshot `{path,sha256}` reference. Supply it as
`priorSnapshot` in a **new** capture request to compare membership. An optional
`intakeManifest` uses the same primary-relative `{path,sha256}` shape to seed
additional existing intake sources. Paths reject traversal, absolute paths and
symlinks; hashes must match. A changed query or selection range has a different
`source.queryFingerprint` and cannot generate departures from an incomparable
prior. A complete comparable snapshot marks every known prior current member
absent from its result as not current, including members retained through a partial
prior read. A partial or failed current read carries prior membership with its
original observation time and last-good reference; it cannot establish departures.

Every candidate uses immutable Jira issue ID as its logical identity. Re-keying
retains aliases. A complete comparable change records absent prior current
members as `currentMembership:false`; source revisions remain in the registry.
Partial/failed acquisitions keep prior evidence and never claim a complete empty
population. Resolution dates are metadata: they do not establish RCA discovery,
analysis, commissioning or posting time. Stage totals stay unknown.

Captures live below the primary checkout:

```text
output/qa-progress/rca-candidates/runs/<captureId>/
  context/request.json
  source/snapshot.json
  receipt.json
  intake/manifest.json
  intake/attempt-<id>.json
```

Context, snapshot, capture receipt and intake manifests are immutable. Reusing the
same capture ID and bound request verifies the saved bytes and replays them before
any acquisition. A conflicting request refuses; retrying a partial acquisition
requires a new capture ID. A crash before publication is visible as an incomplete
capture and also requires a new ID. The result's `replay` flag distinguishes
acquisition from a verified replay.

The collector calls the shared dashboard `appendIntake` boundary; it does not
replace the registry. That boundary appends the source revision, preserves all
registered sources and rebuilds the stable derived index at
`output/qa-progress/dashboard/review.sqlite`. The capture's intake manifest is an
immutable addition batch plus any explicitly supplied seed manifest. The stable
registry is the complete accumulated intake authority for rebuild.

Exit 0 means complete capture and successful indexing. Exit 3 exposes a partial or
failed acquisition, or pending intake. Capture publication succeeds independently
of index rebuild. Run the **same request** again to retry pending intake without
refetching or creating another source revision. Each intake attempt has its own
receipt. Exit 1 means invalid input, conflicting identity or failed integrity
verification; errors contain stable codes and do not print provider error bodies.

After integration the shared query contract is:

```js
import { queryIndex } from './skills/qa-progress/scripts/lib/dashboard/query.mjs'
const result = queryIndex({ dbPath: '/absolute/primary/output/qa-progress/dashboard/review.sqlite', stream: 'rca' })
```

Queries retain candidate revisions and their source hashes. Current-selector
snapshots are observed now even when the selected resolution-date range is older.
This acquisition is Part A of the reporting continuation. It does not commission
RCA work, write to Jira, establish a posted total, deploy a bot, or complete the
broader RCA/dashboard backlog.

### Durable dashboard consumption

AI Validation Metrics accepts a shipped candidate snapshot only after verifying its schema and hash-bound capture request/receipt, original selector/window and comparable last-good chain. Its retained envelope preserves these references and original coverage/pages. Generic item snapshots may remain inspectable evidence but cannot assert recognized candidate or native-stage authority through caller-supplied extensions.

The dashboard's candidate capability stages intake as honestly pending and admits source, items and terminal receipt through shared Sync fencing in one application transaction. Partial-capture refetch uses a new capture ID linked to the previous execution, retaining the original dates/configuration. Existing CLI acquisition/index/export and immutable candidate schemas remain unchanged. Compatibility index recovery is independent of the acknowledged durable application save.
