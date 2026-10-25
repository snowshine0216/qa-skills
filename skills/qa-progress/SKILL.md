---
name: qa-progress
disable-model-invocation: true
description: Collect independent QA evidence inventories with honest source receipts and read their saved status.
version: 0.1.0
command: bash skills/qa-progress/scripts/run.sh
---

# QA progress

Orchestrates evidence collection over existing owners (specification #986,
`qa-progress/v1`). Use `bin/qa-skills run qa-progress --help` for syntax and
`--self-test` for module-loading proof.

When running the daily operation or updating the QA Progress Reporter routine,
read [`references/daily-reporter.md`](references/daily-reporter.md) for the
rolling-window, saved-package, delivery-order and no-write instructions.

## Operations

- `capture-history --input <JSON>` captures isolated historical provider evidence
  with immutable receipts and explicit coverage. Before capture, replay or period
  projection, read [`references/history-capture.md`](references/history-capture.md)
  for date bounds, primary output, recovery, source limits and the direct consumer API.

- `collect --input <JSON>` reads the customer RCA inventory (BCFR/BCED/BCDA/BCVE/BCIN,
  Defect, Affected Customers set) and the feature obligations inventory (QA Owner
  `cf[10520]` = the personal account, Release `cf[10422]` = each selected release,
  type Feature, no customer/PR filter). Input: `now`, `periodStart`, `actor`,
  `principal`, `sources`, optional `overlapCursor`.
  `automation-prs` reads only `mstr-kiai/web-dossier` PRs labelled `Test Automation`
  by `xuyin_mstr`, in every state, as delivery evidence (never verification or starts).
  T13 (ADR-0044/0045, query `automation-prs-query/v2` adds `updated_at`): each PR merged
  on or after 2026-10-01 00:00 (UTC+8) gets one read-only `gh api -X GET
  repos/mstr-kiai/web-dossier/pulls/{n}` while it has no suggestion, its `updated_at`
  changed, or its last detail read was unavailable (retried every run). It stores a
  `qa-progress-pr-suggestion` record (index `pr-suggestions`) only when the facts change:
  head ref, additions/deletions/changed files, `bodyDigest` (the body itself is never
  stored), the parsed `ai-qa/v1` results block (`valid|absent|invalid` + reason) and the
  suggested tags (kind and basis from the block, else branch `fix/`|`qa/` and title
  `QAC-569;`|`<KEY>: WDIO coverage` read together, agreement → basis `branch`,
  disagreement → `unknown`/`conflict`, none → `unknown`/`no-match`; human-assisted
  `false`; TC lists and counts from a valid block, else `null`; LOC = additions +
  deletions). A failed read stores the search facts only (`detail: unavailable` with the
  HTTP status, `suggested` and `resultsBlock` `null`) and keeps the receipt `partial`
  (gap `detail-unavailable`; the receipt's `details` gives `{inScope, ok, unavailable}`). Open and
  closed-unmerged PRs get no detail read.
  Suggestions never count on their own; only owner confirmations do (T13-02).
  T13-03 (ADR-0046, spec (d), amendment R10) adds two read-only, search-only Jira sources (no changelog
  reads, no Jira writes), with every date bound written as America/New_York wall time (`YYYY-MM-DD HH:mm`,
  DST applied; a lower bound inside the repeated 11-01 01:xx hour is written `2026-11-01 00:59`):
  `ai-closes` = `labels = ai-fix-confirmation AND issuetype = Defect AND statusCategory = Done AND resolved >=
  "<periodStart>" ORDER BY resolved ASC`, and the miss check `ai-close-candidates` = `issuetype = Defect AND
  statusCategory = Done AND status CHANGED BY <personal account> AFTER "<bound>" AND (labels IS EMPTY OR labels !=
  ai-fix-confirmation) ORDER BY resolved DESC`, whose bound is `periodStart` on its first run and afterwards the
  start of its last successful run minus 2 days. That start is the run's input `now`, so the caller must set `now`
  to the moment the run starts (not a later or rounded time), or the 2-day overlap shrinks. Each issue key (de-duplicated) is stored as one
  `qa-progress-ai-close-candidate` record (index `ai-close-candidates`): `issueKey`, `signal` (`label` or
  `miss-scan`), `hasLabel`, `status`, `resolution`, `resolvedAt` (converted to UTC+8), `firstSeenAt` and
  `candidateRevision` (digest of signal, label, status, resolution and resolvedAt); a revision is appended only when
  that digest changes. The `rtt-eligible` source is removed (`UNSUPPORTED_SOURCE`).
  T13-10 (addendum A1 §3, D21-D23, Def-2) adds two more read-only, search-only Jira sources over the whole window
  from the fixed tracking start 2026-10-01T00:00+08:00 (`AI_LABEL_TRACKING_START`, New York wall time
  "2026-09-30 12:00"; the input `periodStart` is ignored, amendment R13.7): `ai-labels` = `labels in (ai-discovered,
  ai-filed, ai-assisted, ai-fix-confirmation, ai-escaped) AND created >= "2026-09-30 12:00" ORDER BY created ASC` (no
  issuetype filter), and the miss check `ai-label-candidates` = `((reporter = <personal account> AND issuetype = Defect)
  OR labels = xuyin_q4_2026) AND created >= "2026-09-30 12:00" AND (labels IS EMPTY OR labels not in (<the same five
  labels>)) ORDER BY created ASC`.
  Each issue key (de-duplicated) becomes one inventory member with `signal` (`label` or `miss-scan`), `project`,
  `issuetype`, `createdAt` (UTC+8), `aiLabels` (the five AI labels it carries, lowercase, any case in Jira; other
  labels are not kept), `reporterIsOwner` and `q4Tracked`. `ai-escaped` is read but is not part of the AI-involved
  (M12) union of ai-discovered, ai-filed, ai-assisted and ai-fix-confirmation. Both sources are read in pages of
  100 (definition `pageSize`, sent as `maxResults`; sources without it send the same request as before).
  After every source, collect keeps one `qa-progress-ai-label-issue` record per issue key (index `ai-label-issues`, id
  `qp-ailabel-<digest(issueKey)>`; amendment R13): `issueKey`, `project`, `issuetype`, `createdAt`, `aiLabels`,
  `signal`, `reporterIsOwner`, `q4Tracked`, `presence` (`listed|gone`), `factsDigest` (digest of aiLabels, issuetype,
  createdAt, presence, reporterIsOwner and q4Tracked), `firstSeenAt` (kept across revisions) and `fetchedAt` (the
  `now` of the run that wrote the revision). A revision is appended only when the digest changes. A key both queries
  return in one run keeps signal `label`. `presence: gone` is set only when the run read both sources completely and
  the issue is in neither; a partial, failed or withheld read, or a run of one source, never marks anything gone. A
  gone revision keeps the last labels and signal; an issue back in either query gets a new `listed` revision.
  `status --views ai-labels` lists one row per record, newest `createdAt` first, then key: `issueKey`, `project`,
  `issuetype`, `createdAt` (UTC+8), `aiLabels`, `signal`, `presence`, `aiInvolved`, `hasAiEscaped`, plus a text line,
  and a summary over listed issues only (gone rows are shown but never counted): the deduplicated AI-involved total,
  a count for each of the five labels and the unlabelled-candidate (miss-scan) count. It has no confirmation state
  (T13-11 adds D items).
  A2-06 (#1120) adds the local, read-only `qa-plans` source. Its root is `QA_PLANS_ROOT` (environment, then the
  shared `.env`). It reads `<feature>/runs/*/test-results.md` through `lib/qa-plans/run-reader/readRuns.mjs` with the
  window `[periodStart, now)` by each run's `Run:` start. Each run is one member with `inProgress` (running/paused)
  and a `summary` (Summary TC counts; true fails = verdict real|duplicate with Jira; false fails = false-alarm with
  reason; awaiting = blank|needs-info; blocked = Findings kind blocker|setup|excluded). A malformed run is skipped
  and listed as a `run-malformed` gap (source partial); a missing or unreadable root makes the source failed.
- `confirm-batch --input <JSON>` (T13-02, spec (c), amendment R6; input `now`, `actor` =
  QA Progress Reporter) writes one `qa-progress-confirm-batch` record (index
  `confirm-batches`, id `qp-batch-<batchId>`, batchId `<UTC+8 YYYY-MM-DD>-<seq>`, seq from 1
  per day) listing every merged in-scope PR whose current facts have no confirmation: new
  PRs, PRs whose facts digest changed (the earlier answer pre-filled for kind, human-assisted
  and owner-corrected counts, each marked `(earlier answer)`, or with what the new facts say
  when that differs (amendment R8): `ai-fix (earlier answer; now suggests new-automation)`,
  `assisted: yes (earlier answer; now suggests no)`,
  `fixed 3 / not fixed 0 (earlier answer; block now says 4 / 0)`, or `(earlier answer; no block now)`
  when the new facts have no results block; LOC and results block show
  the new facts; the line ends `· facts changed`) and carried-over ones. Every batch renumbers: carried-over items first
  (oldest first, `(from MM-DD)` = UTC+8 date of the first batch that asked about that exact
  number and facts digest, omitted on that same day), then new ones by PR number descending.
  It returns `lines` to post (`Batch <batchId>`, then
  `P3 #25170 fix/… · ai-fix (branch) · assisted: no · fixed 6 / not fixed 1 · LOC 269 (+230/−39)`,
  with `· stale read (HTTP n)` while re-reads fail, then `unread: #n (…)` info lines for PRs
  never read, which can't be confirmed). A rerun writes a new batch (next seq) only if the
  set of (number, facts digest) items changed, else returns the existing batch with
  `written: false`; with nothing to ask, nothing is stored and the line is `Nothing to confirm`.
  Today's batches are found by record id, so a run stopped between a batch and its index write
  is repaired by the next run, not renumbered. A batch that crashed before posting and is rerun the
  next day stays unindexed, and its items reappear as new, without `(from MM-DD)`; nothing is lost,
  since that batch was never posted (amendment R9.1).
  T13-03 (amendment R10) adds R items, numbered separately (`R1`…) after the P items: carried-over
  candidates (oldest batch first), then AI-close candidates with no answer, then labelled closes no earlier batch
  has shown; each group newest `resolvedAt` first, then by key. Lines read
  `R1 SYN-101 Done (Not Reproducible) 10-20 08:32 · label: no · AI close?` and, for a labelled close,
  `R2 SYN-102 Done (Fixed) 10-20 08:40 · label: yes · counted`. A labelled close counts without an answer,
  whatever its resolution, and is shown in one batch only (never carried over). A candidate is asked until
  answered; once answered it is not asked again, even if it later gains the label.
  T13-11 adds D items (`subject: ai-label`, `ref: issueKey`), numbered separately after R items.
  Listed `miss-scan` issues without a valid answer are asked: carried first by oldest batch, then new by
  `createdAt` descending, then key. A line reads
  `D1 SYN-101 Defect · created 10-17 · reported by you · AI labels: none · which apply?`.
  Q4-only issues show `· xuyin_q4_2026` instead of `· reported by you`; issues in both show both.
  Created dates and `(from MM-DD)` use UTC+8; carry-over dates bind to the first batch asking the exact
  `(issueKey, factsDigest)` and are omitted that same day. `none` is final for that digest. A changed digest
  re-asks a still-unlabelled issue with `· earlier answer: none` (or space-separated short labels) before
  `· which apply? · facts changed`; the prior answer needs reconfirmation. Labelled/gone issues are excluded.
  An answer with a non-null pending `labelWrite` never re-asks, even after a digest change (D30).
- `confirm --input <JSON>` (T13-02) appends `qa-progress-pr-confirmation` revisions (index
  `pr-confirmations`). Input: `now`, `actor`, `reviewer`, `sourceRef` (the chat message of the
  owner's reply; required, one line of at most 200 characters, never secret-shaped), optional `okAll` (boolean, R12), `answers: [{batchId, itemNo, values}]` with `values` keys
  `kind` (`ai-fix|new-automation|other`), `humanAssisted`, `tcsFixedCount`,
  `tcsNotFixedCount`, `loc` (counts and `loc` whole numbers 0–10,000,000); `{}` means ok as shown. `reviewer` must equal the approved
  reviewer `QA_PROGRESS_APPROVED_REVIEWER` (env, else the local `.env`), else
  `HUMAN_REVIEWER_REQUIRED` (exit 1, nothing saved); it may be the same as `actor`. Only a
  malformed request (bad JSON or types, missing fields, a bad `sourceRef`, duplicate items, the
  same PR answered through two batches) or an unknown `batchId` is `INVALID_REQUEST` (exit 1)
  for the whole request, before any write (amendment R7).
  Each answer is then judged on its own: `saved[]` (basis `accepted-suggestion` when every
  saved value equals the current suggestion, else `owner-corrected`, R8: so `ok` on a
  pre-filled earlier answer that differs from the new suggestion is `owner-corrected`; TC lists
  kept only while the saved counts are the results block's) and `refused[]` with `UNKNOWN_ITEM` (no such item in that batch,
  `number: null`, or `issueKey: null` for an R item), `STALE_REVISION` (the PR's facts digest changed after the batch),
  `KIND_REQUIRED` (kind `unknown`, shown or given) or `COUNTS_REQUIRED` (a blank count not
  given explicitly). A confirmed `loc` may be `null` when GitHub gave no counts (shown as `–`);
  the owner can set it with `loc`. Refused and unanswered items carry over. A confirmation binds to
  (number, facts digest): a re-read with the same digest keeps it, a failed re-read does not
  invalidate it, a changed digest makes it `stale` (not counted) until re-confirmed. The
  latest revision wins and history is kept; the same values for the same facts are a no-op
  (`replay: true`) whatever `sourceRef` or `now`. This proves policy, not identity.
  T13-03: an R item takes only `values: {aiClose: true|false}` (any other key, or a P item with `aiClose`, is
  `INVALID_REQUEST`). It appends `qa-progress-ai-close-confirmation` revisions (index `ai-close-confirmations`,
  bound to the issue key; the latest answer wins). On a candidate,
  `{}` or `true` saves `aiClose: true` (`accepted-suggestion`) and `false` saves `aiClose: false`
  (`owner-corrected`). On a counted (labelled) item, `false` overrules the label (`owner-corrected`); `{}` and
  `true` save nothing (`basis: counted-by-label`, `replay: true`) unless the latest saved answer is `false`: then
  they save `aiClose: true` (`owner-corrected`; the latest answer wins, amendment R11). Only an unanswered candidate
  the label does not count is refused with `STALE_REVISION` when its `candidateRevision` changed after the batch (it
  is asked again in the next batch); a counted item, or an issue key with an earlier answer, takes the answer and saves
  it with the current `candidateRevision` (amendment R12). The optional request-level `okAll: true` (set by the Reporter
  for the owner's `ok all`) makes counted items no-ops and never turns a saved `aiClose: false` into `true`.
  T13-11: a D item takes `values: {labels: [...]}` (optional array of strings; wrong shape is
  `INVALID_REQUEST`). Short or full `ai-*` names are case-insensitive; stored labels are short names in
  canonical order `discovered`, `filed`, `assisted`. `[]` (also `['none']`) means none. Vocabulary errors
  refuse only that item: `LABEL_NOT_ALLOWED` for fix-confirmation/escaped (short or full) or none mixed with
  labels, `UNKNOWN_LABEL`, `DUPLICATE_LABEL` after normalization, and `LABELS_REQUIRED` for `{}` without
  `okAll`. `UNKNOWN_ITEM` has `issueKey: null`. Valid items in the same reply still save; an R and D item
  for the same issue are independent. Facts-drift `STALE_REVISION` applies only when the current issue would re-ask;
  otherwise an old-batch correction binds to the current facts digest and candidate ledger revision. A concurrent
  confirmation change can also return `STALE_REVISION` without saving that item: re-read and explicitly retry the
  answer; never automatically retry a label write.
  Each answer appends `qa-progress-ai-label-confirmation` (index `ai-label-confirmations`,
  id `qp-ailblconf-<digest(issueKey)>`): issueKey, batchId, itemNo, candidateRevision, factsDigest, labels,
  labelWrite, basis, sourceRef, reviewer. Explicit answers use `owner-answer`; new D items under
  `okAll: true` plus `{}` save none with `ok-all-none`. A pre-filled re-ask under `okAll` keeps its earlier
  answer and appends `owner-answer` bound to the current digest. Same labels and digest replay without a
  new revision, regardless of time/sourceRef, and repair an interrupted index write.
  `labelWrite` is null for none or labels already present; otherwise it contains only absent full labels
  and `sha256 = digestValue({issueKey, addLabels, confirmationId})` using canonical JSON, where
  `confirmationId = <recordId>:r<revision>`. The result's `labelWrites[]` returns
  `{issueKey, addLabels, confirmationId, batchId, itemNo, sourceRef, sha256}` for Jira Bot, including on
  replay with the saved provenance. Confirmation is effective immediately while the write is pending;
  this operation never writes Jira. Dropping a landed label removes nothing: tell the owner to remove
  it in Jira; that landed label keeps counting. `status --views ai-label-confirmations` is read-only:
  latest rows show issueKey, labels, basis, labelWrite (`pending|none`), batchId, itemNo, factsDigest.
- `backfill --input <JSON>` imports supplied, evidence-linked records: `issue-attribution`
  (independent discovery/filing/assistance axes, disposition, source-backed or attested
  provenance, actual or `null` dates), `pr-classification` (title first, then
  plan/body/diff/review basis) and `pr-link`. Input: `now`, `actor`, `records`.
  Attempts, tests, reviews or usage are refused, never inferred.
- `record --input <JSON>` is the recorder ingress for originating owners (today
  `qa-wdio-fix-jobs`, through its `run.sh record`). A `task-start` must be saved
  before any other event of that task; a stable `eventId` makes retries no-ops; a
  failed save returns `pendingImport` with its retry key. Roadmap Track A capture
  (ADR-0039/0040): a `rerun-batch` (candidate revision, configuration, exactly three
  runs with retries and visible failures, sibling result, receipt) and optional
  fields on `task-start` (spec file, error type and excerpt, automation commit,
  product build, Jenkins URL), `attempt-start` (model, effort) and `candidate`
  (files and lines changed, patch digest); usage adds `tool-call-errors` and
  `wall-time-seconds`.
- `labels --input <JSON>` plans and (with a fake writer) applies outcome-neutral
  `ai-fix-confirmation` intents. Real Jira label writes stay disabled without
  qualified setup. Retired by ADR-0046 (T13-08 removes it); RTT now comes from the
  `ai-closes` and `ai-close-candidates` sources.
- RTT verification sources (A2-03, #1117): `ai-verify-pass`, `ai-verify-failed`,
  `ai-verify-blocked` are read-only, search-only Jira sources collected into the
  source inventory (`lib/rtt/ai-verify.mjs`); collection does not read changelog.
  These RTT queries have no issue-creation cutoff: a September defect verified in October belongs to the
  verification population, including the transitional `ai-fix-confirmation` label. AI-label discovery keeps
  its separate creation cutoff.
  The reason parser reads Jira's `fields.comment.comments[].body`; missing or
  malformed comments retain `reasonComment: missing`, and a declared truncated
  comment page makes the inventory partial without claiming a newest reason.
  During migration `ai-fix-confirmation` is read as `ai-verify-pass`; an issue
  with old and new labels counts once. The label decides the outcome. Jira Bot
  writes one reason comment per outcome, on its own line:
  `ai-verify: <outcome> [<code>] — <note>` (outcome `pass|failed|blocked`;
  separator `—` or `--`; case-insensitive; the newest matching comment wins).
  Codes: failed `fix-not-working`, `regression-found`; blocked
  `build-not-deployed`, `env-down`, `access-denied`, `data-missing`,
  `steps-unclear`; pass sub-reason `not-reproducible` (counted as passed).
  A missing or unrecognised code on failed/blocked reads `unknown` and keeps the
  note; a comment without a valid `ai-verify:` line is malformed and ignored.
  Example: `ai-verify: blocked env-down — 502 on Library login`.
- `draft-rca --input <JSON> --rca-owner-root <dir>` drafts one unreviewed short
  RCA after verified workaround (or later product-fix) save/readback through a
  draft-only owner path that never writes Jira or publishes. Product-fix
  requires confirmed exact-target save/readback; same-episode path changes append
  one lineage. `review-batch` decides verification/RCA/lesson/plan independently.
- `review-fix --input <JSON>` records the owner's 1-minute verdict on a fix as a
  `human-review` event (ADR-0039 §2; the only writer of that kind, so `record` refuses
  it). Input: `now`, `actor` and `reviewer` (the same human reviewer), `owner`,
  `taskKey`, the card's `candidateRevision` and `expectedRevision` (`null` for the
  first review, else the revision being corrected), `verdict`
  (`accepted|edited|rejected`), `rootCause`, `fixQuality`, `reviewSeconds` (measured by
  the agent from showing the card to the answer, above 0; stored with
  `reviewSecondsSource: agent-measured`), `sourceRef` (where the owner answered, e.g.
  the chat message reference) and an optional `note` (≤200 characters). Nothing is
  defaulted. The reviewer must equal `QA_PROGRESS_APPROVED_REVIEWER` exactly (case and
  spaces count). Through `bin/qa-skills run qa-progress`, the wrapper sources the
  `.env` beside it (the primary checkout's) into the environment before node starts,
  so a value there overrides an exported `QA_PROGRESS_APPROVED_REVIEWER`; the
  environment wins only when run directly (`node skills/qa-progress/scripts/run.mjs`).
  Either way node then falls back to the first `.env` file that exists: the primary
  checkout's, so `~/.qa-skills/.env` is read only when the primary checkout has no `.env`
  (an empty environment value counts as unset; a blank one matches no reviewer). An
  unset value, a different reviewer, an actor that is not the reviewer, an owner skill
  or an actor that recorded the task's events (both in any case) is refused with
  `HUMAN_REVIEWER_REQUIRED` (exit 1). This proves policy, not identity: an agent with
  access could still type the approved id, so `sourceRef` points every verdict back to
  the owner's own words. Owner step O3a (once, on HANM8031-B): set
  `QA_PROGRESS_APPROVED_REVIEWER=<your-reviewer-id>` (a plain id, no spaces or quotes)
  in the primary checkout's gitignored `.env` (`~/Documents/Repository/qa-skills/.env`);
  never commit a value. A candidate that is no longer the task's latest, or an expected
  revision that is not the current one, is refused with `STALE_REVISION`. A
  `product_bug` root cause stores `fixQuality` `wrong` with `fixQualityRule:
  product-bug-test-change` (checklist step 8) and keeps the owner's own answer in
  `answeredFixQuality`. A correction appends the next revision and never edits the
  earlier one; an unchanged retry is a no-op. `STORE_BUSY` means a live writer holds
  the store's `.writer-lock`; stderr names it (`store busy: <lock path> is held (<owner>)`).
  A lock left by a killed writer (its PID is dead on this host, or its owner cannot be
  checked and it is more than 10 minutes old) is removed on the next save, which writes
  `stale lock removed (<reason>: <owner>)` to stderr and retries once; a live writer's
  lock is never removed. After a failed save (`STORE_BUSY` and
  other exit-3 failures), re-send the original `review-fix` input unchanged, including `now`:
  if the failed attempt did save, the identical resend is a replay no-op, while
  a rebuilt input with a new `now` is refused with `STALE_REVISION`. The returned
  `pendingImport` is the stored event, which `review-fix` refuses and `record` never
  accepts.
- `status --input <JSON>` is read-only: `sources`, `asOf`, optional `views`
  (`["attribution", "repair-tasks", "track-a", "fix-attempts", "rtt", "review-queue", "pr-tags", "ai-closes"]`;
  `rtt` reads `unavailable (replaced by ai-closes)`; `ai-closes` lists one row per AI-close record, newest
  `resolvedAt` first: `issueKey`, `signal`, `status`, `resolution`, `resolvedAt` (UTC+8), `state`
  (`counted-by-label`, `yes`, `no` or `unanswered`; a `no` overrules a label) and the `batchId`/`itemNo` of the
  last batch item that showed it, plus one text line each;
  `pr-tags` lists each suggested PR (newest number first) with its suggested tags,
  its confirmation (`none`, `confirmed` or `stale`, with the latest answer and its `history`;
  line suffix `· confirmation: none` or
  `· confirmed: ai-fix, assisted no, fixed 2 / not fixed 1, LOC 269 (accepted-suggestion, r2)`,
  plus `· confirmation stale` when the facts digest changed), its detail-read state and one text line
  each (`unread` when no detail read ever succeeded; `stale read` with the latest good revision
  as `lastGood` while re-reads fail), a stable `factsDigest` (title, branch, LOC, results block; TC lists sorted and de-duplicated,
  title trimmed and single-spaced),
  plus `open: n, asked after merge` and the
  closed-unmerged numbers when `sources` includes `automation-prs`;
  `review-queue` lists each task's latest candidate as `pending` with its review card
  (flags, diff summary, 3/3 and siblings, then the questions) until it has a
  `human-review`, else as reviewed with every revision; `track-a` needs
  `cohort: {start, end}` and reports S/V/U/P, the 3/3 verification gate on a batch
  that reran every failed test the obligation names, `failedTcs` plus `failedTc`
  (2/3 = flaky, fewer = rerun-failed, none named = obligation-has-no-failed-test;
  all pending), false fixes and resource totals among recorded tasks only;
  `fix-attempts` derives one `fix-attempt.schema.json` 1.1 record per attempt, with
  `user_turns` from `user-turns`, `cost_usd` only from reported `cost-usd` events
  (with `cost_source` and `cost_model`; never priced from tokens), the human fields
  from the latest `human-review` on the attempt's candidate, and
  `null` plus a reason for every unrecorded field, see
  `skills/qa-wdio-fix-jobs/eval/MAPPING.md`) and `freshness`
  (`{ "<sourceId>": { "maxAgeHours": n } }`).
- `report --input <JSON> --period week --as-of <instant>` writes one frozen weekly
  snapshot (Markdown plus the `eval_report.json` object) to the store with readback.
  The input names `actor`, `now` and the `sources` (and optional `freshness`) to check
  for blockers; the as-of cannot be after `now`. The week is the Asia/Shanghai
  [Mon, next Mon) week the as-of closes: a Monday 00:00 as-of reports the week just
  ended, an as-of inside a week reports it to date as `partial`. The as-of is
  stored in one canonical `+08:00` spelling. Only events before the as-of count, and
  each source reads the inventory revision and receipt in force at the as-of, so a
  rerun is a no-op even after a later collect; `sources` records each inventory
  revision and pinned receipt read. Late evidence timed before the as-of makes a new
  snapshot that `restates` the head of that cutoff's chain (the snapshot no other
  one restates, never ordered by run clock) and keeps the chain's `original`; the
  first snapshot is its own `original` (#986 AC41).
  It shows the 3/3 gate, the roadmap Track A metrics with n, numerator/denominator
  and coverage, a trend over the 4 previous weeks (weeks before capture began on
  2026-10-15 read `not captured` and their tasks stay hidden; the week of 10-12 is
  labelled `partial capture`), record completeness, and blockers (sources not
  complete or stale, pending reviews, usage unavailable). Verdict metrics (success
  rate, accepted-only count, per-accepted-fix figures, success by root cause, verdict
  count and mix) read the latest `human-review` revision on the task's current
  candidate: an accepted fix reached 3/3 and `edited` counts as accepted, with the
  accepted-only count beside it. A fix with no review on its current candidate (never
  reviewed, reset by a newer candidate, or reviewed after the as-of) stays `pending`,
  is excluded from verdict denominators and is counted under blockers; the success
  rate still divides by every started fix. A fix with no candidate yet has nothing to
  review and is not pending; the verdict evidence counts this week's pending fixes and
  the blocker every recorded task's. The fix-quality line counts the `wrong`
  verdicts forced by `fixQualityRule: product-bug-test-change`; the owner's
  `answeredFixQuality` is never shown. The false-fix rate reads `unavailable (no
  agent_claimed_success source)` and tool calls `unavailable (no tool-call source)`.
  Per-accepted-fix cost (`cost-usd`), turns (`turns` = modelCalls), user turns
  (`user-turns`) and tokens (input + output, equal to grok's own total) average only
  the fixes that have them: unavailable at 0% coverage, `partial` with coverage below
  100%. A later cumulative reading of a meter replaces the earlier one, and an
  `incomplete: true` re-read marker leaves that fix not covered; a stored non-integer
  `turns` or `user-turns` leaves that fix not covered for it (`invalid-turns`), never rounded. A session without
  `primaryModelId` records no `cost-usd`, so that fix is not covered for cost.
  Record completeness counts fixes with a rerun batch and a safety scan of the current
  candidate, a verdict and usage; it reads `unavailable (no safety-scan source)` until
  a safety scan is recorded on any task in the snapshot, not only this week's. No targets and no
  verdicts before 2027-01-04.

## Confirmation reply grammar (QA Progress Reporter's mapping contract)

The Reporter parses the owner's reply; the CLI never does. It maps the reply to one `confirm`
input and echoes back what was saved and what was refused, item by item. It never guesses:
an item it can't parse gets nothing saved and is asked about once.

- Case-insensitive; items are separated by `;` or newlines. A reply without a batch id answers
  the latest posted batch; `<batchId> P3 …` (e.g. `2026-10-21-1 P3 assisted`) answers an older
  batch (a later correction appends a revision). A bare number is a P item (`3: …` = `P3 …`).
- `ok all`: every confirmable item as shown (`values: {}`). Items with kind `unknown` or blank
  TC counts are left out and asked about once.
- `ok all except P3, P5`: those items get no answer and carry over.
- `P3 ok`: `{}`. On a re-asked (`facts changed`) item this keeps the earlier answer as shown,
  not what the suggestion now says; to take that, name it (`P3 fixed 4 notfixed 0`, `P3 kind
  new-automation`, `P3 not assisted`).
- `P3 assisted` → `humanAssisted: true`; `P3 not assisted` → `humanAssisted: false`.
- `P3 kind ai-fix|new-automation|other` → `kind`.
- `P3 fixed 4 notfixed 1` (also `not fixed 1`, and `fixed 4, not fixed 1`) →
  `tcsFixedCount: 4, tcsNotFixedCount: 1`. Blank counts are confirmed only this way, e.g.
  `P3 fixed 0 notfixed 0`.
- `P3 loc 250` → `loc: 250` (also how a LOC that GitHub didn't give is set).
- R items (AI closes, T13-03): `R1 yes`, `R1 ok` → `{}` (on a candidate: `aiClose: true`); `R1 no` →
  `aiClose: false`. `ok all` answers every R item `{}` with the request marked `okAll: true`: candidates save yes,
  counted (labelled) items save nothing, and an earlier `no` is never reversed (amendment R12). A labelled close is overruled later with `<batchId> R2 no`; only an
  explicit `R2 yes`/`R2 ok` (or `<batchId> R2 yes`) reverses that `no` (amendment R11).
- D items (AI labels, T13-11): `D1 discovered` → `{labels: ['discovered']}`;
  `D1 discovered filed` → `{labels: ['discovered', 'filed']}`; `D1 assisted` → `{labels: ['assisted']}`;
  `D1 none` → `{labels: []}`. Short or full names (`ai-discovered`, `ai-filed`, `ai-assisted`) are
  case-insensitive. Reject fix-confirmation/escaped (including full `ai-*` names), unknown words,
  duplicates, or none mixed with labels, and ask once; never guess.
  `ok all` maps each D item to `{}` with request-level `okAll: true`: new items save none and write
  nothing; pre-filled re-asks retain their earlier answer bound to the current digest.
  `ok all except D1, D3` omits those answers, so they carry over. `<batchId> D1 discovered` corrects
  an older batch with a new revision (latest wins; a replay is a no-op). Echo returned `labelWrites[]`
  to Jira Bot exactly; the owner's D answer authorizes only those additions. If an answer drops a
  label already in Jira, tell the owner to remove it there; no removal is authorized by `confirm`.
- Parts combine (`P3 assisted fixed 4`, `5: fixed 4, not fixed 1`); fields not mentioned keep
  the shown value.

`--fixture-root` injects a temporary store; `--main-root` names the primary checkout
(default: resolved primary root, `output/q4-workflow-evidence/2026-q4/records/progress`).
`--source-package` replays a retained sanitized Jira package instead of live reads.

## Guarantees and limits

1. Every read saves a source receipt (pages, history coverage, field coverage,
   principal, query, versions) and the inventory advances only after that receipt
   is read back. A partial, failed, denied or unavailable read keeps the last
   successful snapshot and its original as-of beside the new gap.
2. Disappearance or an owner move keeps historical membership; zero current
   matches is never a whole-quarter zero. Broad customer membership gives no
   personal credit.
3. Changelog events are immutable: replay is a no-op, changed bytes are a
   recorded conflict, and restarts keep the first accepted actor/time.
4. Unique discoveries exclude duplicate, rejected, already-known and unreconciled
   findings; personal credit needs substantive activity or explicit delegation, not
   authorship, a label or a bot identity. Overall shares stay unavailable until
   membership is reviewed complete; known-attribution shares are labelled conditional.
5. Collection never runs repairs, FC, CI, RCA, labels or deliveries and writes
   nothing to Jira. A complete read is not proof of permissions or full history.
6. Only requested fields are stored as changelog events.
7. Refused content withholds that one source behind an `unsafe-content` gap and a
   failed receipt.
8. Receipts carry `events {staged, saved, withheld}` and `contentSafety`.
9. Jira's rotating `nextPageToken` is not part of a page digest, so an unchanged rerun is a no-op. If a rerun of the same run (same `now`, sources and period) reads different data, its receipt conflicts with the stored one: that source fails behind a `source-receipt-conflict` gap, nothing new is saved for it, its last successful snapshot stays current, and the other sources continue; re-run at a new time or reconcile the stored receipt.

Exit codes: 0 complete or partial (see `disposition` and `gaps`), 1 invalid usage,
2 missing Node, 3 execution failure or a fully failed collection.


## Offline replay runbook

Scheduler-independent. No live network/label/send/publication.

1. \`qa-skills run qa-progress --self-test\`
2. \`replay --input <collect.json> --source-package <retained.json> --fixture-root <temp>\`
3. \`status\` / \`backfill\` / \`record\` / \`review-fix\` / \`labels\` / \`draft-rca\` / \`review-batch\` / \`carry-lessons\` / \`prepare-digest\` / \`select-goals\` as needed
4. On \`STORE_BUSY\` / \`STALE_REVISION\`: wait, re-read, retry once (a \`.writer-lock\` left by a killed writer is removed on the next save with a \`stale lock removed (...)\` stderr line; never delete a lock by hand)
5. Uncertain label/delivery: reconcile before retry
6. Unset credentials and real writers stay disabled; offline proof never claims live qualification, #935 closure, or Ship
