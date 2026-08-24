# Which C3 titles are lifetime noise across the four harvest runs?

Type: research
Status: resolved
Blocked by:

## Question

Stage 8 still calls `runCandidateTriage` with `allowlist = []`. The four harvest runs then spent tens of thousands of final-report tokens narrating Library lifetime console/network noise.

Across those four runs, which product-defect candidate titles (or fingerprints) are lifetime noise rather than the feature under test? Cluster by host suffix, path prefix, and status: `mstr-vi-react-107/108` 404+MIME, `GET /api/objects/<oid>?type=55` 404, China CDN / Huaban / gstatic cover-image failures, `/api/telemetry/`, `/api/auth/identityToken`, leftover `folders/preDefined` 500 while project=`ab`, Pendo `ptm.gif`, leftover instance DELETE abort.

Keep googlesheets 500, Share/socket.io 503, `instances/save` metadata-changed 500, Mosaic `dataModels` 400, and `tryFocusOnSelectedItem` TypeError out of the lifetime set unless the evidence shows they are ambient too.

Cite `final_report.md` Product Defects tables, `product_defects.jsonl` / triage JSON, and `candidateTriage*.mjs`. Propose the smallest shipped baseline list, not a per-env catalog.

## Answer

The eight ticket clusters are Library lifetime noise, not the feature under test: **802 of 1173** surviving product-defect rows (68%) across the four harvests. Stage 8 still calls `runCandidateTriage({ runDir })`, so `allowlist = []`.

Do not ship a fingerprint catalog (`signalKey` keeps full URLs). Smallest baseline is twelve `applyAllowlist` rules (host/path/message): `mstr-vi-react-10`, `?type=55`, gstatic / Huaban / chinacloudapi.cn / `i.pinimg.com`, `telemetry`, `/api/auth/identityToken`, `/api/folders/preDefined`, `ptm.gif`, leftover instance DELETE abort (`/api/documents/` + `ERR_ABORTED`).

Keep visible: googlesheets 500, Share lazy-chunk 503, socket.io 503 (BCVE scenario-31), `instances/save` metadata-changed 500, Mosaic `dataModels` 400, `tryFocusOnSelectedItem` TypeError. Leftover-project `ab` as a C3 title is lifetime noise (allowlist); recovery-as-topic stays fog for ticket 06.

Findings: [03-which-c3-titles-are-lifetime-noise.md](../research/03-which-c3-titles-are-lifetime-noise.md) on `research/qbt-c3-lifetime-titles` (`c20a06bc`).

## Comments

- 2026-08-24: charting session dispatched research on throwaway branch `research/qbt-c3-lifetime-titles`. Findings land at `.scratch/qbt-improvement-clusters/research/03-which-c3-titles-are-lifetime-noise.md`.
- 2026-08-24: research returned. Resolved. Unblocks [Which lifetime signatures ship in the C3 allowlist?](06-which-lifetime-signatures-ship-in-the-c3-allowlist.md).
