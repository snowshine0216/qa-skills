# AI Validation Metrics calendar

Use this boundary to review retained QA evidence by inclusive Asia/Shanghai Start
and End dates, register another sanitized snapshot, correct a verification record,
or recover a deleted query index. Both a single date and a range open with four
KPI cards; a range adds daily trends, and both show one evidence table (grouped
by day for a range). View and Sync
date pairs are independent URL state. Sync reads registered retained evidence and,
when the existing Jira configuration is available for the accepted site,
**read-only Jira verification**. Load, refresh, edits and view changes never start
acquisition. Unconfigured Jira is explicitly unavailable; a retained replay is
labelled separately from a live read.

Immutable JSON remains source evidence. The authoritative application SQLite
store retains admitted source envelopes, zero-item coverage, record revisions and
reasoned owner corrections. The separate review SQLite index remains disposable
legacy query state. Historical rolling report totals are evidence and never
calendar aggregates.

The application store schema is version 5. Startup upgrades earlier versions
transactionally before the HTTP listener opens. The upgrade preserves records,
source revisions, corrections, replay receipts and every retained source
path/hash candidate. A future schema version is rejected before journal, schema
or data changes and no listener is opened.

## Launch and recovery

From a repository checkout with Node supporting `node:sqlite`:

```sh
npm run dashboard:review
npm run dashboard:intake -- --manifest /absolute/intake-manifest.json
npm run dashboard:rebuild
```

The first command serves `http://127.0.0.1:8117`. `--port` selects another loopback port. Default paths resolve through the primary checkout resolver, including execution from a managed checkout:

- Registry: `<primary>/output/qa-progress/dashboard/intake.json`
- Query index: `<primary>/output/qa-progress/dashboard/review.sqlite`
- Application store: `<primary>/output/qa-progress/dashboard/metrics.sqlite`

`--root PRIMARY`, `--db FILE`, and `--app-db FILE` explicitly override the primary root, review index, and application store, including temporary fixture roots. Tests and browser demos must inject all three beneath a temporary root. Canonical path aliases between the two databases are rejected before intake writes. Review rebuild also recognizes and refuses an existing application database destination, so a custom `--db` cannot replace acknowledged saves. `intake` appends to the complete retained registry, rebuilds the review index, and idempotently admits each verified normalized record revision to the application store. `rebuild` consumes that registry by default and only replaces the disposable review index; `--manifest FILE` rebuilds from an explicitly supplied complete set without modifying the registry. Keep all desired source revisions in that set. A rejected source has a keyed rejection code and is excluded; retain an older valid immutable source when a newer read is partial or unavailable.

Daily publication and completed-package replay register the immutable `source/collection.json` and published `reports/report.json` automatically. `reviewIndex.status=indexed` confirms indexing. `pending` preserves the completed package and gives a retry action. Replay retries indexing without source acquisition or package refresh. Temporary daily fixtures index only beneath their injected `daily-output` root.

The HTTP process seals new sanitized Jira acquisition originals beneath `output/qa-progress/dashboard/rtt/evidence/` without replacing existing bytes. It writes corrections, clears and captured Sync requests/source receipts to the application store. The registry and review index remain separate. Restart it from a retained checkout after integration, rather than leaving it attached to a temporary worker checkout. Register/rebuild can run while it serves: queries open the published index read-only, and a complete rebuilt database replaces it atomically. Exact hash-bound evidence navigation also uses admitted application envelopes, so deleting the index does not hide saved Sync provenance.

## Captured Sync and recovery

