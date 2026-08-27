# Which C3 titles are lifetime noise across the four harvest runs?

Branch: `research/qbt-c3-lifetime-titles`
Ticket: `.scratch/qbt-improvement-clusters/issues/03-which-c3-titles-are-lifetime-noise.md`

Harvest roots (primary checkout, not this worktree):

| Run | Path |
|---|---|
| BCED-5250 | `/Users/xuyin/Documents/Repository/qa-skills/output/qa-browser-test/BCED-5250/runs/20260818T133655Z-48b05b8f` |
| BCIN-9016 | `/Users/xuyin/Documents/Repository/qa-skills/output/qa-browser-test/BCIN-9016/runs/20260819T054010Z-011416a8` |
| BCIN-9122 | `/Users/xuyin/Documents/Repository/qa-skills/output/qa-browser-test/BCIN-9122/runs/20260821T040200Z-1157f3eb` |
| BCVE-8232 | `/Users/xuyin/Documents/Repository/qa-skills/output/qa-browser-test/BCVE-8232/runs/20260820T052031Z-d64ac66c` |

All four `context/environment.json` files point Library `urls.default` at `https://tec-l-1183620.labs.microstrategy.com/MicroStrategyLibrary`. That is why every surviving row shares that host — not because the baseline should be env-keyed.

## Verdict

The eight ticket clusters are **lifetime Library noise**, not the feature under test. They account for **802 of 1173** surviving `product_defects.jsonl` rows (68%) across the four harvests, and they are what Stage 8 then dumps into `final_report.md` because production still calls `runCandidateTriage({ runDir })` with the default **`allowlist = []`**.

The five keep-out titles stay **visible product-under-test** (or single-run outage). None of them is ambient across the four harvests.

Do **not** ship a fingerprint catalog. `computeFingerprint` hashes `signalKey`, and `signalKey` keeps the full canonical URL (query string included). Pendo `ct=`, socket.io `t=`, and per-oid `type=55` therefore fork one lifetime failure into tens of fingerprints. Titles are also lossy: `titleFor` uses the last path segment, so gstatic covers become `network error — images` and Pendo beacons become `network error — 73b4179a-…`. The smallest shipped baseline is a **qa-browser-test `applyAllowlist` rule list** (host suffix / path prefix / message regex), the same shape as `t1Allowlist`.

## Glossary

Terms from `CONTEXT.md`:

- **Product defect**: a suspected product bug preserved as report evidence. Distinct from a GitHub issue for qa-skills work. Filing is a separate workflow (`product_defects_filed.json` on every harvest is `{ filed: [], skipped: "file-defects-not-enabled" }`).
- **Correlated error-channel defect**: a non-allowlisted console or network failure inside the significant-operation window, tied to the operation under test. These harvest C3 rows were **report-only**: every `final_report.md` Product Defects section says they are not scenario-matrix failures.

## Stage 8 still passes `allowlist = []`

The only production caller is Stage 8:

```55:56:skills/qa-browser-test/scripts/lib/run-reporting/finalReportStage.mjs
async function triageC3Candidates(runDir) {
  const summary = await runCandidateTriage({ runDir })
```

No `allowlist` argument. The I/O edge defaults to empty:

```139:139:skills/qa-browser-test/scripts/lib/defect-detection/candidateTriageRun.mjs
export async function runCandidateTriage({ runDir, allowlist = [], now = nowIso } = {}) {
```

`triageScenarioCandidates` applies that list **first**, per attempt, via `applyAllowlist` (`candidateTriage.mjs` lines 24–40; `errorChannel.mjs` lines 48–66). A rule matches when every provided criterion matches (`urlPattern` is a substring of `signal.url`; `messagePattern` is a regex on `signal.message`; AND semantics). Anything unmatched is kept.

The T1 replay corpus already has one conservative rule, and Stage 8 does not even pass that:

```20:21:skills/qa-browser-test/benchmarks/fixtures/t1-corpus.mjs
// Conservative allowlist — only known telemetry noise; everything else is kept.
export const t1Allowlist = [{ id: 'telemetry', urlPattern: '/telemetry/', reason: 'known analytics beacon' }]
```

