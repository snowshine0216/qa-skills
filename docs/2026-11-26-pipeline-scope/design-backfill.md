# Design: Phase 8 backfill (T34, T35) — 2026-11-27

Status: coordinator-accepted, owner confirms at Checkpoint G. Spec: [SPEC-ledger-backfill.md](SPEC-ledger-backfill.md).
Derived from a read-only design pass over the code and a copy of the primary ledger (no writes to `output/`).

## Inventory

- The CLI walks **stamps**, not folders: `readStamps(outputRoot)` (`skills/harness-scorecard/scripts/lib/readers/usage/stamps.mjs`), which is
  read-only and maps `rtt-verify` → `defect-verify` (`currentSkill`). Unstamped runs (BCIN-1140-*, BCIN-152 test runs, pre-receipt runs)
  are never touched; the report lists them as "unstamped, never costed".
- A run is (skill, `runDir` relative to `output/`); its sessions are its stamps. Run folders: plan `qa-test-plan/<feature>`; run
  `qa-test-run/<KEY>/runs/<RUN_ID>`; author `qa-wdio-author/<KEY>/runs/<id>`; fix-jobs `qa-wdio-fix-jobs/<folder>` (skip `--case` folders,
  `isCaseRunDir`); defect-verify `defect-verify/<KEY>/<run>`.
- Primary checkout today: 43 stamp files, 26 sessions. Transcripts still on disk: 98f47a84, 461b3cf9 (BCIN-6386-formal), c82e8af7 (BCIN-10750),
  checked with `locateSession` (`lib/run-trace/usage/sessionFiles.mjs`).

## T34: ledger read and source chooser (pure, except ledgerRead)

`ledgerRead.mjs` opens the ledger with `loadNodeSqlite()` and `new DatabaseSync(path, { readOnly: true })` — never `openStore` (it migrates and
writes). Latest revision per id for `lane IN ('session-usage','run-cost')`, **retired revisions included**. `usageIndex.mjs` (pure) keys rows by
`runtime:sessionId`.

`chooseCosts({ runs, usage, transcripts })` → `{ runs: [{ skill, runDir, source, attempts, steps, sharedTaskIds }], shared: [...], excluded: [...], problems: [...] }`.
Per run r and session s:

1. **transcript**: every stamped Claude session of r has a transcript → the skill's own gather path prices it. A folder with only some
   transcripts goes all-ledger.
2. **run-cost**: a run-cost row for (s, r) with `stepsFrom` `trace` or `cost-report`, `totals.usd` set, `session.transcriptFound`, `reconciled !== false`
   → `totals.usd`, steps from `facts.steps` minus `status: 'shared'`.
3. **session**: reconciled run-cost rows exist → `session.notRecorded.byRun[r].usd` (a measured 0 stays 0); no run-cost row and the session-usage
   row has USD and pays exactly one run → the whole `costUsd`. One `(not recorded)` step.
4. **shared**: each `session.shared.groups[]` entry with usd > 0 whose runs are all this skill's → one `shared_session` unit at the group's usd; a
   session with no usable run-cost row that pays ≥ 2 runs → one unit at the whole `costUsd`.
5. **unavailable**: no ledger row, Codex `tokens-only` (tokens kept), or no usd.

`restOfSession` (usage outside every run window) goes into **no record** and is reported in `excluded`; today's scorecard never counts it either
(`notes.outsideRunWindows`). A group or whole session spanning two skills is `excluded: cross-skill` (none exists today).

## T35: records, reconciliation, write

- **Builders:** each skill's own: plan `gatherPlanRounds` (transcript) or `buildPlanRoundRecord` on a synthetic r1 when no round closed; run
  `gatherTestRun`; author `gatherAuthorRun`; fix-jobs `gatherWdioFix` (keep the last record only); defect-verify `writeEndMetrics` with capture deps.
  `now` = the run's latest stamp `endedAt`, so `recorded_at` is stable.
- **Overlay** (pure): attempts one per session (`cost_source: 'backfill'` or `'unavailable'`), record cost = sum or null, steps from run-cost steps or
  one `(not recorded)` step, `context.backfill_from` = ledger row ids joined with `;`, `harness_version: 'unknown'`. Validated before any write.