Choose independent Sync dates, then **Sync**. The bar shows one line about the
latest attempt ("Synced 09:57 · 14/15 OK · 1 needs attention"; "Syncing · k/n
sources done" while it runs). That line opens the **Sources** drawer: the source
choices (named in words, such as "Jira · RTT verification" or "Legacy file · daily
report Oct 26", with the raw ID as the tooltip), Backfill, saved attempts, Retry and
receipts. Attempt IDs, revisions and receipt wording appear only in the drawer. `jira-rtt-verification` is a server-owned capability using the existing Jira config loader and read-only search/comment/history helpers; the browser cannot supply queries, sites, credentials, provider definitions or paths.
A live RTT read asks only for labelled issues `updated >= "<Sync start as New York
wall time>"` (policy `rtt-updated-since-sync-start/v1`, part of the capability
fingerprint); any verification inside the window updates its issue, and earlier
windows stay retained. **Backfill** sends `backfill: true` for the full labelled
read. A retained replay keeps its recorded queries. A registered file source whose
exact bytes are already retained starts unticked (`defaultSelected: false`,
`RETAINED_FILE`): a SHA-256-pinned re-read adds nothing. It stays registered.
`serve` prints a warning when `QA_PLANS_ROOT` is unset, and `/api/calendar`
carries `setup` (unavailable providers and their actions) for each area's card.
An area with no installed source (owner decision D3, pulled into M1b) adds its own
`setup` step: `script-outcomes` without a `script-job-outcomes` source,
`rca-stages` without a four-stage source, and `candidate-quality` while Feature is
unconfigured. Each such area renders one line, "Not set up · <action>", and no
per-day grid, trend or evidence panel body.
The server captures their immutable descriptors once. The persisted queued
request is shown immediately; only committed source outcomes acknowledge saved
data. Receipts distinguish retained items, requested-range items, untimed/outside
records, actual source observation precision and original coverage. A successful
file read does not prove complete calendar history. Missing Script fix/RCA stage
and other provider contracts remain unavailable in their area panels.

**Retry original failed sources** creates a linked request using only the saved
failed/partial/interrupted subset and original dates/descriptors. Picker/catalog
edits affect future primary requests. Successful parent receipts remain intact.
Same mutation/payload replays after restart; changed payload conflicts. A newer
request fences stale results for that source even if the newer read fails.
Sync transactions wait up to one second for another short local writer before
returning a retryable save failure; a busy database never acknowledges success.

On restart a proven dead executor's pending work becomes interrupted and
retryable, preserving completed sources. Another healthy server does not prove
death; inaccessible or reused PIDs remain unresolved conservatively. GET/polling
never re-executes work. A receipt-write failure leaves unsaved running work with
an actionable restart/retry explanation. No schedule or automatic retry runs.

## RTT verification meaning and evidence

RTT counts **latest verification per issue in the selected range**. Resolve each
original event owner's current source revisions and correction first; filter
proved events to the Shanghai half-open range, then choose one latest event per
immutable Jira site/issue. That same winner set supplies span components, daily
points, reason groups and contributing record IDs. Expanding the range can move
an issue's counted day; earlier attempts remain evidence. A distinct event
outside the range never erases a winner within it.

The `rtt` calendar response exposes winners, original events and contribution
statuses. The UI renders that Node projection.

**Day coverage (owner decision D6, 2026-11-04).** A complete current-label read
proves RTT day coverage for population `rtt-current-label-verifications`: every
search page `complete` and terminal, every observation's comments and history
complete, and no quarantined member. Its window is `[Sync start, observedAt)` for
a bounded read (the start read back from the sealed JQL's New York wall time) and
`(-∞, observedAt)` for Backfill or a pre-M1 full read; the claim is derived from the
hash-bound sealed read at query time, so reads stored before D6 heal without a new
Sync. Covered days are `complete`/`complete-empty`; the day a read stops inside is
`partial` with reason `SYNCED_THROUGH` ("Synced through HH:mm", Shanghai); a day no
read reaches is `not-synced` ("Not synced · Sync this range"). An authoritative
event-history claim still takes precedence. This replaces the earlier rule that
current label selectors, terminal pagination and zero returned members cannot prove
day coverage. Their remaining limit, that an issue whose RTT label was later removed
is invisible to a current-label read, is one footnote on the RTT card, not a day
status. Exhaustive historical permission coverage stays unproved.
Legacy records without source-bound site/event identity remain drillable and
qualified; their existing record IDs and correction owners are preserved.
Record-level legacy summaries are compatibility facts, not calendar issue totals.

A legacy `ai-fix-confirmation` pass whose comments carry no `ai-verify:` line is
timed by the `created` instant of its fix comment, a comment with any text line
matching `/^\s*(?:result:\s*)?verified\s+fixed\b/i` (it starts with "Verified fixed",
optionally after a "Result:" label; another prefix or a mid-sentence mention does
not count) (owner decision D5, 2026-11-04, superseding D1 as the primary clock;
event `rtt:<site>:<issue>:comment:<commentId>`). When label history
proves the label add, the newest fix comment at or before that add is chosen;
otherwise the newest fix comment. The add is kept as trace
`{ kind: 'fix-comment', commentId, labelAdd: { historyId, at } | null }`. With no
fix comment, the Jira changelog instant of the label add is the fallback clock (D1;
event `rtt:<site>:<issue>:label-history:<historyId>`, the nearest earlier comment
mentioning "Verified fixed" kept as trace). Both apply only to current labels with
no verdict label and complete history and comments. Two fix comments at one instant
(`verification-latest-tie`), an edited fix comment, an unproven comment ID, label
conflict, disagreeing `ai-verify:` lines, truncation and after-observation still
withhold the time. A record minted as `rtt:unproven:<digest>`, or under the M1
`label-history` ID of the same observation's label add, rebinds only to that same
hash-bound observation.

An older daily-report, collection or audit-supplement RTT item with no retained Jira
original is a copy of the proven Jira event for the same issue, never a clock of
its own. A daily-report/collection item matches by `metadata.issueId` on the same
site (from `metadata.provider` or its `sourceRef` host); an item without an issue ID
matches by current key or a proven alias, a `https://<site>/browse/<key>`
`sourceRef`, and an observation at or before the Jira read. The copy takes the Jira
event's ID, identity and clock and adds its own `legacy-copy` proof ref, so the issue
still counts once. A disagreeing outcome keeps both and adds
`legacy-copy-outcome-conflict`; an item with its own different clock, or no single
matching proven Jira event, stays as before.

Source admission recomputes verification proof from hash-bound acquisition
originals. Provider/client effective flags and metadata sidecars are not proof.
Every same-comment semantic version remains retained, including A→B→A edits.
Material verification-body edits withhold event time even when `updated` is
absent; correction and clear cannot create missing time proof. A genuinely new
comment has its own clock and correction owner. Plain/ADF representation changes
that parse to the same verification meaning do not establish a material edit.

A normalized raw refresh of an existing canonical owner must bind its exact site,
issue, owner and event clock to a retained original through hash-verified `inputs`.
With that binding, ordinary raw revision ordering and correction/clear apply
without inventing a provider-body edit. A refresh without that binding remains
inspectable but qualified; the projection never ignores it to count a convenient
older value.

Replay retains upstream observation/cutoff facts separately from local `readAt`.
A fresh replay read clock does not change immutable source identity or add item
revisions. A captured Jira scope whose site, query contract or replay descriptor
changes fails truthfully; Retry never substitutes a new provider scope. Sealed
originals, item revisions and the acknowledged receipt use the existing shared
result transaction. Failed commits can leave unacknowledged immutable files,
but no saved partial envelope/record/receipt.

## Intake contract

```json
{
  "schema": "qa-progress-dashboard-intake/v1",
  "sources": [{
    "id": "selector-unique-observation-id",
    "type": "item-snapshot",
    "path": "output/qa-progress/example/runs/observation/source/items.json",
    "sha256": "64 lowercase hexadecimal characters"
  }]
}
```

Paths are explicit primary-root-relative paths. Traversal and symlinks are refused. Source IDs identify immutable versions; reusing an ID with changed source facts is rejected. The registry append and rebuild share a writer lock, including dead-process lock recovery. Registry publication precedes index publication so a failed rebuild can be retried without losing admitted references.

Legacy stores can contain more than one historical path/hash pair under one
source ID. Version 3 retains those compatibility facts with the composite
identity `(source ID, source path, source SHA-256)`. Reverified exact pairs may
gain their own envelope without changing record or correction revisions; a new
pair under that ID remains a conflict. Item rows alone never synthesize an
envelope or coverage proof.

Supported source types:

- `item-snapshot`: `qa-progress-review-items/v1` envelope below.
- `collection`: immutable `qa-progress-daily-collection/v1`, projected through the same `reviewItems(collection)` used by `dailyModel`.
- `daily-report`: `qa-progress-daily/v1`; retains existing stream counts, source gaps, and item rows. Older reports without `items` remain readable with a `legacy-report-items-unavailable` gap. Their bytes are never refreshed.
- `capture-receipt`: hash-bound retained `ledger/capture.json` seal, with explicit `window` and `knowledgeCutoff` on the source entry. Existing history verification checks the capture manifest, receipt/evidence hashes, and fact hashes before shared projection.

Raw canonical record kinds are not inferred. Export their accepted shared collection or an explicit normalized snapshot; unsupported schemas are rejected with a keyed gap. No HTML, provider logs, arbitrary directory crawl, or implicit current-provider acquisition occurs at this boundary.

```json
{
  "schema": "qa-progress-review-items/v1",
  "observedAt": "2026-10-26T04:00:00Z",
  "sourceRef": "retained selector receipt or provider URL",
  "coverage": [{ "sourceId": "selector", "state": "partial" }],
  "gaps": [{ "code": "verification-time-missing", "key": "SYN-1" }],
  "items": [{
    "id": "stable-logical-item-identity",
    "stream": "rtt",
    "kind": "membership",
    "key": "SYN-1",
    "title": "Known item with unavailable event time",
    "eventTime": null,
    "observedAt": "2026-10-26T04:00:00Z",
    "outcome": null,
    "reason": "Current membership; event total unavailable",
    "sourceId": "selector",
    "sourceRef": "https://example.atlassian.net/browse/SYN-1",
    "metadata": { "verificationAt": null }
  }]
}
```

For date-only provider observations use `observedAt:null, observedDate:"YYYY-MM-DD"`; retain per-item `observedAt:null` and `metadata.observedDate`. `generatedAt` is publication time and never substitutes for observation time. `inputs:[{path,sha256}]` may bind explicitly supplied sanitized JSON or Markdown upstream evidence; hashes and content checks are required. Links inside those files are never crawled. Source entries may carry `downloads:[{path,sha256}]` for existing original ZIP packages, verified before admission and again at download. Neither source files nor packages are rewritten.

Keep creation, discovery, run start, verification, resolution, and observation axes separate in metadata. Fresh daily source reads retain the actual acquisition clock independently of the requested window, as-of time, or schedule. Replaying a completed package retains its saved clock; older observations with missing timestamps remain unknown. Supply RCA candidate membership with `eventTime:null` and explicit unrecorded stages; candidate selection does not establish commissioned, drafted, approved, or posted events. Kind, human author, and AI assistance are separate facts. Shared domain projection owns classification and quality arithmetic.

## Query and UI contract

`GET /api/calendar?start=YYYY-MM-DD&end=YYYY-MM-DD` returns
`qa-progress-calendar-query/v1` from one correction-aware application-store read
snapshot. Inclusive dates become Shanghai midnight half-open intervals. The
response includes all four area identities and units, every selected day,
eligible components and record IDs, exclusions, normalized coverage proof,
source envelopes (without raw evidence bodies; see below) and a separate untimed population. Complete-empty requires
exhaustive population proof; absent records without proof are an unknown gap
(for RTT, a complete current-label read is that proof; see D6 above).
Unsupported Script fix, RCA and Feature testing projections remain visible with
their source-specific next actions.

**Layout (M2, prototype P05R1).** The page reads top to bottom: Sync bar, view
bar (dates plus a **Show** menu for area/metric visibility), four KPI cards, trends
(range only), the evidence table, the record review panel, the untimed backlog,
and one closed **Area detail** section that holds the per-area panels (RTT
attempts, Script and PR measures, RCA membership and stages, Feature, candidate
quality, attribution, targets) and the retained sources.

- *KPI card:* value, numerator/denominator ("23 passed / 23 verified"), a daily
  sparkline (range only), the effective-dated target or "Target unset", and day
  coverage ("13/14 days complete"; the day's label for a single day). An area with
  no installed source is a card holding its one "Not set up · <action>" line.
- *Trends:* one daily line per live metric. The x-axis labels at most seven
  `MM-DD` ticks, always the first and last day. A day without proof (coverage not
  `complete`, `complete-empty` or `partial`) is a break in the line with a faint
  band and a tooltip, never a word.
- *Evidence table:* columns Key, Area, Outcome, Clock (clock source and Shanghai
  time, such as "Fix comment · 09:57"), Included, plus **Review** and **Trace**.
  Each day is a group whose header carries its coverage label and record count;
  its RTT qualification (reasons, history, exclusions) is behind one disclosure.
  RTT rows are the Jira events the day counts (legacy copies of one event are one
  row); PR rows read "Awaiting owner confirmation" until confirmed; attribution
  rows say whether they count in M12. There is no per-day grid of metric cards.

**Trace and error analysis (M3).** Every number, and every missing number, can be
explained from the page:

- *Evidence-row Trace:* says why the row is or is not counted and names each gap
  code with its plain-English meaning (`assets/trace/glossary.js`; an unknown code
  is shown as written with a "no description yet" note). Opening an RTT row reads
  `GET /api/record-trace?eventId=<event>&sourceId=<jira-rtt:…>`: the issue link,
  the comment or changelog entry chosen as the event time, the matched "Verified
  fixed" or `ai-verify:` line, where the outcome came from (label or comment), the
  rule (D5 fix comment, D1 label add, `ai-verify:`), every label change with the
  clock entry marked, comment/changelog read completeness, and the JQL that listed
  the issue. It also reads the saved record for raw versus effective value and
  correction history. PR rows link to the PR and give suggestion and confirmation
  state; attribution rows link to the issue and list its labels.
- *"Why is this excluded?" filter* above the table: all, counted, not counted, or
  one not-counted reason, with the reason explained. The choice survives a reload
  of the calendar data.
- *Source Trace* in the Sync drawer, per source of the selected attempt:
  `GET /api/source-trace?attemptId=<id>&sourceKey=<key>` returns each JQL or
  GitHub query with fields, page size, pages read, issues, terminal flag and
  error (copy and open-in-Jira/GitHub buttons), the captured Sync range and
  Backfill flag, the request list (method, path, status or error, ms), and why the
  source is partial (run reason, each incomplete query, gap codes with counts).
  Request timing comes from the receipt's `requestLog`, which RTT, RCA, GitHub and
  attribution reads all record (`sync/request-log.mjs`); a read made before timing
  existed shows the sealed request paths marked "not timed". A retained file reads
  as a disk read with no provider query.
- Both trace routes are GET-only. Sealed bytes are found by receipt or retained
  evidence ID, never by a client path, and are re-verified against their SHA-256.

**Needs your confirmation (M4).** `/api/calendar` carries `queue`
(`qa-progress-confirmation-queue/v1`, `queue/build.mjs`): `total` and one group per
kind with `count`, `items` and an optional `note`, built only from the same body.
The page shows it between the trends and the evidence table. Each row has exactly
one action:

| Group | Built from | Action |
| --- | --- | --- |
| Untimed records | `untimed` | Open trace |
| Label and comment disagree | RTT events with `verification-label-conflict`, `verification-temporal-disagreement` or `legacy-copy-outcome-conflict` | Open trace |
| Merged PRs awaiting your confirmation | in-range `pr.span.exclusions` (state `none`, `stale`, `unavailable`); note gives confirmation coverage | Confirm (Open trace when the PR detail was never read) |
| Candidates awaiting a verdict | `quality.span.rows` with an awaiting verdict | Correct (record review panel) |
| Issues awaiting an AI-label answer | `attribution.span.missCheck.pending` and unjoined answers; note gives the ledger action | Open trace |
| Targets not set | installed areas with no target anywhere in the view | Set target (`POST /api/targets`, effective from the view start) |
| Corrections whose source value changed | `corrections` (records whose `conflict.active`) | Correct |

Confirm saves a dashboard owner answer with `POST /api/pr-confirmations`
`{recordId, repository, number, factsDigest, value:{kind, humanAssisted,
tcsFixedCount, tcsNotFixedCount}, expectedRevision, mutationId}`
(`confirmations/store.mjs`, tables `pr_owner_confirmations` and
`pr_owner_confirmation_history` in `metrics.sqlite`). It follows the target store:
a replayed mutation ID returns the original result, a changed request under the
same ID is `409 MUTATION_ID_CONFLICT`, a stale revision is `409 STALE_REVISION`,
and facts that are not the PR's current confirmable facts are `409 STALE_FACTS`.
`GET /api/pr-confirmations` lists them. The answer joins a PR only while bound to
its current facts digest (`pr-measures/local-confirmation.mjs`; otherwise it reads
`stale`), and a synced ledger answer confirmed for the same facts wins. It writes
nothing to the progress ledger, GitHub or Jira; AI-label answers stay with
`qa-progress confirm-batch` / `confirm`. After any save the page reloads the
calendar, so the queue counts and KPIs follow.

**Payload and startup.** `/api/calendar` omits each source envelope's raw
`*Evidence` body and lists the omitted keys in `envelope.omittedBodies`; the
original bytes stay behind `/api/evidence?id=<source>`. On startup the calendar
and record list wait for the Sync controller's first attempts list (at most
600 ms, `startup.js`), so each is read once. Attempts already finished in that list
are inside the snapshot and are not republished; a consumer that loaded earlier,
or a slower list, still gets the republish.

**Range controls (M5, decision D2).** The view and the Sync range each have one
range control: a two-month popover where a click on the start day and a click on
the end day commit the range (`assets/range/{model,grid,popover,controller}.js`).
The dates live in hidden `#start`/`#end`/`#syncStart`/`#syncEnd` inputs. The view
bar adds ◀ ▶, which move the view by its own length (a calendar month by a month,
and never past today), and the quick ranges Today, Last 7, Last 14 and This month
(1st to today), all in Asia/Shanghai days; the Sync popover offers the same quick
ranges. In a multi-day view a trend day or a day header in the evidence table
opens that single day (`assets/range/drill.js`), and "Back to <range>" returns.
The popover is a non-modal dialog driven from the keyboard: arrows move a day or a
week, Home/End the week, Page Up/Down a month, Enter or Space picks, Escape closes;
days after today are disabled. Changing the view never starts a Sync or changes
the Sync dates, and changing the Sync dates never reloads the calendar.

The browser URL uses `start`, `end`, `syncStart`, `syncEnd`, `area` and `metric`.
Missing dates default individually to today in Asia/Shanghai. Retired period,
reference-date and variant inputs are ignored and cannot restore old controls.
A view change pushes a history entry, so the browser's Back undoes a quick range,
an arrow or a drill; Sync dates and visibility replace the current entry.
Visibility changes hide presentation only; they never delete source facts.

`GET /api/items?period=all|daily|week|month|quarter&date=YYYY-MM-DD&stream=...&search=...`
remains a compatibility/evidence API returning `qa-progress-review-query/v1`.
Its saved report models, periods and rolling windows do not feed the calendar UI.
Untimed known membership remains visible there and cannot establish an event
total. `metadata.selectionWindow` retains historical selector bounds separately.

Rows fold by stream, kind, and stable ID (`metadata.logicalId` overrides a provider-specific ID). Every revision remains in `revisions`. The known `rca-candidates` source uses the shared Jira site contract when its reference identifies an acquisition file rather than an entity; explicit provider identities and entity links to different sites remain separate. Latest actual observation time selects current facts when ordering is known; ambiguous ordering or conflicting latest facts is exposed without choosing a winner. Facts agreed across revisions, including event dates, remain visible. Unknown observations never use file mtimes, collection window ends, or intake time. Keep partial-read membership as an older retained item unless an accepted source contract explicitly establishes departure; this index does not infer departure from absence.

The calendar dashboard exposes source freshness, normalized coverage proof,
missing-day gaps, area/metric visibility, evidence navigation, exclusions, untimed
records and retained revisions. Its retained-verification workspace reads actual
admitted RTT records from the application store and shows raw/effective values,
source identity/path/hash, identity and time qualification, record-derived
summary, conflict state and correction history. A legacy label such as
`metadata.label: ai-fix-confirmation` remains the raw value; without an
authoritative event time it remains excluded from timed totals even after an
owner correction. Calendar counts come from retained application records and
their explicit coverage, not recorded daily models.

The historical evidence compatibility API exposes item search and stream filters.
Recorded daily stream models retain their original windows and source-qualified
counts there; they are not recalculated as calendar totals. Existing daily
packages keep their offline known-item renderer and remain historical evidence.

`GET /api/records` lists retained application records. `GET /api/records/:id` reads one record. `POST /api/records/:id/corrections` accepts `action:correct|clear`, a stable `mutationId`, `expectedRevision`, and a non-empty `reason`; corrections also require one accepted RTT outcome. A transaction returns success only after durable commit. Replaying the same request identity returns its original committed result without another history event. A stale expected revision returns 409 with the current record. Conflict compares the newest raw value to the raw value in the correction's source-revision baseline: any later raw change is flagged even when it matches the override, while a metadata-only refresh with unchanged raw is not. An explicit reasoned clear restores the newest raw value and adds history.

Application current-source selection derives from every retained normalized item's valid `observedAt` instant. Source ID, arrival order, local revision ordinal, event time, envelope/source maximum, date-only observation, file time, and stored fallback columns never order upstream facts. A single retained observation remains usable with a qualified missing observation clock. With competing revisions, every item clock must be known; the maximum instant wins. Equal latest equivalent facts retain every source candidate, while equal conflicting facts or any unknown competing item clock produce an ambiguous projection with no invented current source. Ambiguous selection, missing immutable provider identity, and missing verification time are separate eligibility reasons; each excludes outcome metrics. A correction changes only the effective outcome and cannot supply source order, identity, or event time.

An accepted date-only snapshot is normalized before application persistence as `observedAt:null` with `metadata.observedDate` retained. It remains valid JSON and unknown-order evidence; its date is never converted to midnight or promoted from a source-wide aggregate. Store-local serialization removes any remaining JavaScript `undefined` representation without changing the shared evidence codec.

Browser inputs are transient and keyed by record identity. Live input/change events update only that record's draft. A late success, failure, or stale response for record A cannot replace record B's selected identity, value, reason, mutation identity, or status; newer edits typed into A while its request is in flight also remain a distinct unsaved draft. Request completion compares the live editor with the captured editor snapshot independently of the mutation payload projection, so an ordinary clear resets to the acknowledged raw value while edits made during clear remain. The application does not use localStorage, sessionStorage, IndexedDB, Cache Storage, service workers, or simulated save timers. Failed saves keep the originating draft and mutation identity for retry. Reload, a fresh browser context, and a fresh backend recover only committed backend state.

`GET/HEAD /api/evidence?id=SOURCE_ID[&input=INDEX]` and `/api/download?id=SOURCE_ID&artifact=INDEX` retain their ordinary compatibility form. Calendar links also include the displayed candidate's `sourcePath` and `sourceSha256`; those values must match the same admitted descriptor from the disposable review index or a durable application source envelope before bytes are served. A legacy candidate without a matching descriptor in either location is visibly marked unavailable instead of opening another candidate's bytes. Hash drift returns 409. The server exposes no generic file endpoint, restricts Host to the loopback authority, rejects unexpected mutation Origin values, sends `Cache-Control: no-store`, and escapes source text. HTTP writes are limited to the bounded correction/clear routes and captured Sync/retry requests, whose results commit to the application store; new Jira originals are sealed as described above, and existing evidence bytes, the registry and review index are not replaced. Provider links permit HTTPS GitHub and Atlassian hosts; local evidence uses the bounded API.

## Programmatic append

```js
import { appendIntake } from '../scripts/lib/dashboard/registry.mjs'
const receipt = await appendIntake({ root: primaryRoot, sources: immutableSourceEntries })
```

The same helper is the daily/source-producer boundary. It derives both database defaults from the injected primary root; callers may pass `dbPath` and `appDbPath` explicitly for isolated tests. A failed append or busy writer is retryable; callers retain their immutable source and retry registration. `rebuildIndex({root,dbPath,manifest})` is the lower-level complete-set review-index boundary. Failure tests use explicit injected faults against temporary stores. No source producer needs to hand-edit a per-run viewer or duplicate the projection logic.

## Automation classification and label evidence

PR records retain `kind:pull-request`. Shared collection, snapshot, legacy report, and query normalization expose `automationKind:ai-fix|new-automation|unknown` plus `classificationBasis`. The existing title rules supply this provisional classification. `automationSummary` reports visible known PR records by category; it is separate from confirmed outcome metrics, AI authorship, assistance, fixed TC/job counts, or rerun evidence. Missing or conflicting titles remain unknown. Original source metadata and `metadata.originalKind` remain available.

A verified GitHub pull URL, explicit GitHub repository/number, or the accepted `automation-prs` source domain binds PR identity. Canonical query IDs bind provider, repository, PR number, and merge event independently of classification or key spelling. Raw IDs and keys remain in retained revisions/aliases. A bare number never bridges unrelated repositories/providers; explicit provider/repository conflicts do not receive a canonical GitHub identity.

`labelObservations` exposes positive labels with exact observed timestamps and source references. For example, BCIN-10455's October 26 label application is visible while an older date-only snapshot remains unorderable. The current record keeps `revisionStatus:ambiguous` and `observedAt:null`; the UI states the recorded positive observation and its unresolved ordering directly. Empty older labels do not establish current absence. Observation-specific feature parent/run-link qualification is shown separately from the unknown human verdict. Neither a date, window boundary, file mtime, nor a label supplies a missing discovery/verification event or product verdict.

## Intake shape boundary

Intake validates the source entry and its projection inside each source's quarantine boundary, before SQL publication. `INVALID_PROJECTION_SHAPE` rejects malformed gaps/references, stream models/execution lineage, consumed item metadata, and their nested arrays/records. The keyed rejection remains visible; it means unknown source coverage, not a zero event population. Other valid sources remain queryable and servable.

Gaps accept legacy strings or records; record keys/sourceRefs are nullable arrays of strings. Streams/executions/views/candidates use arrays of non-null records. Retest dossiers accept strings or reference records. Inputs/downloads use hash-bound file-reference records. Consumed metadata containers are objects or explicit null; labels are nullable string arrays. Nullable unknowns and opaque metadata not interpreted by consumers remain intact. Coverage accepts the existing object and array forms.

Imported `revisions`, `aliases`, revision/identity status, intakeSourceId, and sourceSha256 are query-only and rejected. Normalization outputs (`labelObservations`, `automationIdentity`, `automationKind`, `classificationBasis`) are removed from imported items and recomputed from source facts. This prevents untrusted recursive render structures or forged derived facts; immutable source bytes and hashes are never rewritten.

## Supplied Script outcomes and separate confirmed PR measures

Automatic terminal outcome capture (#1119) is **unavailable**. The dashboard can
consume operator-supplied immutable evidence. This consumer contract does not
approve a producer or establish that a real job ran. Synthetic supplied inputs
must set `synthetic: true`; their browser details show that designation.

Use a descriptor with `type: script-job-outcomes` and this declared consumer schema:

```json
{
  "schema": "qa-progress-supplied-script-outcomes/v1",
  "job": "exact-job-name",
  "build": 10,
  "observedAt": "2026-10-30T12:00:00+08:00",
  "synthetic": true,
  "outcomes": [{
    "tc": "TC-1", "specFile": "specs/example.js",
    "class": "product", "outcome": "not-fixed",
    "reason": "needs-product-fix", "note": "Owner finding",
    "at": "2026-10-30T11:00:00+08:00"
  }]
}
```

Optional fields include `defectKey`, `prRef`, job/site provenance, and
`rerunEvidence`. Product findings without a defect remain explicitly **not-filed**.
No PR is required. Flaky class/reason maps to environment and keeps its original
classification and any conflict qualification. Safe unknown reasons remain visible.

The logical identity is the canonical tuple `[job, build, tc]`; a safe integer
numeric build is explicitly converted to its decimal string. String builds stay
exact. Paths, spec files, PRs and date ranges do not alter identity. Every duplicate
within an artifact is quarantined, including occurrences with different spec files.
The original source hash and zero-based outcome ordinal remain inspectable.

`at` must be a real timezone-qualified instant; it alone determines outcome dates.
Missing time remains untimed. Invalid asserted time is quarantined. No file mtime,
import clock, observation time or PR merge time repairs an outcome time. Unknown
`observedAt` stays null and competing revisions use the shared ambiguity rules.

For verified fixed outcomes, `rerunEvidence` names `candidateRevision` and exactly
three distinct `runs`. Each run supplies `id`, matching `candidateRevision`, `tc`,
`specFile`, timezone-qualified `at` at/before the terminal outcome, `result: pass`,
`retries: 0`, `visibleFailures: 0`, and an `evidence: {path, sha256}` reference.
Each referenced JSON contains the matching execution facts. Enclosing job/build
context applies unless execution evidence explicitly specifies a matching scope.
References are confined to the operator root, safe-content checked and hash
verified before any member salvage. All references are available through the
existing bounded evidence endpoint. Two passes, retry-assisted passes, duplicate
runs, a larger failing batch, mixed candidates/TCs/specs and naked counts remain
unsupported fixed claims, outside verified-fixed totals.

Create a trusted `qa-progress-dashboard-intake/v1` manifest with `sources` entries
`{id, type, path, sha256}`. Paths are relative to the trusted primary/injected root.
Register without application admission:

```sh
node skills/qa-progress/scripts/dashboard.mjs register --root PRIMARY --manifest MANIFEST
node skills/qa-progress/scripts/dashboard.mjs serve --root PRIMARY --port 8117
```

`register` validates original sources and publishes only the immutable catalog;
member diagnostics are returned. The browser's **Sync** performs first
application admission. Existing `intake` still immediately populates its review
index and application store. Reusing a source ID with changed bytes/descriptor
conflicts; use a new source ID for a genuine source revision. A partial source
retains independent members and quarantines the rest. Zero usable rows with rejects
is partial, never complete-empty. The shared per-source transaction commits the
source envelope, records and terminal receipt together.

Script correction values are typed objects containing exactly `outcome`, `class`,
`reason`, `note`. A separate nonempty correction explanation is mandatory. Identity,
event time, proof and PR confirmation cannot be corrected. Corrections retain raw
originals, revisions, mutation replay and CAS conflicts; explicit Clear restores
the selected raw value. Correcting to fixed cannot supply rerun proof. No all-job
fix rate or interval is calculated. Supplied evidence covers retained job/builds,
not an exhaustive daily population; even empty days remain unknown coverage.

**GitHub automation PRs** is a server-owned read-only Sync capability. It reuses
`automation-prs` and its existing GET search/detail reader with the exact accepted
repository, author and label selector. The browser submits allowed source IDs only.
The default capability requires the existing progress source-ledger directory;
missing ledgers are visibly unavailable and are never created by this reader.
The configured approved reviewer is required to trust existing owner answers.
There is no suggestion/confirmation writer, label call, job or bot in this path.
Sanitized immutable dashboard PR evidence contains facts, normalized digest,
existing answer revisions/history, original source age and page receipts; it
contains no raw PR body. Identical acquisition bytes replay without `readAt`
changing their source identity. Failed rereads retain last-good facts/answers and
show stale read qualification. Changed successful digests require reconfirmation.

MergedAt defines selected-span/day membership, with the fixed tracking start
2026-10-01T00:00:00+08:00. Suggested, confirmed, Other, stale, unread, open, draft
and unmerged evidence stay separate. Generic corrections are disabled for PRs.
Assistance shares use confirmed eligible AI-fix and new-automation PR cohorts
separately. TC fix rate is **AI-fix PRs only**, summed fixed / (fixed + not-fixed),
unit **PR-reported TC observations**. Jobs and other PR kinds never feed it.
Confirmation coverage includes confirmed Other / retained in-scope merged PRs;
this is retained-population coverage, not exhaustive acquisition coverage.

Applicable rate intervals use Wilson95 z=1.959964, integer components and visible n.
Zero denominators are unavailable. Coverage has no interval. Percent displays use
one-decimal half-even rounding; JSON rates/bounds use six decimals after full
precision calculation. TC intervals warn they **may be too narrow**, because TCs
within a PR correlate. Span/day measures are recomputed from their own integer
components, never averages of percentages.

Percent ties are rounded from integer ratios before binary multiplication can move
a decimal tie. Aggregated TC counts beyond the supported safe integer interval
range remain visible as exact decimal components; the interval is unavailable
with an explicit qualification, rather than making the entire calendar fail.

Within equal provider observation clocks, PR source equivalence uses the existing
normalized confirmable-facts digest. Raw title/TC ordering and all source candidates
remain retained. A validated confirmation-history extension selects the latest
genuine owner answer for those same facts; divergent histories remain ambiguous.
This does not change RTT/Script source ordering, mergedAt, or source observation clocks.

### Feature execution and candidate quality

The Feature testing area consumes the existing local Run/Summary evidence through
the server-owned `local-feature-execution/v1` adapter. A native capture is
`qa-progress-feature-capture/v1`; it is hash-bound to the configured `QA_PLANS_ROOT`
inventory and keeps the original run files, lineage, skipped entries and capture
clock. A missing or unreadable root is unavailable. A malformed run, missing Run
start, orphaned reclassification, contradictory Summary or conflicting lineage is
retained as a qualified exclusion with its reason; it is never turned into a zero
or a finished run.

Execution membership uses the authoritative Run start in Asia/Shanghai and the
same half-open interval as the calendar query. Summary supplies TC counts and
`handled = total - notRun`; pass, fail, blocked and not-run are separate units.
Running and paused runs remain in-progress. Daily points are recomputed from the
selected run-start cohort for that day, and the span is not a sum or average of
saved report totals. Complete-empty requires complete source coverage and no
excluded execution; otherwise the panel distinguishes partial, unavailable,
in-progress and untimed states and names the next evidence action.

Each retained execution view may carry candidate evidence with a stable candidate
ID, technical assessment, reason category, human verdict, Jira reference and
linkage confidence. Candidate quality is eligible only when the candidate is
bound to a coherent native capture and execution lineage, with the producer's
immutable `firstRecordedAt` as the cohort clock. Run start, file mtime, intake
and import time never substitute for it, and it is never backfilled. Missing
chronology or parent/run linkage remains visible in the breakdown and
untimed/exclusion population. Repeated rows with the same
`(executionId,candidateId)` are counted once. A Jira issue key alone never
collapses candidates from different executions.

The human verdict mapping is fixed: `real` and `duplicate` are true, and
`false-alarm` is false and must retain its reason. Blank and `needs-info` are
awaiting and do not enter the adjudicated denominator. Candidate quality is
`true / (true + false)` with visible numerator, denominator and awaiting count,
unit `candidate decisions`, and an applicable Wilson95 interval. A zero
adjudicated denominator is unavailable, while a complete empty candidate
population is a qualified zero. Technical assessment, human verdict, current
source status and linkage confidence remain separate fields. The same projection
feeds the single-day overview, each daily trend point and the drill-down
breakdown; TC pass rate, distinct issue count and PR measures never substitute
for candidate quality.

### Effective-dated metric targets

Targets are application data in the authoritative SQLite store, not browser
state. Schema version 5 adds `metric_targets` and `metric_target_history` beside
retained records and Sync receipts. `review.sqlite` remains disposable; rebuilding
or deleting it does not remove targets. Target rows are keyed by `(metricId,
effectiveDate)` and retain unit, numeric value, reason, mutation ID, committed
time and revision history.

Only declared metrics can carry targets. The single catalog, `metricId -> unit`,
is derived from the declared areas in `calendar/declared-metrics.mjs` (the same
definitions the calendar projection publishes as `areas`): `rtt-outcomes` is
`qualifying issues in selected range`, `script-outcomes` is `job/build/TC
outcomes`, `rca-stages` is `recorded stage events` and `feature-execution` is
`handled TCs / execution runs`. Because the unit is fixed per metric, target
segments are grouped by metric ID and a later effective date cannot create an
overlapping segment set. A row saved earlier with an undeclared unit stays
readable and is shown with its own unit; nothing is deleted or rewritten.

The bounded API lives in `targets/http.mjs`, which `record-http.mjs` only
dispatches to: `GET /api/targets`, `GET /api/targets/:metricId/:effectiveDate`
and `POST /api/targets`. A write requires a declared metric ID, that metric's
declared unit, an ISO date, a finite non-negative value, a reason, a stable
mutation ID and a non-negative expected revision. Only those seven fields are
read from the request body; the failure-injection seam is server-side
(`targetFault`), never a client key. An unknown metric returns 400
`TARGET_METRIC_UNKNOWN` and a unit other than the declared one returns 400
`TARGET_UNIT_MISMATCH`. A malformed percent-encoding in a path returns a
non-retryable 400 `INVALID_TARGET_ENCODING`. The `Origin` check on writes and
the loopback `Host` check are unchanged. The transaction acknowledges only after
durable commit. Replaying the same mutation and request returns the original
result without another history event; reusing the mutation ID with a different
request is a conflict. A stale expected revision returns 409 with the current
target so a second tab cannot silently replace a newer revision. Failed
transactions (503 `SAVE_UNAVAILABLE`, retryable) leave the prior target intact;
a failed read returns 503 `TARGET_UNAVAILABLE`. An unsaved draft keeps the
revision it was edited from, so a later refresh cannot rebase it silently.

The editor chooses the metric from the declared catalog and shows the unit
read-only. When the metric or effective date changes it reads
`GET /api/targets/:metricId/:effectiveDate` and fills the value with the latest
applicable target; an unset metric or a date before the first target stays empty,
and zero is shown as `0`. The expected revision comes from the row for exactly
that metric and effective date, never from a row with another date or unit. The
unsaved draft and the pending retry body (including its mutation ID) are kept in
in-memory page state keyed by metric and effective date, so a calendar re-render
does not lose them; a retry after a lost response replays the same mutation. The
pending body is dropped on an acknowledged save, or when the server definitively
rejects the request (4xx). A 409 shows the current revision and value and offers
to reload it or reapply the owner's value on the new revision. No browser storage
is used.

For an inclusive selected date span, target projection uses Shanghai calendar
midnights and half-open segments. Boundaries are the span start, span end plus
one day, and effective dates inside the span. Each segment uses the latest target
whose effective date is on or before the segment start. Before the first target,
the value is unset and has no met/missed judgment. Same-date edits keep history
and only the latest committed revision applies. Targets are never averaged,
applied retroactively or allowed to alter measured evidence. The browser shows
the metric/unit, value, effective date, applicable segments and revision history;
reload, a fresh browser context and a fresh backend process recover acknowledged
saves.

### Shared M12/M13 issue attribution

M12 and M13 use one shared issue-attribution projection, separate from Feature
candidate quality, TC execution and PR-based rates. Identity is the immutable
provider/site/issue tuple; explicit re-key or alias evidence may join identities,
but a bare key or duplicate reference never joins unrelated sites. The selected
span uses the issue `createdAt` in the Shanghai half-open interval. Missing or
ambiguous creation time, provider identity or source ordering remains qualified
and reviewable rather than guessed.

M12 (`ai-involved`) is the union of `ai-discovered`, `ai-filed`, `ai-assisted`
and legacy `ai-fix-confirmation`. M13 (`ai-escaped`) is a separate label and is
not inferred from the absence of M12. The latest source snapshot at or before the
requested knowledge cutoff supplies labels and issue facts; a later snapshot must
not leak backward into an earlier cutoff. Owner answers for discovered-only issues
remain eligible even when the corresponding Jira write is pending. Pending,
missing, stale and failed external writes are explicit states, never silent
negative answers. Label/link conflicts, divergent revisions and incomplete
denominators stay visible with their source references and qualification reason.

An owner-answer ledger whose index (`qp-index-ai-close-confirmations` or
`qp-index-ai-label-confirmations`) was never created is an empty answer set, shown
as "0 owner answers recorded" with its setup action (owner decision D4). The sealed
capture keeps the raw missing-index fact. A missing entry named by an existing
index remains a qualified gap.

Attribution rows expose distinct issue identity, created-date membership,
knowledge cutoff, labels, owner answer state, pending-write state and conflict
state. M12/M13 counts and intervals use their own declared population and unit;
they must not reuse candidate-decision or TC denominators. Repeated Sync and
overlapping source ranges are idempotent and preserve every original revision.

### RCA membership and recorded activity

The RCA panel displays verified shipped candidate captures independently of the event view span. Each selector fingerprint/resolution range has its own membership history, source observation and last complete age. A partial read retains comparable complete membership with provisional additions; changing the range does not retire another scope. Candidate IDs remain `rca-candidate:<immutable issue ID>`, while immutable source descriptors retain their capture IDs and aliases.

A server-owned `jira-rca-candidates` Sync capability composes the existing read-only acquisition path. Sync end is inclusive in the UI and converted once to the acquisition's exclusive `until`. Captured configuration and dates survive Retry; a real refetch creates a new linked capture. Acknowledgement covers the shared durable source/items/terminal transaction. Compatibility registry/index publication is separately pending, with its immutable intake manifest/receipt inspectable; ordinary verified capture replay can recover that publication. A package capability is labelled replay. Missing configured live reads remain unavailable.

No production four-stage source is installed. Candidate traversal, creation/resolution dates and read clocks establish no stage activity or stage-day zero. Candidate-approved, draft-approved, posted and knowledge-collected populations therefore remain unavailable. The internal native-stage consumer is tested with visibly labelled synthetic evidence in isolated stores; public JSON cannot appoint that internal envelope. RCA detail is read-only: correction and Clear are unsupported, while original revisions and any historical correction history remain inspectable.