Harvest confirmation — `defect_candidates_triage.json` `counts.allowlisted_candidates` is **0** on every run:

| Run | Raw | Valid | Allowlisted | Deduped | Surviving | Triage failures | `product_defects.jsonl` | Stage-9 unique after fingerprint |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| BCED-5250 | 488 | 488 | **0** | 195 | 293 | 0 | 293 | 81 gated / 92 deduped |
| BCIN-9016 | 451 | 437 | **0** | 278 | 159 | 14 (scenario-14 `DEFECT_CANDIDATE_MALFORMED`) | 159 | 31 gated / 33 deduped |
| BCIN-9122 | 476 | 476 | **0** | 110 | 366 | 0 | 366 | 110 gated / 112 deduped |
| BCVE-8232 | 569 | 569 | **0** | 214 | 355 | 0 | 355 | 192 gated / 192 deduped |
| **Total surviving rows** | | | | | **1173** | | **1173** | |

`final_report.md` Product Defects tables restate those zeros. Harvest suggestions then blame the empty allowlist for tens of thousands of final-report tokens: BCED-5250 suggestion 9 (`final-report.usage.json` 70,729 input); BCIN-9122 suggestion 8 (69,167); BCVE-8232 suggestion 10 (70,598). BCIN-9016 is smaller (30,468) because its Product Defects table is already title-deduped to 33 rows.

## Proposed baseline (drop = allowlist)

Grain: `applyAllowlist` rule, not title, not fingerprint. `keep/drop` is the C3 product-defect feed only. Executors can still write the signal in observations.

Simulated against the four `product_defects.jsonl` files using current AND semantics (url substring + message regex, **not** the `observed` field). Union = **802 / 1173**.

| Signature | Smallest rule(s) | Rows | BCED-5250 | BCIN-9016 | BCIN-9122 | BCVE-8232 | Verdict |
|---|---|---:|---:|---:|---:|---:|---|
| `mstr-vi-react-107/108` 404 + MIME-as-HTML | `{ urlPattern: 'mstr-vi-react-10' }` **and** `{ messagePattern: 'mstr-vi-react-10[78]' }` | 356 (url rule 332; message rule 132; overlap on bundle-URL MIME) | 24 | 62 | 172 | 98 | **drop** |
| `GET /api/objects/<oid>?type=55` 404 | `{ urlPattern: '?type=55' }` | 164 | 1 | 31 | 95 | 37 | **drop** |
| Cover image: gstatic | `{ urlPattern: 'gstatic.com' }` | 63 | 40 | 0 | 15 | 8 | **drop** |
| Cover image: Huaban | `{ urlPattern: 'huaban.com' }` | 47 | 10 | 10 | 16 | 11 | **drop** |
| Cover image: China CDN | `{ urlPattern: 'chinacloudapi.cn' }` | 58 | 15 | 8 | 17 | 18 | **drop** |
| Cover image: Pinterest CDN | `{ urlPattern: 'i.pinimg.com' }` | 32 | 25 | 3 | 1 | 3 | **drop** |
| Library telemetry abort | `{ urlPattern: 'telemetry' }` (covers `/api/telemetry/status` and `telemetryProducer/send`) | 15 | 14 | 0 | 1 | 0 | **drop** |
| `/api/auth/identityToken` | `{ urlPattern: '/api/auth/identityToken' }` | 18 | 14 | 0 | 1 | 3 | **drop** |
| leftover `folders/preDefined` 500 / project `ab` | `{ urlPattern: '/api/folders/preDefined' }` | 26 | 8 | 2 | 9 | 7 | **drop** |
| Pendo `ptm.gif` abort | `{ urlPattern: 'ptm.gif' }` | 11 | 0 | 0 | 11 | 0 | **drop** |
| leftover instance DELETE abort | `{ urlPattern: '/api/documents/', messagePattern: 'ERR_ABORTED' }` | 17 (12 say `DELETE` in `message`; 5 are the same URL shape with message only `net::ERR_ABORTED`) | 1 | 3 | 9 | 4 | **drop** |

That is **twelve rules**, eight clusters. Pinimg is the only addition to the ticket's named cover hosts; it is the same Home-cover class, present in all four runs, and already named in BCED-5250 suggestion 9 (`host suffixes i.pinimg.com, gstatic.com, chinacloudapi.cn`).

