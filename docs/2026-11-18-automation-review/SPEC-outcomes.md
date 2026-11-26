# Spec: `outcomes` (automation-review, V1)

Status: **approved 2026-11-18**. Module of [CAPABILITY-MAP.md](CAPABILITY-MAP.md).
Depends on `review-contract`, `review-run`.

## Objective

Record, as append-only events, every later fact that tells whether an earlier call was right, so
the scorecard can settle it and the rules can use it. This is how a POSSIBLE PROD call later becomes
"genuine prod" or "not an issue" without anyone editing an old run.

## Who records what

| Truth | Recorded by | Where |
|---|---|---|
| Hand verdict (local executor) | `hand-check` | `outcomes.jsonl` `hand-verdict` + `hand/<slug>.json` |
| Hand verdict (done by a person) | `run.sh outcome add … --event hand-verdict` | `outcomes.jsonl` |
| **Clearance attribution** | every review run, for every open call of a TC seen passing | `outcomes.jsonl` `clearance` |
| Known issue promoted | `run.sh known add --from-case …` | registry + `outcomes.jsonl` `known-promoted` |
| Jira defect naming the TC, and its genuineness | the scorecard's Jira reader and settle step (already exists) | scorecard ledger. Not duplicated here |
| Script fix merged and green for 14 days | the scorecard's fix rows (already exists) | scorecard ledger |
| Your answer ("this call was wrong / right") | the scorecard's Needs-your-input queue | `corrections.jsonl`, the single owner-answer store |

`jira-linked` and `fix-green` stay reserved event kinds in the contract. V1 does not write them,
because the scorecard derives both from its own sources and one fact must not have two writers.

## Clearance attribution

- **Open calls** = earlier calls (any origin: this skill's, and Grok's from the scorecard ledger,
  read-only) on a TC that have not settled yet, at most 30 days old. If the ledger is missing or
  locked, only this skill's open calls are used, and the run notes `GROK_OPEN_CALLS_UNAVAILABLE`.
  It never fails the run.
- **Seeing a pass:** a TC counts as passing in this run only when its spec ran in a completed
  build and the TC is not in that build's failed list. For jobs with open calls, gather fetches the
  console even when the build is green (bounded by the open-call list). A job that didn't run the
  spec gives no evidence.
- **Attribution (pure):** `specChanged` = `git log <failCommit>..<passCommit> -- <spec> <helpers>`
  is non-empty; `productChanged` = the Library build differs. The attribution is
  `test-changed-only`, `product-changed-only`, `both` or `neither`.
- **Settling:** `test-changed-only` settles an open POSSIBLE PROD call as a false prod call, and an
  open SCRIPT call as a correct one (owner, 2026-11-18). This applies to Grok `review.*` rows too:
  the scorecard reads the event by TC. The other attributions are shown, not settling.
  *Clarified 2026-11-26 (#1263):* not settling, but `hand` does not dispatch an open call with any clearance
  (SPEC-hand-check "Selection", owner decision A); the call stays open here.
- One event per (open call, first passing run). A later pass doesn't add another event.
- **Clarified in F0 (2026-11-20):** a failing build's console that Jenkins answers HTTP 404 for (build discarded) is warned as `clearance: console <job>#<n> discarded by Jenkins (HTTP 404); commit stays unknown, no attribution`; any other read failure stays `not read (… failed (HTTP <status>))`, never with the response body. Before Jenkins is asked, a copy an earlier run of the profile saved (named with its sha256 in that run's `gathered.json`, sha256 still matching) is reused and listed in `clearance.consoles` with `savedFrom: <runId>`.

## History API (pure, used by `review-run` → `rule-engine`)

`historyFor(caseKey, { runs, outcomes, asOf })` → the last 5 calls with class, hand verdict and
clearance, the latest owner-confirmed decision (if any), and the open calls.

## Clarified in T16 (2026-11-19)

- **Open calls:** classes POSSIBLE PROD, SCRIPT, IMAGE and ENV only (KNOWN and NOT ASSESSED claim
  nothing a pass can test; job-level ids never), 0–30 days before the review date, from this
  profile's earlier runs and from the scorecard ledger's latest `pipeline-tc` revisions (Grok rows:
  no `origin`, or `grok`). Other profiles' runs are not read.
- **Settled** (pure, `outcomes/openCalls.mjs`): a `test-changed-only` clearance on a POSSIBLE PROD or SCRIPT
  call (an IMAGE or ENV call is *suspended*, see below); a
  conclusive hand verdict (PASS, FAIL PRODUCT, FAIL SCRIPT) naming it, or naming none and dated on or
  after it when it is the TC's latest call on or before the verdict; an owner `verdict` correction in
  the scorecard's `corrections.jsonl` on the call's row id (areview ids per SPEC-scorecard-areview §1);
  a Grok row whose hand verdict is product / hand-pass or that is marked known.
- **One event per open call, ever** (dedupe key `value.call`): the first passing run writes it, with
  whatever is known; a later pass with better facts adds nothing. A non-settling clearance closes the
  call for clearance only (it stays open for hand verdicts and owner answers).
