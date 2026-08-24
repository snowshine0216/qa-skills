# Which lifetime signatures ship in the C3 allowlist?

Type: grilling
Status: resolved
Blocked by: 03

## Question

The C3 allowlist ships as a qa-browser-test baseline, not an env-keyed catalog and not a strategy-test topic. Stage 8 today passes `allowlist = []`.

Given [Which C3 titles are lifetime noise across the four harvest runs?](03-which-c3-titles-are-lifetime-noise.md), which signatures are in v1 of that baseline? Does leftover `folders/preDefined` 500 while project=`ab` count as env-lifetime (allowlisted) or stay visible? Which of googlesheets 500, Share 503, and metadata-changed save 500 stay visible as product-under-test? Where does `applyAllowlist` run relative to `defect_candidates[]` serialization so the final-report writer never sees the dropped rows?

## Answer

v1 is a qa-browser-test [[Lifetime allowlist]]: twelve `applyAllowlist` rules, Stage 8 plus a writer contract. Existing matcher only (url substring AND optional message regex). No HTTP status, no HTTP method, no fingerprint catalog, no env-keyed list, not a strategy-test topic. T1 keeps `{ urlPattern: '/telemetry/' }` and does not import this baseline. Allowlisting changes the [[Product defect]] feed only, never the scenario matrix.

**Drop (v1 rules).** First matching rule wins. Do **not** add `{ urlPattern: '/api/objects/' }` (swallows persist-fail `type=3`).

| Signature | Rule |
|---|---|
| `mstr-vi-react-107/108` 404 + MIME-as-HTML | `{ urlPattern: 'mstr-vi-react-10' }` |
| same cluster, document-URL console echo | `{ messagePattern: 'mstr-vi-react-10[78]' }` |
| `GET /api/objects/<oid>?type=55` 404 | `{ urlPattern: '?type=55' }` |
| Cover: gstatic | `{ urlPattern: 'gstatic.com' }` |
| Cover: Huaban | `{ urlPattern: 'huaban.com' }` |
| Cover: China CDN | `{ urlPattern: 'chinacloudapi.cn' }` |
| Cover: Pinterest CDN | `{ urlPattern: 'i.pinimg.com' }` |
| Library telemetry abort | `{ urlPattern: 'telemetry' }` |
| `/api/auth/identityToken` (abort **and** 401 collateral) | `{ urlPattern: '/api/auth/identityToken' }` |
| leftover `folders/preDefined` 500 / project `ab` | `{ urlPattern: '/api/folders/preDefined' }` |
| Pendo `ptm.gif` abort | `{ urlPattern: 'ptm.gif' }` |
| leftover instance DELETE abort | `{ urlPattern: '/api/documents/', messagePattern: 'ERR_ABORTED' }` |

Leftover-`ab` as a C3 title is env-lifetime. Recovery as a strategy-test topic stays fog. Extra BCED-only cover hosts stay off v1.

**Keep visible (product-under-test / not ambient).** googlesheets 500; Share lazy-chunk 503; `instances/save` metadata-changed 500; socket.io 503; Mosaic `dataModels` 400; `tryFocusOnSelectedItem` TypeError; persist-fail / session-expiry `type=3` 500/401; `saveAs` 400; `featureFlags` 500; empty-template `/api/dossiers/instances` 500. Google Sheets circuit-break stays fog.

**Where the filter runs.** Stage 8 is the only production caller: it must pass this baseline into `runCandidateTriage` (today it omits the arg, so `allowlist = []`). Allowlist applies after executor `result.json` is already written; do not rewrite `defect_candidates[]`. `product_defects.jsonl` is post-allowlist survivors only. `defect_candidates_triage.json` stays counts and triage failures — no suppressed URL/message bodies on any Stage 8 summarizer input.

**Writer contract.** Product Defects may cite only `product_defects.jsonl` and triage counts. The Inputs list names which `result.json` fields are authoritative: `status`, steps, `errors[]`, observations, lessons. `defect_candidates[]` is not in that set. Observations may still mention an allowlisted URL; that is not the Product Defects table. Pre-serialization drop stays fog.

This ticket does not implement the list or the writer contract.

## Comments

- 2026-08-24: claimed in worktree `/Users/xuyin/.grok/worktrees/repository-qa-skills/2026-08-24-improvement-harvest-clusters` on `wayfinder/improvement-harvest-clusters`. Grilling opened on the v1 C3 lifetime allowlist. Facts already locked from research 03 and destination: qa-browser-test baseline not env-keyed; Stage 8 still `allowlist = []`; no fingerprint catalog; leftover-`ab` recovery-as-topic stays fog unless this ticket ships it as allowlist-only.
- 2026-08-24: Round 1 agreed. Leftover `folders/preDefined` 500 / project `ab` is env-lifetime (allowlisted); recovery-as-topic stays fog. googlesheets 500, Share lazy-chunk 503, and `instances/save` metadata-changed 500 stay visible, plus the research-03 extra keep-outs (socket.io 503, Mosaic `dataModels` 400, `tryFocusOnSelectedItem`, persist-fail `type=3`, `saveAs` 400, `featureFlags` 500, empty-template `/api/dossiers/instances` 500). v1 drop set is the twelve research-03 `applyAllowlist` rules (existing matcher only; no `/api/objects/`; no status/method matcher). identityToken 401 collateral accepted. Filter site is Stage 8 allowlist plus a writer contract; pre-serialization drop stays fog. Extra BCED-only cover hosts stay off v1.
- 2026-08-24: Round 2 agreed. Writer contract is prompt forbid plus named `result.json` fields (`status`, steps, `errors[]`, observations, lessons) so `defect_candidates[]` is not authoritative; no stripped snapshot. T1 stays conservative and separate. Triage artifact stays counts-only (no suppressed bodies). Glossary headword is [[Lifetime allowlist]]. Operator confirmed the lock. Resolved.