Do **not** use `{ urlPattern: '/api/objects/' }` for the type=55 cluster. BCED-5250 persist-fail and session-expiry oracles are `/api/objects/<oid>?type=3` HTTP 500/401 (scenarios 03, 06, 31, 35, 37, 39). A path-only objects rule would swallow those.

### Cluster evidence

**`mstr-vi-react-107/108` 404 + MIME.** 128 distinct `(run, scenario)` pairs. Two URL shapes: missing file at `https://tec-l-1183620…/javascript/bundles/mstr-vi-react-107.362f1d283c88e090483c.js` (and 108; 97+97 rows) HTTP 404, and the same filename under `/MicroStrategyLibrary/app/…/javascript/bundles/…` served as HTML (`MIME type ('text/html') is not executable`). Console rows whose `url` is the document (`/app/<project>/<oid>`) still name the bundle in `message` — that is why the second rule exists. BCIN-9016 Product Defects table: MIME on 19 scenarios for oid `3EBE90…`, plus network 404 ×8 per bundle. BCIN-9122: MIME console ×30 scenarios per bundle, network 404 ×18. BCVE-8232: MIME console ×26 per bundle across 25 scenarios. BCED-5250 Product Defects prose: “404s for `mstr-vi-react-107/108` bundles — not the description/rename assertions.” 30 fingerprints for 356 rows.

**`GET /api/objects/<oid>?type=55` 404.** 99 distinct `(run, scenario)` pairs. Status 404 on 114 rows; the other 50 are console echoes with `status: null` and “404” in the message. The oid is whatever Library object is on screen (`5E692463…` = BCVE R-GRID-1DS ×34; `D4C2374D…` = BCIN-9122 SQL-SAVED ×31; `3EBE90…` = BCIN-9016 report ×26; `0368EE7E…` ×15). BCIN-9016 / BCIN-9122 / BCVE-8232 Product Defects tables all call this out as recurring on passing units. 57 fingerprints — one per oid+channel — for one client probe (object type 55 on a non-shortcut). BCED-5250 only has 1 row; still the same URL shape.

**China CDN / Huaban / gstatic / pinimg covers.** 243 rows if extra BCED-only hosts are included; the four host-suffix rules above are 200 of those. Status always `null` (no HTTP code). Message classes: timeout 94, NXDOMAIN 61 (`officialwebsitestorage.blob.core.chinacloudapi.cn/…/201511141249548324.gif`), ORB 58 (`gd-hbimg.huaban.com/…webp`), connection reset 5, HTTP2 2. Top URLs are stable across runs (same GIF, same Huaban webp, same gstatic `tbn` id). Titles collapse to `network error — images` / `…gif` / `…webp`. BCED-5250 Product Defects prose: “third-party Home cover-image / CDN failures (pinterest, gstatic, chinacloudapi, ORB blocks)”. BCVE-8232 closing note labels China CDN GIF, Huaban ORB, and gstatic timeouts “lifetime-buffer noise on this env.”

**`/api/telemetry/`.** 11 rows, BCED-5250 only, URL `/MicroStrategyLibrary/api/telemetry/status`, message `ERR_ABORTED`, title `network error — status`. Plus 4 rows (`BCED-5250` ×3, `BCIN-9122` ×1) on `/api/mstrServices/library/telemetryProducer/send`, same abort, title `network error — send`. T1’s `/telemetry/` matches the first path and misses `telemetryProducer`. One substring `telemetry` covers both. BCED-5250 suggestion 9 groups “aborted in-flight Library requests (`identityToken`, telemetry)”.

**`/api/auth/identityToken`.** 18 rows, one URL. 16 abort (`network error — identityToken`); 2 HTTP 401 on BCVE-8232 scenarios 30–31 (I-Server/session death during export, not the export assertion). BCED-5250: 14 abort rows. Path-prefix is enough; `applyAllowlist` cannot match status, and splitting 401 out would require a new matcher.

