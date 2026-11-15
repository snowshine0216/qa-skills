# Spec: `grok-pipeline-reader` (harness-scorecard, Stage 1)

Status: **approved 2026-11-14** (unit decisions accepted; pre-10-26 history and archives included). Module of [CAPABILITY-MAP-stage-1.md](CAPABILITY-MAP-stage-1.md).
Depends on `ledger-core` (row contract, `validateRow`). Feeds catalog ids `review.*`,
`hand.*`, `fallback`, `misclassified` and `fix.*`, plus seen Jira keys for `defect.*`.

## Objective

Turn what the Grok bots leave in `~/Work/qa-runs` into validated claim rows: one row per
failed TC per review day (triage + hand verdict + fallback reason), one fix row per TC handed
to the Fix Bot, and every Jira key mentioned. Nothing is lost silently: each file yields rows
or quarantine entries with a reason.

User stories:
- As the owner, the first dashboard milestone shows real Grok pipeline numbers from the
  earliest readable day to today (see open question 2), and the coverage table says exactly
  which days or files couldn't be read.
- As the owner, when the Review Bot changes its summary JSON shape again, the refresh marks
  that day `partial` (unknown shape) instead of guessing.

## Inputs (read-only)

| Source | Files | What we take |
|---|---|---|
| Daily review summary | `qa-runs/<dir>/*summary.json` (about 10 known shapes; one parser per shape, chosen by key signature) | date, view, job, build URL, spec, TC ids, triage class, `handTo`, `code_engine`, overall counts (for invariants) |
| Consolidated review page | `qa-runs/review-html/{afternoon,reporteditor}-review-YYYY-MM-DD.html` (and copies in day folders; identical content is de-duplicated by hash). `*.prior.html` is a version the bot replaced that day: skipped, counted as `superseded`. | every table with a `Class` / `Classification` header (seven layouts, 2026-10-14 → 11-12); job, ids and view columns found by header name; overall counts. Ids expand `_04/05/06`, ranges `_02-05`; `TC…_*` wildcards are kept as one id with a warning |
| Hand repro | `HAND-REPORT.md`, `REPORT.md`, `HAND-*.md` summary tables (`Case \| IDs \| Verdict \| Notes`) | TC ids (expanding `TC99187_04 / _05 / _08`), verdict, fallback reason from the parenthesis (`BLOCKED (credentials)`) |
| Fix progress | `OWNER_SUMMARY.md`, `*IMPLEMENT_SUMMARY.md`, `*PUSH_SUMMARY.md`, `QUEUE.md`, `handoff-*.md` pack-matrix tables; `output/qa-wdio-fix-jobs/<run>/work/fix_plan.json` when referenced | handed TCs, plan written, approval gate state, implemented, local reruns (`3/3`, `2/3`), PR number, branch |
| Jira keys anywhere | all `*.md` / `*.json` above | `[A-Z][A-Z0-9]+-\d+` keys → seen-key candidates (verified as real keys by `jira-github-reader`) |

Verdict normalization (catalog `stage-1-metrics.md` §C): `PASS*`, `PASS product / CI = SCRIPT`
→ `hand-pass`; `FAIL PRODUCT`, `PRODUCT` → `product`; `BLOCKED*` → `fallback:blocked`;
`INCONCLUSIVE` → `fallback:inconclusive`; `ENV HOLD`, `PRODUCT/ENV HOLD` → `fallback:env`;
`SKIPPED_KNOWN` → `known` (excluded). Anything else → quarantine `UNKNOWN_VERDICT`.

## Output rows

