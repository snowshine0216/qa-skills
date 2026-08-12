# Stage 3 — Lifecycle, Projection, and Notification-State Contract

> **Status:** Pending. The former three-exclusive-partition notification plan is superseded by four active summaries, lifecycle generations, and a recent-assignment overlay.

**Goal:** Derive replayable lifecycle and meaningful-progress state from Jira plus committed evidence, publish race-safe projections, and create channel-independent material-delta/outbox records without performing delivery.

**Entry gate:** The full Stage 2 gate—A1–A4 and E1–E2—must be green on the promoted commit.

## Lifecycle Generations and Progress Clock

Each continuous period in which an issue satisfies the Stage 1 triage predicate is a `lifecycleGeneration`.

- Reconstruct `enteredAt` from changelog transitions involving status category, affected customers, project, escalation, release, and comment-author membership.
- For an already-qualifying backfill with no reconstructable entry transition, use the later of issue creation and the earliest retained qualifying Jira event—never fetch time.
- Exiting triage closes the generation. A later re-entry creates a new generation and baseline. Persist both so restart/rebuild cannot reset age.
- `lastMeaningfulProgressAt` is the latest qualifying in-generation event: entry, status/resolution transition, assignee/`processedBy` change, reproduction/information/blocker transition, concrete human/QE progress comment, or accepted automated comment containing concrete progress, reproduction, blocker, or a precise information request.
- Jira `updated` alone, formatting, scheduler fetches, unchanged model reruns, delivery, and warning acknowledgement do not reset the clock.
- `No progress ≥14 days` begins on the first successful hourly run at or after `lastMeaningfulProgressAt + 14×24h`; weekend time counts. Qualifying progress, closure, or predicate exit recovers it.

## Canonical Active Summaries

The projection exposes exactly four active-triage summaries:

| Summary | Rule |
|---|---|
| Escalated | Open defects with `customfield_10126.value === "Yes"`. |
| Unscheduled · AI proposed | Non-escalated untouched-unscheduled defects with an accepted calibrated proposal. |
| Unscheduled · Needs human review | Non-escalated untouched-unscheduled defects without an accepted proposal, including invalid, conflict, missing-roster, below-gate, and budget outcomes. |
| No progress ≥14 days | Cross-cutting active count; may overlap any preceding summary. |

An issue that is both escalated and untouched-unscheduled is shown as **Escalated**, receives disposition `qe_poc_not_applicable_policy_exception`, and has no ordinary proposal or assignment action. It remains visible and may also count as no-progress.

## Assignment Reconciliation and Recent Overlay

Stage 3 defines the projection/reducer states consumed by Stage 6; it does not perform Jira mutation.

- An unscheduled-only row leaves active membership when the service-authored assignment comment changes `supportOnly`, but remains in the same table as **Assignment reconciliation**, **Recently human assigned**, or **Recently human reassigned**.
- As soon as Jira reread observes either remote write—or an unresolved command otherwise causes predicate exit—the reconciliation/recent state takes presentation precedence. It is excluded from all four active summaries and from new-attention notification eligibility.
- An unresolved command remains visible regardless of age. A completed recent row remains until at least 24 hours have elapsed **and** both Teams and Feishu have successful inclusion receipts for that logical action.
- Escalated rows remain active during partial writes and after assignment. If a retained issue later qualifies again after exit, a new lifecycle generation returns it to active state.
- Retained rows preserve Jira state, assignee, latest sanitized comment, origin proposal/correctness, recorded provenance, correction action, searchability, and the reconciliation/receipt state.

## Writer-Owned Journals and Atomic Projections

- Authoritative events are immutable, schema-versioned, checksummed JSONL segments with one writer per segment. `serve`, each `run-once`, and notification delivery never append to the same file.
- Domain journals separately own lifecycle transitions, meaningful-progress events, proposal references, processor measurements, commands/receipts, delivery evidence, and retention events. Trace and cost remain independent streams.
- One projection publisher holds a global lease with a fencing token, snapshots all consumed segment high-water marks, builds a temporary generation, proves inputs did not change, and atomically swaps the projection manifest. Recovery proves the old process is dead and rebuilds instead of trusting partial output.
- Browser/read consumers never observe a partially written generation. Rebuild from Jira plus all committed segments must reproduce the same state, lifecycle IDs, summary membership, recent rows, warning state, notification deltas, and high-water marks.

## Material Deltas, Outbox, and Summary Inclusion