**leftover `folders/preDefined` 500 while project=`ab`.** 26 rows, **all four runs**, 21 unique scenarios. URL is `GET /api/folders/preDefined?folderType=7,20,1,23,6,5,3,4&showNavigationPath=true&includeAncestors=true` (one row omits `includeAncestors`). Status 500 on 21; 5 console echoes. Messages that name the leftover project: BCIN-9122 scenarios 02/06/09/10/20 (`leftover Select-project 'ab'`); BCVE-8232 scenarios 17/18/26 (`leftover project ab` / `leftover Select project ab`). BCED-5250 suggestion 4 and Product Defects notable table (scenarios 34–38, 48, 63) call this the leftover-project trap, not description/rename. `map.md` still leaves “leftover-project `ab` recovery as a strategy-test topic versus allowlist-only” unspecified; **as a C3 title this is lifetime noise**. Ticket 06 decides whether v1 ships it. This research’s drop recommendation is allowlist-only, not an Environment Pool fix.

**Pendo `ptm.gif`.** 11 rows, BCIN-9122 only, scenarios 14 and 29. Host `data.pendo.io`, path `/data/ptm.gif/73b4179a-c867-4ad5-5fb9-23b7f231f516`, message `POST … ptm.gif => FAILED net::ERR_ABORTED`. 11 fingerprints because `signalKey` keeps `ct=` / `s=` query params. Title is the UUID leaf, not `ptm.gif`. BCIN-9122 suggestion 8 names it. One-run is enough: it is an analytics beacon, same class as T1 `/telemetry/`.

**leftover instance DELETE abort.** 17 rows, all four runs. URL shape `/api/documents/<oid>/instances/<iid>`. BCIN-9122 messages are explicit: “DELETE leftover SQL-SAVED-001 instance”, “pre-existing tab, not this unit's action”, “leftover MDX-SQL-w3”, “leftover RPT_CertifiedSource”. Five rows (BCED-5250 scenario-40; BCIN-9016 15/17/28; BCVE-8232 30) have message only `net::ERR_ABORTED` on the same URL shape — include them with `urlPattern: '/api/documents/'` AND `messagePattern: 'ERR_ABORTED'`. That does **not** match googlesheets (`/googlesheets`, POST, 500), `instances/save` (POST, 500), or `/api/model/reports/…/instances` POST abort (different path prefix).

## Keep visible (product-under-test / not ambient)

Do **not** put these in the lifetime set. Evidence does not show them as ambient Library buffers.

| Title / signature | Runs | Why it stays visible |
|---|---|---|
| `network HTTP 500 — googlesheets` / `goog` / console echo | BCVE-8232 only (scenarios 04, 15–19; 7 product-defect rows). Share lazy-chunk `share.googlesheets.*.js/css` 503 is a different signal (scenario-31) and also stays visible. | Feature under test on that run (Google Sheets export, unresolved `{&Date}`, OAuth). Aggregated Product Findings + Failures table + suggestion 2. |
| Share lazy-chunk HTTP 503 (`share.export`, `share.plaintext`, `share.csv`, `share.excel`, `share.subscribe`, `share.shareDossier`, …) | BCVE-8232 scenarios 19 and 31 (21 rows) | Export/Share asset 503 during the I-Server incident, not a four-run Home-load buffer. BCVE suggestion 10: keep Share 503. |
| `network HTTP 503 — socket.io` + console echo | BCVE-8232 **scenario-31 only** (90 + 21 rows; 111 fingerprints because `t=` is in the URL) | Collaboration polling during I-Server outage. One unit, one run. High volume is not ambient. |
| `instances/save` metadata-changed HTTP 500 | BCIN-9122 scenarios 22/25 (`Cannot save SQL-SAVED-001 because it has been changed in the Metadata`); BCVE-8232 scenario-04 (`R-GRID-1DS` … `changed in the Metadata`). 4 rows. | Shared-fixture save contention on the feature path. BCIN-9122 Product Defects closing note and suggestion 8: keep `instances/save` 500. |
| Mosaic `dataModels` / `dataSources` HTTP 400 | BCED-5250 scenario-15 only (2 rows: `/api/model/dataModels/<oid>/dataSources`) | BCED-5250 Product Defects: one of two “genuine Library client issues rather than cover-image noise.” Cube-description unit, not Home CDN. |
| `TypeError: t.tryFocusOnSelectedItem is not a function` | BCED-5250 scenario-08 only (1 row, empty URL, console) | Same BCED-5250 notable table. JS exception on the unit, not a lifetime beacon. |