- **shared_session** (pure, modelled on defect-verify `buildBatchRecord`): `task_id shared_session:<runtime>:<sessionId>[:<n>]`, written once in the
  first run folder by path, `context.shared_runs` (`;`-joined), `shared_run_count` ≥ 2, `backfill_from`, `elapsed_seconds: 0`. A run it pays gets a
  link attempt of usd 0 and `context.shared_sessions`.
- **Reconciliation:** reference per skill = Σ `facts.costUsd` over `skillSessionRows(rows, skill)` (`metrics/skillSessions.mjs`) with `hasSessionUsd`,
  sessions on or after `RECEIPTS_SINCE` — what `totals.mjs`/`cost.mjs` pay today. Ledger-derived parts: |records − reference| > `SUM_TOLERANCE`
  aborts. Records with no ledger session (BCIN-10750) are a "records only" column. `--t0 <status.json>` adds: plan+run+author =
  `cost.total:new-feature-test`, fix-jobs = `cost.total:automation-fix`.
- **Safety:** dry run is the default; `--write` is required to write. Main root from `resolveMainRepoRoot({ env })`, refused when
  `isManagedCheckout`; every target realpath under `<mainRoot>/output`. A folder holding any record of the skill without `context.backfill_from` is
  skipped (`LIVE_RECORD`). Order: choose → build → validate all → reconcile → write; any failure → zero writes. Identical output on a re-run, so
  `writeTaskMetrics` writes nothing the second time.

## Expected numbers (ledger copy taken 2026-11-27 before the 03:55 UTC collect; BCIN-10750 added since)

| Skill | Records (ledger split) | Rest of session (excluded) | T0 |
|---|---|---|---|
| qa-test-plan | 35.4192 | 14.5686 | per-run:plan 23.7927 (BCIN-6386-formal 11.6265 was `pending`) |
| qa-test-run | 370.2254 | 0 | 370.2254 |
| qa-wdio-author | 131.2089 | 0 | 131.2089 |
| plan + run + author | 536.8535 | 14.5686 | cost.total:new-feature-test 536.8535 |
| qa-wdio-fix-jobs | 84.3786 | 34.7870 | cost.total:automation-fix 84.3786 |
| defect-verify | 52.5570 | 14.7083 | unavailable (adopted, no records) |

## Coordinator decisions (owner to confirm at Checkpoint G)

1. Rest of session is in no record (plan 14.57, fix 34.79, verify 14.71): records equal today's scorecard, not whole-session sums.
2. A transcript beats a ledger row when it reproduces the ledger split of its own sessions: a difference above `SUM_TOLERANCE` warns
   (`TRANSCRIPT_DIFFERS`); above $0.01 the run falls back to the ledger source (`TRANSCRIPT_FALLBACK`, warn), so no total is lost. Real case:
   BCIN-10750 r1 ends at the owner-review close (08:40:30) while its stamp and the ledger window run to 08:40:37; the live record misses that
   tail ($6.2119 vs $6.3024), so the backfill uses the ledger's traced run-cost for it. (Revised 2026-11-27 after the sandbox dry run.)
3. A run paid by a shared record gets a usd-0 `backfill` link attempt (not null, which would blank known costs).
4. qa-wdio-fix-jobs: only the record of the round in force at the folder's last session end is kept.
5. The 15 verdictless batch defect-verify runs get no run record; their cost is in 3 `shared_session` records.
6. `harness_version: 'unknown'` on backfilled records.
7. Synthetic plan r1: `agent_verdict` from the plan stage, `reference_verdict: null`, `gate_wall_seconds: null`, minutes 0, `context.synthetic_round: 1`.
8. shared_session host = first run folder by path; Codex multi-run sessions get an unavailable shared record keeping the tokens.
9. BCIN-10750 (transcript rounds, no ledger row) is written, reported as "records only".
10. Any live record of the skill in a folder blocks that folder.
11. T0 checks warn (`T0_DIFFERS`), never abort: T0 is the 2026-11-26 snapshot and the ledger has moved since (a collect on 2026-11-27 added
    BCIN-10750). The hard gate is the reconciliation against the current ledger. (Added 2026-11-27.)