```js
// lane 'pipeline-tc', one per (review day, job, TC)
{ id: 'pipeline-tc:2026-11-10:DefaultView_WDIO:TC70781_08', lane: 'pipeline-tc', date: '2026-11-10',
  project: null /* set when a defect joins */, view: 'LibraryHome', job: 'DefaultView_WDIO',
  model: 'grok bot (not recorded)' /* or 'codex (code-engine)' from code_engine */,
  facts: { triage: 'possible-prod'|'script'|'image'|'env'|'known'|'not-assessed',
           hand: 'product'|'hand-pass'|'fallback'|null, fallbackReason: 'credentials'|…|null,
           buildUrl, spec, handTo: 'Test'|'Fix'|null, jiraKeys: ['BCIN-10526'] },
  source: { kind: 'grok-summary-json'|'grok-hand-report', ref: '<path>#<anchor>', hash, readAt } }

// lane 'fix', one per TC handed to the Fix Bot (deduplicated across days until it stays green)
{ id: 'fix:grok:TC85654', lane: 'fix', date: '<handed date>', job, view,
  facts: { step: 'handed'|'plan'|'approved'|'implemented'|'local-green'|'pr'|null,
           localReruns: '3/3'|null, pr: 25362|null, branch, approvalTable: [...]|null, bounced: false },
  source: { … } }
```

Unknown is `null`, never `false`. The merge, stays-green and risky-change facts are added
later by `jira-github-reader`, which writes new revisions of the same `fix:` rows.

**Unit decisions (accepted 2026-11-14):** triage, hand and fallback metrics count **each review
day on which a TC failed** (each daily triage is a separate claim). Fix metrics count **each TC
once per fix episode** (from handed until it stays green or is abandoned).

## Behavior

- **Incremental:** a file is re-parsed only when its path + sha256 changed since the last
  receipt.
- **All history is included**, from the earliest day on disk:
  - Folders are recognized **by content shape, not by name**: `wdio-1016`, `r1019`,
    `aft1019`, `rfv-*`, `reporteditor-*`, `<date>-afternoon` and so on all count.
  - The review date comes from the file's own `date` field. Without one, it comes from the
    folder-name patterns (`YYYYMMDD`, `MMDD` with the year inferred from the window, `aft1027`).
    Without either, the file is quarantined as `UNDATED`.
- **Archives** (`*.tgz`, `*.tar.gz`, `_tarballs/`) are extracted on each refresh, only when
  their hash changed:
  - each into its own new, empty folder under
    `<primary>/output/harness-scorecard/extracted/<sha256>/` (outside the repo tree's tracked
    files, never under `~/Work`);
  - extraction rejects absolute paths, `..` segments, symlinks and hard links, and stops past
    a size limit (default 2 GB per archive);
  - extracted files are parsed exactly like folders, with `source.ref` =
    `<archive>!<inner path>`;
  - an archive and a folder holding the same file (same sha256) are counted once.
- **Shape detection:** `detectShape(json)` returns a shape id from its key signature or
  `null`; `null` → quarantine `UNKNOWN_SUMMARY_SHAPE` and the day becomes `partial`.
- **Untrusted content:** files are treated as data only. Nothing in `~/Work` is executed or
  imported; no paths are followed outside `~/Work/qa-runs` and the referenced `output/` runs.
- **Invariant hooks:** for each summary, the number of **distinct failed jobs** among the emitted
  rows must equal the summary's own failed count (a summary counts jobs, and one job can fail
  many TCs). A mismatch is a receipt warning (`DISTINCT_FAILED_JOBS_MISMATCH`), which makes the
  `grok-summary-json` receipt `partial`. *Corrected 2026-11-14: the first draft compared TC rows
  with the job count, which can never match.* The first real run found 2 mismatches
  (10-28: 11 vs 8; 10-30: 15 vs 14), which are gaps in the bot's own summaries.
- **Review pages and summary JSON** (decided with the owner 2026-11-14):
  - A TC row exists for every TC on the review page or in the summary JSON of that date, matched by
    `(date, TC)`. A summary-JSON row keeps its id, job, build and spec.
  - `facts.triage` is the Review Bot's **first call**: the summary JSON when it lists the TC, else
    the page. Review metrics score the first call.
  - `facts.finalTriage` is the page's class. Some pages (afternoon 10-29, reporteditor 10-30 and
    11-02) fold hand-check results back in ("hand flips"). A revision is a receipt warning
    (`TRIAGE_REVISED_ON_PAGE`) and **counts as a false first call**: revised to *possible prod* is
    product evidence (`misclassified`, recall); revised away from it settles a false prod call
    (`review.prod-precision`).
  - A page's overall counts replace summary / Jenkins-view counts of the same date and family, and
    a counts-only summary does not make the day `partial` when a page covers it.
  - A page without any classification table is quarantined `NO_CLASSIFICATION_TABLE`.