Also keep (not in the ticket keep-out list, but would be false-lifetime if swallowed):

- BCED-5250 injected persist-fail `/api/objects/<oid>?type=3` HTTP 500 and session-expiry `type=3` / `dossierPersonalView` 401.
- BCIN-9122 `saveAs` HTTP 400 (duplicate-name recoveries, scenarios 05 and 45).
- BCVE-8232 `featureFlags` 500 (scenario-31; suggestion 10 says keep).
- Empty-template `/api/dossiers/instances` 500 on BCVE-8232 scenario-29 (`R-GRID-0DS`).

## What the empty allowlist currently does to titles

`titleFor` (`candidateTriage.mjs` 86–94) leads with the last path segment. Lifetime rows therefore show up in Product Defects tables as:

- `console error — mstr-vi-react-107.362f1d283c88e090483c.js` / `108…` and `network HTTP 404 —` the same leaf
- `network HTTP 404 — <32-hex oid>` for type=55
- `network error — images` (gstatic), `network error — 201511141249548324.gif` (China CDN), `network error — 20c730e2…webp` (Huaban)
- `network error — status` (telemetry status), `network error — send` (telemetryProducer)
- `network error — identityToken`
- `network HTTP 500 — preDefined`
- `network error — 73b4179a-c867-4ad5-5fb9-23b7f231f516` (Pendo)
- `network error — <instance id>` (leftover DELETE)

Stage 9 fingerprint-dedup (`product_defects_triage.json`) does not save the summarizer: the writer is pointed at `product_defects.jsonl` plus the triage counts (`candidateTriageReportPrompt.mjs`). BCED-5250’s table is a 20-row “notable” subset; the other three runs enumerate unique titles (33 / 112 / 71) and still spent 30k–70k estimated final-report input tokens.

## What this does not prove

- It does not prove these signals are not product bugs. It proves they are **not the feature under test** on these four runs and recur on passing units.
- It does not prove they occur on every Library env. All four harvests used `tec-l-1183620`. The baseline is still a **qa-browser-test** list, not `environments/<id>/`.
- It does not prove extra BCED-only cover hosts (`upload.wikimedia.org`, `cdn.dribbble.com`, `youke1.picui.cn`, `img.zcool.cn`, `shortpixel.com`, `ewcstatic.thehartford.com`, `lain.bgm.tv`, `img.dahepiao.com`, `vc-rls306tmp.vimpelcom.global`) are lifetime. They are the same class (Home covers) but 24 rows, almost all one run. Leave them off v1.
- It does not prove Mixed Content `console warning — app` is lifetime. Those 22 rows have URL `/MicroStrategyLibrary/app`; allowlisting `/app` would hide real console warnings. Cover-host rules miss them because the image URL is only in `message`.
- It does not prove AG Grid deprecation warnings, empty-key `console warning — app`, `teams.microsoft.com`, `oastify.com`, `ctc-android1`, `package.json` 404, or `asdfasdf`/`egggggggg` 404s are lifetime. Not in the ticket clusters; not four-run ambient.
- It does not prove `applyAllowlist` can filter on HTTP status. It cannot. IdentityToken 401 and preDefined 500 ride on path prefix. A future status matcher is out of this ticket.
- It does not prove dropping these at Stage 8 changes executor `defect_candidates[]`. Allowlist runs after capture (`candidateTriage.mjs`: applied first at triage, not at the executor). BCED-5250 suggestion 9 asked to drop before serialization; that is a later slice.
- It does not implement the allowlist, resolve ticket 06, or choose leftover-`ab` recovery vs allowlist-only as a strategy-test topic.
- Replay of `applyAllowlist` here used the four `product_defects.jsonl` stores (already Stage-8 output). Raw pre-dedup `defect_candidates[]` counts are higher (1984 raw vs 1173 surviving). The same urlPatterns would also suppress the pre-dedup copies; this file does not re-triage every `scenarios/*/result.json`.