- **Seeing a pass:** the build is completed (SUCCESS, UNSTABLE or FAILURE, and the suite printed its
  `Run <n> test cases` summary), later than the failing build, and certain (every failed-list token
  expands to TC ids). The spec ran when a WDIO reporter line (`RUNNING|RETRYING|PASSED|FAILED in …
  file:///specs/…`) names it; it counts only when its last status is PASSED, or FAILED with other TCs
  listed for that spec (a crashed spec lists none: no evidence). Specs match by whole path segments
  (a Grok row may name only the file). Green MultiJob children are not fetched.
- **Consoles:** only view jobs whose assessed build is SUCCESS and that have open calls, once per job;
  saved under `evidence/_consoles/`, listed (path, sha256) in `gathered.json` `clearance.consoles`,
  never turned into cases. For a call seen passing whose commit or Library build is unknown (every
  Grok call), the failing build's console (ledger `facts.build`) is fetched once to read them.
- **Grok calls:** `settles` is null, `value.call` is the ledger row id, `failRun` is `grok:<date>`,
  helpers are unknown (git paths = the spec that ran).
- **Unknown inputs** (a commit, a Library build, a failed git log) stay null and the attribution is
  null (additive in the contract); the event is still written and shown, never settles.
- **Git:** read-only `log`; when a commit is missing locally, the run's one `fetch origin <branch>
  --depth 200` (the existing gitIo rule) happens first. Never checkout.
- **Where in the run:** gather stores the open calls and observations in `gathered.json`; the
  clearance step runs after extract and before the rules (also on `resume` from gathered or
  extracted), so `history.json` sees the events. No new state or phase name: `run.json` `clearance`
  holds the counts (open calls, Grok open calls, passes seen, events written, events of this run,
  attribution tally, consoles fetched) and `notes: ['GROK_OPEN_CALLS_UNAVAILABLE']` when the ledger
  is missing, unreadable or locked (a note, not a run warning).
- **outcomes.jsonl I/O:** one O_APPEND write of whole lines, 0600; deduplicated against the file;
  readers tolerate nothing invalid: `run` and `resume` stop with exit 1 `INVALID_OUTCOMES`.
- **Writers:** `outcome add` (only `hand-verdict`; settles the given caseId; `source: { kind: 'person',
  ref: 'outcome add' }`, no name; one per call, verdict and day; under the profile lock) and `known add
  --from-case` (`known-promoted` after the registry write: `{ ref, reason, jira? }`; an invalid
  outcomes.jsonl stops it before the registry is written).
- **History:** `historyFor` feeds `history.json` (`calls[].clearance` with what it settles,
  `openCalls`, `ownerDecision`). R-HAND reads hand verdicts as before; R-CARRY's settlement is
  unchanged (a clearance is not a carry settlement), and owner answers still do not feed carry.

## Checkpoint D fixes (2026-11-19)

- **outcomes.jsonl writer:** the read, dedupe and append run under the data-root registry lock (one
  processMutex in `registry/`), so concurrent writers of two profiles write an event once.
- **Git unknowns:** `logPaths` answers null (unknown) for refused input, never `[]`; clearance keeps null
  as unknown (attribution null), never "spec unchanged".
- **Open calls I/O:** reads are bounded (8 files in flight across runs); a case-file read error other than
  ENOENT (unreadable, not JSON) is a warning and that call's facts stay null.
- **History** reads only final hand records (`kind: HandResult`, written by `hand-resume`) and skips the
  hand files of a run still at `awaiting-hand` (they are the agent's own outputs).
- **Hand-verdict dates:** an undated hand result (BLOCKED, no output, invalid output) takes the stored
  `run.hand.when`, so the per-day dedupe key cannot split across midnight.

## Suspended calls (owner, 2026-11-19)

A call has one of three statuses: **open**, **suspended** or **settled**. Pure, `outcomes/openCalls.mjs`
(`callStatus`, `suspendedBy`).

- **What suspends:** only a `test-changed-only` clearance on an IMAGE or ENV call (`clearanceSettles` gives
  null for those classes). Before this, such a clearance closed the call without settling it. Every other
  non-settling clearance (`product-changed-only`, `both`, `neither`, unknown) works as before: the event
  is shown, and the call stays open for hand verdicts and owner answers.
- **What it means:** neither open nor settled. A suspended call gets no more clearance events (there is
  still one per call, ever). It is never in "open calls": not in hand selection, not in the earlier-call
  hand-action approvals, and not in `history.json` `openCalls`. R-CARRY does not change: a clearance is
  not a carry settlement.
- **Leaving suspended:** only a conclusive hand verdict or an owner `verdict` correction, which settle
  it (suspended → settled, through the same `settledBy` rules as an open call). A later failure on the TC
  is a new call of its own. The suspended call is never reopened, and after 30 days it ages out of the
  window like an open call.
- **Recorded:** derived, never stored. No new Outcome event kind, attribution value or field: the status
  comes from the existing clearance event and the call's class. One fact, one writer.
- **Exposed:** `settledBy` no longer returns `'clearance'` for IMAGE or ENV. `suspendedCallsFrom` lists the
  suspended calls in the window, each with `suspendedBy: 'clearance'`. `loadOpenCalls` returns them as
  `suspended`, next to `calls`, and `historyFor` / `history.json` add `suspendedCalls` (caseIds) next to
  `openCalls`.
- **Scorecard** (SPEC-scorecard-areview §2): suspended calls are left out of the precision numerator and
  denominator, and shown as their own `suspended` count, with a trace, next to the pending count.

## Baseline updated (T22b, owner answer 3 to Checkpoint E)

Status: **approved 2026-11-19** (owner agreed with the design; built in T22b). Source for the
`areview.image-precision` hit "baseline updated and green" (SPEC-scorecard-areview §4).

**Where the evidence lives (found 2026-11-19, read-only checks).**
- WDIO screenshot baselines live only on the Spectre server (`tests/wdio/wdioServices/spectre`, project
  `WDIO_CI`). The test repo holds none; its `*-snapshots/*.png` files belong to the Playwright
  integration tests. So "a test-repo baseline commit" does not exist for WDIO.
- A passing console prints no Spectre link (only "doesn't match the baseline" lines carry one).
- Spectre keeps about the latest 10 runs per suite: the busy `reset` suite's oldest run was 6 hours
  old, and run pages read on 2026-11-18 answered 404 on 2026-11-19. Re-reading the call's own run page
  (where "Set as baseline" flips the row from Fail to Pass) is therefore not reliable.
- `GET /baselines/<key>.json` returns the current baseline record
  (`{ id, key, name, browser, size, suite_id, screenshot_uid, test_id, created_at, updated_at }`) and
  does not depend on runs being kept. The deployed Spectre changes this record only on "Set as
  baseline": a test that passed on 2026-11-19 still had its baseline from 2025-07-15 (upstream Spectre
  would move it on every pass; this build does not).
- The key is `parameterize("<project> <suite> <name> <browser> <size>")`, checked live:
  `wdio_ci-reset-tc84218-toc-panel-linux-chrome-headless-shell-1000-800px`. The suite slug comes from
  the shot URL, and name, browser and size come from the run page we already save at review time
  (`evidence/_spectre/run-<id>.html`, the `test_<id>` row), so purging does not matter.
- Spectre test ids only increase, so `baseline.test_id >= the failing shot's test id` means the
  baseline was set at or after the failure. No clock comparison is needed. `test_id` equal to the
  failing id means the very screenshot of the failure was accepted.

**Recorded (one fact, one writer: the clearance writer).**
- When the clearance phase writes the clearance event for an **areview IMAGE** call (its pass is seen;
  still one event per call, ever), it reads `/baselines/<key>.json` for each Spectre shot of the call
  (the case's `spectre-run` evidence, at most 3) and adds an optional `value.baseline`:
  `{ updated: true | false | null, shots: [{ key, failTestId, baselineTestId, baselineUpdatedAt }] }`.
  `updated` is true when every shot's `baselineTestId >= failTestId`, false when any shot's baseline is
  older, null when a shot's key or record cannot be read (unknown is never guessed) or the case has no
  Spectre shot. Read-only GETs on the profile's Spectre host through `io.spectre` (profile proxy, no
  redirects); no new credentials. A read failure is a run warning, never a run failure.
- Other classes and Grok calls carry no `baseline`. `validateOutcome` accepts the field only on a
  clearance and checks its shape. Calls cleared before this change simply have none.
- The event's `attribution` is unchanged and still decides suspension; `baseline` settles nothing in
  automation-review (no gate, hand selection or R-CARRY reads it). Only the scorecard scores it.

**Suspended stays suspended (owner, 2026-11-19).** A `test-changed-only` clearance suspends an IMAGE
call even when the same event says `baseline.updated: true`.

**Built (T22b).** `lib/qa-review` `baselineUpdatedOf` and the `value.baseline` checks in `validateOutcome`;
`outcomes/spectreBaseline.mjs` (shot URL, saved row facts, key, record → shot; pure);
`outcomes/openCallsIo.mjs` gives an IMAGE call its `shots: [{ url, facts }]` from the saved run pages (each read
once per load); `runstate/baselineLookup.mjs` does the GETs; `clearancePhase` adds the value and counts
`byBaseline` in run.json `clearance`. Live read-only check 2026-11-19 (scratch data root, 95 open IMAGE calls,
140 shots): every key derived and every record read, no warnings.

## Testing strategy

Pure tests: pass detection (spec didn't run → no evidence); each attribution case; one event per
open call; Grok open calls found by TC; the history window. An integration test over two
consecutive materialized runs: a POSSIBLE PROD call in run 1, a pass with only the spec changed in
run 2 → one `test-changed-only` event that settles the run-1 call.

## Success criteria

1. Recording a hand verdict, a clearance or a promotion never rewrites an earlier run's files (test:
   the run-1 folder's hashes are unchanged).
2. Each truth has exactly one writer (the table above). The scorecard spec reads, never re-derives,
   these events.
