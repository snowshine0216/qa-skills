# Plan: harness-scorecard refresh speed + progress

Branch: `xuyin_mstr/lugworm`. Owner ask (2026-11-29): Refresh takes ~1 h with no progress shown.

## Diagnosis (measured, ledger receipts 2026-11-20 → 11-28)

| Source | Usual | 2026-11-28 |
|---|---|---|
| jira | 45–180 s | 89 s |
| **github** | 13–250 s, 26–88 gh calls | **3,809 s, 1,063 gh calls** |
| delivery@26.12 | 108–850 s | 108 s |
| everything else | < 3 s total | < 3 s |

On 2026-11-27 the Jira source grew from ~106 to ~1,085 defect keys. The GitHub reader searches merged-PR
evidence **one key per `gh search prs` call, 2.1 s apart** (`readers/github/index.mjs` `searchEvidence`), so
1,033 uncached keys cost ~1,033 × (2.1 s pause + ~1.5 s call) ≈ 63 min. It will keep costing ~30 min a day:
zero-evidence keys (531 today) are re-searched once they are a day old (`githubCache.mjs`).

## Decisions

- **D1 Batch the evidence search.** One `gh search prs K1 OR K2 … in:title` per 25 keys. Checked live
  2026-11-29: batches of 10/15/20/25/30/40 keys gave exactly the cached per-key evidence (0 mismatches,
  positive keys placed last). Each hit is still re-checked per key by `evidenceFor` (title must name the key),
  so the OR query only widens the fetch, never the count. 1,033 keys → 42 calls ≈ 90 s.
- **D2 Truncation guard.** A batch that returns `--limit` (100) hits may be cut off; it is split in half and
  re-searched until it is not (down to one key, which is today's behaviour).
- **D3 Failure keeps today's semantics.** A failed batch gives one `GH_FAILED` warning per key (`search:<KEY>`).
- **D4 Progress.** `collect` reports `{ source, step, done, total }` events through an injected `onProgress`.
  The I/O edge writes them to `output/harness-scorecard/collect-progress.json` (atomic rename) and, with
  `collect --verbose` / `serve --verbose`, as one stderr line each. The server serves the file at
  `GET /api/refresh/progress`; the page polls it every 2 s while a refresh runs (also after a 409, so a
  scheduled collect is visible) and shows source, step, count and elapsed time.

## Slices

1. **Batched search** (`readers/github/evidenceSearch.mjs`, `queries.mjs`, `index.mjs`) — tests: batching,
   truncation split, failure warnings, existing readGitHub tests stay green. Verify: dry real read
   `run.sh read github --dry-run` call count + time.
2. **Progress events** (`collector/progress.mjs` pure state + file/stderr writer; wire `sources.mjs`, github
   reader steps; `collect --verbose`). Tests: reducer, writer, CLI `--verbose` stderr.
3. **Progress in the page** (`/api/refresh/progress`, `ui/js/refreshProgress.js`, controls). Tests: route;
   Playwright desktop + mobile evidence under `output/playwright/`.