- **Helper files:** only `*review*summary*.json` and `handoff_summary.json` are Review Bot
  summaries. Every other `*summary*.json` (per-run WDIO, extract and console-parse outputs under
  `runs/`, `extract/`, `work/`, `wdio-logs/`) is a helper: counted in the receipt notes, never parsed
  or quarantined.

## Commands

```bash
npx vitest run skills/harness-scorecard/scripts/test/readers/grok
# Dry run against the real folder: prints rows, quarantine and receipts as JSON, writes nothing
bash skills/harness-scorecard/scripts/run.sh read grok --root ~/Work/qa-runs --dry-run
```

## Project structure

```
skills/harness-scorecard/scripts/lib/readers/grok/
  index.mjs              readGrok({ root, previousReceipts }) → { rows, quarantine, receipt }  (I/O edge)
  shapes/                one pure parser per summary shape + detectShape.mjs
  handReport.mjs         markdown summary table → verdict rows                                (pure)
  verdicts.mjs           raw verdict → normalized verdict + fallback reason                    (pure)
  tcIds.mjs              TC id extraction and expansion                                        (pure)
  fixProgress.mjs        owner/implement/push/queue/handoff → fix step facts                   (pure)
  jiraKeys.mjs           key extraction                                                        (pure)
skills/harness-scorecard/scripts/test/readers/grok/
  fixtures/              one sanitized real example per summary shape and per report type
  *.test.mjs
```

## Testing strategy

| Level | What |
|---|---|
| Unit (pure) | Each shape parser against its sanitized real fixture; `detectShape` for every known shape plus an unknown one; verdict table (every raw string found in the 2026-11-14 survey); TC expansion (`TC99187_04 / _05 / _08 / _09` → 4 ids); fix step extraction from each artifact type; Jira key extraction ignores non-keys such as `UTC-8` and `ISO-8601` |
| Property | For every fixture, each input item is either a row or a quarantine entry (counts add up) |
| Integration | `readGrok` over a temp copy of the fixtures: incremental re-run with unchanged hashes emits nothing new; one changed file re-emits only its rows |
| **Answer key** (owner sign-off) | 3 real days copied and sanitized into `fixtures/answer-key/`: **2026-11-06 afternoon** (JSON with classifications), **2026-11-10 afternoon** (HAND-REPORT), **2026-10-30 reporteditor** (handoff pack matrix with fix steps). I prepare a worksheet of the expected counts per metric; **you check it by hand and sign it**; then the reconciliation test pins those numbers |
| Smoke | `run.sh read grok --dry-run` over the fixtures exits 0 and prints valid JSON |

## Boundaries

- **Always:** read-only; quarantine with a reason rather than guess; keep fixtures sanitized
  (no passwords, tokens or personal names; account names only as role placeholders).
- **Ask first:** reading folders outside `~/Work/qa-runs` other than the
  referenced `output/qa-wdio-fix-jobs` runs; asking the Grok bots to change their output
  format (recommended later: a fixed `qa-review/v1` summary contract).
- **Never:** write under `~/Work`; execute anything found there; copy evidence screenshots
  into the repo.

## Success criteria

1. Every summary JSON file (folders and archives) parses with a known shape, or is quarantined
   with `UNKNOWN_SUMMARY_SHAPE` (expected 0 after this module ships).
2. Every verdict string in the current hand reports normalizes, with 0 `UNKNOWN_VERDICT`.
3. The answer-key reconciliation test matches your signed worksheet exactly.
4. Re-running on unchanged files emits 0 new rows. The receipt lists `read`, `skipped
   (unchanged)`, `extracted` (archives), `duplicate` and `quarantined` counts.
5. Every archive under `~/Work/qa-runs` is extracted or quarantined with a reason. A crafted
   archive containing `../`, an absolute path or a symlink is rejected, and nothing is written
   outside its extraction folder (security test).
6. Per-summary invariant: distinct failed jobs in the emitted rows = the summary's failed count,
   or a recorded warning naming the file.

## Open questions

None. Resolved 2026-11-14: unit decisions accepted; all history, including archives, is read.