- Derive material deltas from lifecycle/category entry/exit, priority/status/assignee/progress changes, proposal disposition, reconciliation/recent-assignment movement, 14-day warning/recovery, and operational degradation—not from cosmetic text, fetch time, or unchanged reruns.
- Hourly ordinary deltas create Teams outbox items only. The daily summary creates independent Teams and Feishu items keyed by `(summary date, channel)`.
- Each channel owns dedupe key, attempts, uncertainty, retry state, and per-logical-action inclusion receipt. A successful delivery receipt, never enqueue alone, removes that action from the channel's carry-forward eligibility.
- `unsummarizedActions` retains post-18:00 and missed-delivery movements until included. Primary-window and carried-forward counts remain separate.
- Rebuild/replay must reproduce logical outbox membership and inclusion state without duplicating deliveries or action counts.

## Verification — Automated Checks (Blocking)

| Gate | Check | Literal command | Machine-checkable pass criterion | Evidence artifact |
|---|---|---|---|---|
| A1 | Lifecycle generations and exact meaningful-progress clock | `mkdir -p "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-3/automated/A1" && npx vitest run skills/customer-defect-triage/scripts/test/lifecycle-generation.test.mjs skills/customer-defect-triage/scripts/test/meaningful-progress.test.mjs --reporter=json --outputFile="/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-3/automated/A1/vitest.json"` | Exit 0; zero failed tests; exit/reopen/backfill/weekend cases and exact `14×24h` boundary pass without fetch-time resets. | `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-3/automated/A1/vitest.json` |
| A2 | Four-summary and overlap policy | `mkdir -p "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-3/automated/A2" && npx vitest run skills/customer-defect-triage/scripts/test/triage-summaries.test.mjs --reporter=json --outputFile="/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-3/automated/A2/vitest.json"` | Exit 0; zero failed tests; exactly four summary keys exist; cross-cutting no-progress overlap and `qe_poc_not_applicable_policy_exception` pass. | `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-3/automated/A2/vitest.json` |
| A3 | Assignment reconciliation and recent retention | `mkdir -p "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-3/automated/A3" && npx vitest run skills/customer-defect-triage/scripts/test/recent-assignment.test.mjs --reporter=json --outputFile="/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-3/automated/A3/vitest.json"` | Exit 0; zero failed tests; partial-write precedence, unresolved visibility, active-summary exclusion, escalated persistence, and 24-hour plus dual-receipt exit pass. | `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-3/automated/A3/vitest.json` |
| A4 | Material deltas and independent outboxes | `mkdir -p "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-3/automated/A4" && npx vitest run skills/customer-defect-triage/scripts/test/notification-delta.test.mjs skills/customer-defect-triage/scripts/test/notification-outbox.test.mjs --reporter=json --outputFile="/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-3/automated/A4/vitest.json"` | Exit 0; zero failed tests; cosmetic changes emit no delta; Teams/Feishu dedupe, uncertainty, carry-forward, and per-channel inclusion stay independent. | `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-3/automated/A4/vitest.json` |
| A5 | Writer isolation, fencing, atomic publication, and replay parity | `bash skills/customer-defect-triage/scripts/run.sh replay-lifecycle --fixture skills/customer-defect-triage/scripts/test/fixtures/multi-generation-timeline.json --crash-matrix skills/customer-defect-triage/scripts/test/fixtures/projection-crash-matrix.json --output-dir "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-3/automated/A5"` | Exit 0; `result.json.replayMismatchCount === 0`, `sharedWriterViolationCount === 0`, `staleFencePublishCount === 0`, and every projection reports exact segment high-water marks. | `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-3/automated/A5/result.json` |

## Verification — Eyeball Checks

| Gate | What to inspect | Literal generation command | Human pass criterion | Exact evidence artifact |
|---|---|---|---|---|
| E1 | Sanitized multi-generation lifecycle, four summaries, recent rows, deltas, and replay | `bash skills/customer-defect-triage/scripts/run.sh render-lifecycle-review --fixture skills/customer-defect-triage/scripts/test/fixtures/multi-generation-timeline.json --output-dir "/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-3/eyeball/E1"` | Reviewer traces every summary count, recent row, warning/recovery, delta, carry-forward item, and inclusion receipt to a journal event; replay high-water marks match A5. | `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage/gates/stage-3/eyeball/E1/lifecycle-review.md` |

Stage 4 remains blocked until A1–A5 and E1 are green on the promoted Stage 3 commit.

## Coverage Map

| Decision | Stage 3 proof |
|---|---|
| #679 overlap and proposal-applicability state | A2, E1 |
| #683 recent-assignment/reconciliation state | A3, E1 |
| #684 lifecycle generations, meaningful progress, deltas, and summary carry-forward | A1, A4, E1 |
| #685 writer-owned evidence, fencing, receipts, and replayable projections | A4, A5, E1 |
