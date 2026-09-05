# Plan: Customer Defect Trends v1

## Context (required)

Approved spec: `.scratch/customer-defect-trends/spec.md` (operator confirmed 2026-09-04). Map `.scratch/customer-defect-trends/map.md` is empty of tickets. Handoff `docs/handoffs/2026-09-04-customer-defect-trends.md` forbids building from the prototype and forbids starting implementation without this plan.

This is a **new product**, not a tab on Customer Defect Triage (`:4319`) and not the knowledge dashboard (`:4318` when CDT owns `:4319`). The manager reads volume, Fix lead time, Regression, Delivery surface / Capability ranking, and RCA mix over the **full** Customer Defect population (open + Done, five projects, every Defect Release). Overlays persist only on Overlay accept. Unaccepted drafts are not a chart state.

What exists today:

- Population JQL and census (936 keys as of 2026-09-04T03:03:04Z): spec §2; research `.scratch/customer-defect-trends/research/02-population-size-and-releases.md`.
- Jira field facts: no Surface field; Regression `customfield_10040` on every issue; Issue Category `customfield_10043` on 580/936; clocks in research `01`.
- No population-scale RCA store (research `03`). CDA `scopeDomain` / `changeStatus` must not fill overlays (ticket 07, 05).
- Prototype `.scratch/customer-defect-trends/prototypes/11-cheap-manager-view.html` is **intended reading** (majority labeled, fake overlays, census volumes). Not the product. It has **no customer axis**: ticket 10 locked “customer identity is not a chart or split on v1” and put Affected Customers text on **Issue detail only**. This plan amends click-through (not the standing page) so a manager can drill a chart mark down to a customer breakdown.
- CDT source policy is a **different population**: `isCustomerDefect` requires `statusCategory.key !== 'done'` (`skills/customer-defect-triage/scripts/lib/source-policy.mjs:41-48`); open JQL adds Escalated-or-Unscheduled (`jira-source.mjs:60-67`); live ingest adds `BCSA` and `QAC` (`source-scope.mjs:2`). Triage open query is 27 vs this corpus 936.
- CDT `redactText` is credentials-only (`scripts/lib/redact-sensitive.mjs:66-67`). Gist sanitizer (names + `INC`/`SN`) does not exist.
- Shared Jira client already paginates `POST /rest/api/3/search/jql` and changelog (`lib/jira/client.mjs` `searchJqlPages`, `getAllIssueChangelog`).
- Ports in use: run-dashboard `:4317`, knowledge dashboard `:4318`, CDT `:4319` (`0.0.0.0`). Fix-tracker `:8787`. Prototype http.server `:8765`.
- CDT production root is hardcoded `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage` (`canonicalRoot.mjs:1-2`). Other skills use `resolveMainRepoRoot` → `<primary>/output/<skill>/`.
- No chart library in `package.json`. CDT UI is vanilla ESM + `node:http`, CSP `style-src 'self'` (`http/constants.mjs:1-4`). Prototype bars use inline `style=width`, which that CSP would block.

Parent stays orchestrator. Each stage is a bounded slice: spawn an `implementer` subagent, TDD (failing test first), no cheaper child model.

**Spec amendment (this revision):** Ticket 10 forbade a customer ranking chart and put names on Issue detail only. The prototype followed that, so there is no customer axis. v1 **does** put customer names on the Manager page as a standing **Customer ranking** (Stage 5), plus a Customer breakdown inside the drawer. Names stay **off** the Trends record (ticket 09). Aggregation uses `live/customer-index.json` at `project` time — that is enough to rank and to drill. Putting names on the record, or filtering every chart to one customer, is a follow-up.

## Decisions likely to change (required)

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| Product home | New skill `skills/customer-defect-trends/` with its own `SKILL.md`, static UI, and HTTP server. | Tab on CDT `:4319`, or a knowledge-dashboard hash route. | High if UI/routes are mixed; the spec forbids both. |
| Output root | Standing product tree at `<primary>/output/customer-defect-trends/` via `resolveMainRepoRoot` + `resolveAuthoritativeOutputPath`. Not CDT’s hardcoded Documents path. Not `~/.qa-skills`. Tests inject a temp root. Layout: `records/<KEY>.json`, `registries/{delivery-surface,capability}.json`, `overlay-accepts.jsonl`, `drafts/<KEY>.json`, `snapshots/<refresh-id>/`, `projections/manager.json`, `live/customer-index.json` (Stage 5; gitignored product cache, not the Trends record). | QPO-style `output/<skill>/<subject>/runs/<id>/`. Or hard-code the Documents path like CDT. | Medium — records are one-file-per-key; a later move is a rename + SKILL.md. Hard-coding the host path would strand Grok clones the way CDT accepts on purpose. |
| Bind | Default `0.0.0.0:4320` (`--host` / `--port` override). Manager `/`, clerk `/overlay`. | `127.0.0.1` only; or `:8788` next to fix-tracker. | Low (constant + README). Colliding with `:4319`/`:4318`/`:4317` is the expensive mistake. |
| Refresh cadence | v1 is on-demand `refresh` CLI. `serve` chart routes **never** call Jira; they read `projections/manager.json` + records. No launchd/Jenkins in v1. Changelog for first-to-Done is fetched only for currently-Done keys that lack `firstToDoneAt`. | Hourly like CDT (`:00`/`:30` Asia/Shanghai). | Low to add a plist later. Hourly 847 changelog walks on day one is the cost we are avoiding. |
| Ingest reuse | Own `config/jira-source.json` (Trends population + Regression `10040` + Issue Category `10043`). Call `lib/jira/client.mjs` + `getJiraConfig()`. Copy five-project field IDs. **Do not import** CDT `jira-source.mjs`, `source-policy.mjs`, `ingest.mjs`, `source-store.mjs`, `redact-sensitive.mjs`, `http/serve.mjs`, `stageTrust/**`, assignment, or `LIVE_SOURCE_PROJECTS`. | Import CDT `fetchCompleteIssues` and filter. | High — that pipeline is In Triage + BCSA/QAC + v2 allowlists that drop changelog `toString` (needed for first-to-Done). |
| Search shape | Field-only `POST /rest/api/3/search/jql` with `nextPageToken` (same as research 01/02). Record fields: `key`, `project`, `created`, `resolutiondate`, `status`, `customfield_10422`, `customfield_10126`, `customfield_10040`, `customfield_10043`. Stage 5 also requests `customfield_10355` and `customfield_10454` **only** to rebuild `live/customer-index.json`. Those two never land on `records/<KEY>.json`. | CDT keys-only then per-key `getIssue` (full payload). | Low. Per-key GET on 936 would pull customer text we must not persist on the record. |
| First-to-Done | Pure function over changelog `status` items: first `toString === 'Done'`. Fallback `resolutiondate` when currently Done and no such item. Persist `firstToDoneAt` (ISO), never derived days. Once set, refresh does not overwrite (first, not last). Open keys stay out of lead-time aggregation even if a timestamp exists. | Recompute every refresh; or use `statuscategorychangedate`. | High if we store days or last-to-Done — the spec clock is first. |
| Overlay-accept surface | Same process, **pathname `/overlay`**, not a control on `/`. Human can fill without a draft. Model drafts are a CLI `draft-overlays` that writes `SPAWN_MANIFEST:` and stops (orchestrator dispatch, `--resume` writes `drafts/`). HTTP never shells out to a model. | CLI-only clerk; or live LLM on POST. | CLI-only is painful for Attention set 184 then majority of 936. In-request LLM violates the spawn-bridge rule. |
| Name sanitizer | Ticket-local denylist: plaintext of that issue’s Affected Customers ADF + `INC`/`SN`/`INC#######` + `microstrategy.service-now.com` URLs + CDT-equivalent credential rules, applied **before** the model sees summary/description/comments. Persist **rejects** a gist that still matches those patterns after accept. Affected Customers text is never stored. | Global name list; or credentials-only. | Medium. Credentials-only is the known hole (ticket 09). A global list does not exist. |
| UI stack | Vanilla ESM + `node:http` like CDT. Multi-file `static/`. Charts as **SVG attributes** (CSP `style-src 'self'` forbids prototype inline widths). Self-hosted fonts under `static/fonts/` — no Google/CDN. `frontend-design` in Stage 3 with an editorial/industrial data-wall direction, not the prototype’s paper/serif throwaway and not a CDT board clone. | Add D3/Chart.js; ship the prototype files. | Adding a dep is easy. Shipping the prototype would freeze fake overlays and inline styles into production. |
| Projection | Rebuild `projections/manager.json` after every successful `refresh` and every overlay accept. Stage 5 `project` also reads `live/customer-index.json` so the standing Customer ranking is in that file. Serve still does not call Jira. `manager.json` will contain display names (output/, gitignored). Export does not copy that section. | Compute projection in the browser from raw records. | Medium. Keeping membership rules in one pure module is the point of Stage 2. |
| Auth | None, same as CDT Stage 6 (LAN trust). Overlay POST is local-network. | Token on `/overlay`. | Low to add later. Do not pretend CDT is locked down. |
| Customer axis (spec amendment) | Standing **Customer ranking** on `/`, same chart family as Delivery surface (multi-label; unlabeled = empty parse; top 15 + “N more”; 0 indexed → empty + caption). Independent Escalated/Regression split applies. Click a customer bar → Bucket list of keys that carry that name. Other chart clicks still open a drawer with Keys + **Customer breakdown** of that mark. Not a third overlay; not clerk-assigned. Parse is Jira-as-is from the Affected Customers textarea (`customfield_10355` is ADF, not a picker: 0 mentions, mixed names + ServiceNow links). | Customer as an Escalated-style split on every chart (too many members). Or clerk-assigned overlay. | Medium. Ranking reuses Stage 2 rank helpers. A split would explode grouped bars. Spelling variants will fragment bars until a follow-up registry. |
| Names on the Trends record | **Not in v1.** Records stay PII-free (ticket 09). Aggregation reads `live/customer-index.json`. | Persist `customers: string[]` on `records/<KEY>.json`. | Medium spec reversal, small code: schema, S1 reject-tests, export extra-strip, fixtures. Does not unlock any chart the index does not already unlock. Follow-up only if something else must join names without the index. |
| Customer index | `refresh` writes `live/customer-index.json`: `{ key, customers: [displayName, …], hasServiceNowCase }`. Gitignored product cache. Not the Trends record. Not the test-planning export. `project` uses it for the standing ranking; the drawer uses it so a 242-key Never click does not fire 242 GETs. Missing index → customer ranking caption “0 labeled; unlabeled 100%” / “index missing; run refresh,” no fetch storm. | Live Jira on every page load. Or persist names on the record. | Medium. Live-per-load is too slow. Names on the record reverse ticket 09 for no extra chart. |

## Assumptions & open questions (required)

Assumptions (implementation proceeds on these):

- Tickets 01–08, 11 stay as written. Ticket 09 stays for the **record**: no names, no ServiceNow ids. Ticket 10 is **amended**: standing Customer ranking is on `/`; names are still not a Bucket list column; click-through gains Customer breakdown. Prototype dual/numbers lead-mark variants stay prototype-only (ticket 11 Q2=2): product is range-to-p75 + median tick.
- “Whole display aggregated by customer” in v1 means a **Customer ranking chart** plus click-through, not a page-level filter that recomputes volume / lead time / RCA for one customer. That filter is a follow-up.
- Primary checkout on this machine is `/Users/xuyin/Documents/Repository/qa-skills`. Discovery uses `resolveMainRepoRoot`, not that string copied into Trends code.
- Unit/HTTP/Playwright tests never need live Jira. Live `refresh` is an operator verb after Stage 1; it is not a blocking gate.
- Node 22.13+ / vitest 4.x / Playwright already in the repo. No new runtime dependencies.
- `disable-model-invocation: true` on SKILL.md. Drafts go through spawn manifests.
- Calendar-shaped series staying ~29 exact-name buckets × three charts (~15k px) is spec. Pagination is allowed later; it is not a Stage 3 cut.
- Unrelated dirty files in this worktree (deleted `.superpowers/sdd/`, `output/verification/bcin-8194/`, inventory JSON, `.tmp/`) are **not** this effort.
- Parent spawns `implementer` per stage. TDD. Modules < ~200 lines, domain trees under `scripts/lib/<domain>/` mirrored in `scripts/test/<domain>/` (`docs/agents/skill-layout.md`).
- Glossary in `CONTEXT.md` § Customer defects is already the language. Do not invent synonyms.

Open questions (do not block v1):

- Whether to add launchd/Jenkins after measuring first `refresh` changelog cost. Default: no, until someone asks.
- Whether Issue detail shows Jira summary at view time. Default: **no** (not in spec §10 list; summary can carry names).
- Whether `/overlay` needs a shared-secret header. Default: no for v1.
- Customer-name parse grain for v1: split Affected Customers plaintext on commas/newlines after stripping ServiceNow URLs and `INC`/`SN` ids; trim; drop empty; identity is case-folded exact string (no fuzzy synonyms). Ugly real-world variants stay separate bars until someone asks for a registry.

## Out of scope (required)

Everything in spec §12, plus:

- Extending CDT `:4319`, `tools/knowledge-dashboard`, or QPO Surface-coordinate registry.
- Launchd/Jenkins scheduling, Teams/Feishu cards.
- Writing under `output/customer-defect-triage` or `~/.qa-skills`.
- Importing CDT ingest/membership/redaction/HTTP/stage-trust/assignment.
- Mechanical overlay fill from CDA, Stage 5, `output/rca/`, Issue Category, or Jira project.
- Shipping `.scratch/customer-defect-trends/prototypes/` as the app.
- Requiring Manager-ready (unlabeled < 50% on all three overlays) before the binary serves. That is an operator milestone after clerk exists, not a code gate.
- Auth, 2×2 splits, always-on corpus table, hyphen roll-up, mixing standing names onto the calendar series.
- Customer as an Escalated-style **split** on every chart (hundreds of names).
- Putting customer names on the Trends record, gist, test-planning export, Bucket list columns, or tracked git files. The `live/customer-index.json` cache and `projections/manager.json` customer section are local product output, gitignored.
- Page-level customer **filter** that recomputes every chart for one customer (follow-up).

---

## Stages (required for multi-stage work)

**Integration branch:** `wayfinder/customer-defect-trends` — already the long-lived branch; this worktree stays. Stage sub-branches are `wayfinder/customer-defect-trends-s1` … `-s5`. Each PRs into the integration branch and closes with `/stage-done`. The integration branch PRs to the base branch once, at the end.

Durable copy of this plan after approval: `plans/2026-09-04-customer-defect-trends.md`.

### Stage 1 — Skill, source policy, Trends record, refresh ingest

**Milestone:** From an injected output root and a fake Jira adapter, `refresh` writes one Trends record per Customer Defect in the spec population (open + Done, five projects, nonempty Affected Customers), with Jira-as-is fields and `firstToDoneAt` (changelog first status→`Done`, else `resolutiondate` when currently Done). Overlay fields are empty. No file is written under `output/customer-defect-triage`, `~/.qa-skills`, or the module directory. Production modules do not import `skills/customer-defect-triage/**` or `tools/knowledge-dashboard/**`.

**Branch:** `wayfinder/customer-defect-trends-s1`

**Files touched:**

- `skills/customer-defect-trends/SKILL.md` — frontmatter `name`, `disable-model-invocation: true`, `command: bash skills/customer-defect-trends/scripts/run.sh`; verbs `refresh` / `project` (project may stub until Stage 2) / `serve` (stub until Stage 3).
- `skills/customer-defect-trends/config/jira-source.json` — own policy: projects `BCFR,BCED,BCDA,BCVE,BCIN`; JQL as spec §2; field ids including Regression `customfield_10040` and Issue Category `customfield_10043`. Not CDT’s In Triage clause. Not `BCSA`/`QAC`/`BCEN`/`BHDE`.
- `skills/customer-defect-trends/config/delivery-surface-starter.json` — spec §4 starter tokens.
- `skills/customer-defect-trends/config/rca-class.json` — closed seven values + precedence order (prompt later, not a fill).
- `docs/design/customer-defect-trends/structured-layout.md` — output tree + “never CDT root / never `~/.qa-skills` / tests inject”.
- `skills/customer-defect-trends/scripts/run.sh`, `scripts/cli.mjs` — dispatch only.
- `scripts/lib/runtime/outputRoot.mjs` — `resolveMainRepoRoot` + `output/customer-defect-trends`.
- `scripts/lib/source/{jql,fields,search,refresh}.mjs` — JQL builder; field-only search; changelog walk gated on missing `firstToDoneAt`.
- `scripts/lib/clock/firstToDone.mjs` — pure.
- `scripts/lib/record/{schema,persist,snapshot}.mjs` — one JSON file per key; atomic write; schema rejects summary, Affected Customers, ServiceNow ids, `hasServiceNowCase`, derived lead time, RCA gist without class.
- `scripts/test/<domain>/*.test.mjs` — mirrors.
- `README.md` (repo) — **not yet** (Stage 5). Do not edit CDT files.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Record schema + persist + first-to-Done + refresh (fake Jira) | `npx vitest run skills/customer-defect-trends/scripts/test/record skills/customer-defect-trends/scripts/test/clock skills/customer-defect-trends/scripts/test/source skills/customer-defect-trends/scripts/test/runtime` | Exit 0. Cases: open+Done both written; empty Release ≠ Unscheduled; Escalated Yes vs empty; Regression only value `Yes`; first changelog `Done` wins over later return-to-Done; `resolutiondate` fallback when no status item; open key has `firstToDoneAt` null and is written anyway; schema throws on `summary` / `affectedCustomers` / `hasServiceNowCase` / gist-without-class; refresh with `--output-dir <tmp>` writes only under that tmp; default resolver path ends with `/output/customer-defect-trends` and does not contain `customer-defect-triage` or `.qa-skills`. |
| A2 | No CDT/KD import ratchet | `npx vitest run skills/customer-defect-trends/scripts/test/runtime/isolation.test.mjs` | Exit 0. Every `skills/customer-defect-trends/scripts/lib/**/*.mjs` import graph has zero specifiers under `skills/customer-defect-triage` or `tools/knowledge-dashboard`. |
| A3 | CLI help + refresh against fixture adapter | `bash skills/customer-defect-trends/scripts/run.sh --help && bash skills/customer-defect-trends/scripts/run.sh refresh --output-dir "$TMPDIR/cdt-trends-s1" --jira-fixture skills/customer-defect-trends/scripts/test/source/fixtures/population.json` | Exit 0. Help lists `refresh`. Fixture output contains one `records/*.json` per fixture key; none contain the strings `INC`, `SN`, or a customer-looking name from the fixture’s withheld Affected Customers field. |
| A4 | SKILL.md frontmatter | `node -e "const fs=require('fs'); const t=fs.readFileSync('skills/customer-defect-trends/SKILL.md','utf8'); if(!/^---[\\s\\S]*name: customer-defect-trends[\\s\\S]*disable-model-invocation: true[\\s\\S]*command: bash skills\\/customer-defect-trends\\/scripts\\/run.sh[\\s\\S]*---/.test(t)) process.exit(1)"` | Exit 0 |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Structured layout + one fixture record | Read `docs/design/customer-defect-trends/structured-layout.md` and the A3 `records/*.json` copied to the evidence dir | Layout names `<primary>/output/customer-defect-trends` and forbids the CDT root. Record keys match spec §8: overlays empty arrays/null, clocks present, no summary/names/ids | `output/verification/customer-defect-trends/s1/record-and-layout.md` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Refresh writes one record per Customer Defect in the spec population (open+Done, five projects) | A1, A3 |
| Jira-as-is fields + first-to-Done clock persisted; overlays empty | A1, E1 |
| No writes under CDT output or `~/.qa-skills`; tests inject root | A1, A3, E1 |
| Production modules do not import CDT or knowledge-dashboard | A2 |
| Skill is discoverable with valid SKILL.md | A4 |

---

### Stage 2 — Pure manager projection

**Milestone:** A pure `projectRecords(records, registries)` returns strip unlabeled rates, Delivery surface and Capability rankings (multi-label; empty list → unlabeled rate, not an Unknown bar; 0 labeled → empty series + caption `0 labeled; unlabeled 100%`; >15 tokens → top 15 + remainder count), two Defect Release series (calendar-shaped regex vs standing; calendar chronological oldest→newest; standing volume-descending with Never first and empty last; `25.06.01` not folded into `25.06`; Unscheduled ≠ empty; `27-H1` standing), per-bucket volume, Fix lead time median+p75 with `n=0 Done` gaps, dedicated Regression count and rate (Yes / bucket volume), RCA mix of all seven closed members (Unknown as a rate, not a row), independent Escalated vs Regression splits, and click-through membership tables that match spec §10 (customer-row membership is Stage 5). No HTTP yet.

**Branch:** `wayfinder/customer-defect-trends-s2`

**Files touched:**

- `scripts/lib/series/defectRelease.mjs` — classify + sort.
- `scripts/lib/clock/leadTime.mjs` — elapsed calendar ms → days; median/p75; open excluded.
- `scripts/lib/projection/{strip,rank,release,rca,split,membership,project}.mjs`
- `scripts/lib/cli` `project` verb — writes `projections/manager.json` from records.
- `scripts/test/series`, `scripts/test/projection` — fixture built from research 02 **names and counts** (Never 242, Urgent Research 99, Unscheduled 31, empty 12, `25.06.01` / `23.12 (11.3.12)` / `27-H1`, Escalated 112, Regression 87). Overlay ranks use a **separate** synthetic overlay fixture (not the prototype’s fake bars as production truth).
- Registries read-only in this stage (starter tokens). No overlay accept yet.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Series + lead time + projection + membership | `npx vitest run skills/customer-defect-trends/scripts/test/series skills/customer-defect-trends/scripts/test/clock/leadTime.test.mjs skills/customer-defect-trends/scripts/test/projection` | Exit 0. Assertions: calendar regex accepts `26.07`, `25.06.01`, `23.12 (11.3.12)` and rejects `Never`, `Urgent Research`, `27-H1`, `Unscheduled`, `''`; standing order pins Never first and empty last; `25.06` and `25.06.01` are distinct calendar buckets; Unscheduled count ≠ empty count; lead time ignores open; 0-Done bucket present with `nDone: 0` and null median/p75; Regression rate denominator is bucket volume (open+Done); 0 labeled → `labeled: 0`, `unlabeledRate: 1`, `bars: []`; multi-label ticket counted on every token (bar sum may exceed N); RCA table length 7, no `Unknown` row; split `escalated` vs `regression` are independent; membership: lead-time click → currently Done + exact Release; Regression bar click → Regression Yes + exact Release; ranking bar click → tokens include that slug; strip N click is **not** a membership (function throws or returns `{ forbidden: 'strip' }`). |
| A2 | `project` CLI writes manager.json | `bash skills/customer-defect-trends/scripts/run.sh project --output-dir "$TMPDIR/cdt-trends-s2"` (dir preloaded with Stage 1 fixture records) | Exit 0. `projections/manager.json` exists; `schemaVersion` present; `strip.population` equals record count. |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Golden projection excerpt | Copy `projections/manager.json` strip + series names (not issue keys’ customer text — there is none) to evidence | Calendar names are chronological; standing starts `Never` and ends empty/`(empty)`; captions include “Done only; every resolution; waiting not subtracted” and “bar totals may exceed ticket count” | `output/verification/customer-defect-trends/s2/projection-excerpt.md` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Strip unlabeled rates + 0-labeled empty ranking | A1 |
| Two Release series, exact names, Never first / empty last, no fold | A1, E1 |
| Lead time median+p75, open excluded, 0-Done gaps | A1 |
| Dedicated Regression count + rate over bucket volume | A1 |
| RCA mix seven rows, Unknown as rate | A1 |
| Independent splits + spec §10 membership | A1 |
| `project` writes `manager.json` | A2, E1 |

---

### Stage 3 — Manager page on `:4320`

**Milestone:** `serve` binds `0.0.0.0:4320` by default. `GET /` is the standing Manager page (strip, two ranking charts, calendar then standing Release sections with volume / lead time / dedicated Regression, RCA mix). **Customer ranking is Stage 5** (S3 ships the ticket-10 page so charts/CSP/drawer land without the live index). Split control is Escalated vs Regression, default Escalated, one at a time. Click-through is a right-hand drawer: Bucket list then Issue detail **from the record only** (gist if assigned; no names, no `hasServiceNowCase`, no overlay-accept). Chart routes do not call Jira. CSP matches CDT (`default-src/script-src/style-src 'self'`). Prototype files are not served.

**Branch:** `wayfinder/customer-defect-trends-s3`

**Files touched:**

- `scripts/lib/http/{constants,server,router,static,security,listen,reads}.mjs` — default bind `{ host: '0.0.0.0', port: 4320 }`; `GET /`, `GET /api/manager`; no `/overlay` yet (404).
- `static/index.html`, `theme.css`, `components.css`, `responsive.css`, `app.js`, `api.js`, `state.mjs`, `render-{shell,strip,rank,release,rca,drawer}.mjs`, `charts/{bar,lead-mark}.mjs`, `fonts/` (self-hosted).
- `scripts/test/http/{server,security}.test.mjs` — `listen(0, '127.0.0.1')` + fetch; CSP; nosniff; no wildcard CORS; GET `/api/manager` uses injected projection (spy: Jira adapter not called).
- `scripts/test/browser/{customer-defect-trends.spec.mjs,fixture-server.mjs,journeys.mjs}` — Playwright; fixture with 0-labeled **and** majority-labeled projections; desktop + mobile; axe.
- Implementer **must** load `frontend-design` before writing CSS. Direction: editorial/industrial data wall; distinctive self-hosted type; not Inter/purple-on-white; not the prototype serif; not CDT’s assign board. No Google fonts (ticket 11 dropped them because screenshots hung on `fonts.gstatic.com`).

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | HTTP bind, CSP, projection-only reads | `npx vitest run skills/customer-defect-trends/scripts/test/http` | Exit 0. Default constants port `4320` host `0.0.0.0`; CSP includes `style-src 'self'` and does not include `unsafe-inline`; `GET /api/manager` returns strip + series; fake Jira `request` call count is 0; `GET /overlay` is 404; `Content-Security-Policy` present; `X-Content-Type-Options: nosniff`; no `Access-Control-Allow-Origin: *`. |
| A2 | Playwright manager journeys | `PLAYWRIGHT_JSON_OUTPUT_FILE=output/playwright/customer-defect-trends/s3/results.json npx playwright test skills/customer-defect-trends/scripts/test/browser/customer-defect-trends.spec.mjs --project=chromium --reporter=json --output=output/playwright/customer-defect-trends/s3` | Exit 0; zero failed tests. Journeys: 0-labeled fixture shows caption `0 labeled; unlabeled 100%` and no Unknown bar; majority-labeled fixture shows unlabeled rates under 50% on all three; split toggle changes grouped bars without hiding the complement; click a volume bar opens Bucket list with keys for that exact Release; click a lead-time bar lists only Done keys; click a key opens Issue detail with gist or `—` and **no** overlay-accept button; strip N is not a clickable roster. |
| A3 | Default port constant + no prototype path | `npx vitest run skills/customer-defect-trends/scripts/test/http/constants.test.mjs` | Exit 0. `DEFAULT_BIND.port === 4320`. Static root is `skills/customer-defect-trends/static`, not `.scratch/.../prototypes`. |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Standing page desktop | Playwright screenshot of `/` at 1440px on the majority-labeled fixture | Strip on one screen; rankings then calendar (29 buckets × 3 charts, tall page, no tabs); standing below; RCA table seven rows; labels legible; no overlay-accept chrome; customer ranking **not yet** (Stage 5); no Google font request | `output/playwright/customer-defect-trends/s3/manager-desktop.png` |
| E2 | Drawer + mobile | Playwright: click a ranking bar, then a key, at 1440px and 390px | Right-hand drawer; Bucket list columns = spec §10; Issue detail shows gist; 390px drawer still usable (no clipped keys); no names column | `output/playwright/customer-defect-trends/s3/drawer-desktop.png`, `.../drawer-mobile.png` |
| E3 | 0-labeled live-start | Screenshot of the 0-labeled fixture `/` | Unlabeled 100% as rates; ranking areas empty with the spec caption; volume/lead time/Regression still drawn from Jira-as-is | `output/playwright/customer-defect-trends/s3/unlabeled.png` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Serve default `0.0.0.0:4320` | A1, A3 |
| Standing Manager page structure (strip, ranks, two Release sections, RCA mix); customer ranking deferred to S5 | A2, E1 |
| Independent split, default Escalated | A2 |
| Drawer Bucket list + Issue detail from record; no accept UI | A2, E2 |
| Chart GET does not call Jira | A1 |
| CSP `style-src 'self'`; prototype not served | A1, A3 |
| 0-labeled start is a real page, not a fake Unknown bar | A2, E3 |

---

### Stage 4 — Overlay sanitizer, persist-on-accept, clerk `/overlay`

**Milestone:** A Trends operator can overlay-accept from `/overlay` (Attention set first: Escalated ∪ Regression unlabeled, then the rest). Persist writes overlay fields only on accept, ADDs new Delivery surface / Capability tokens to the matching registry, requires gist when RCA class is set, and **rejects** a gist that still matches the sanitizer. Model drafts exist only as `drafts/<KEY>.json` after `draft-overlays` → `SPAWN_MANIFEST:` → `--resume`; drafts are invisible on `/`. `/` still has no accept control. No Jira field writes.

**Branch:** `wayfinder/customer-defect-trends-s4`

**Files touched:**

- `scripts/lib/sanitize/{credentials,pii,gist,draftSource}.mjs` — credential patterns (reimplemented in this skill, not imported from CDT); `INC`/`SN`/ServiceNow URL; ticket-local name denylist from Affected Customers plaintext (fetched at draft time, not stored).
- `scripts/lib/overlay/{accept,registries,queue,draftSchema,spawn}.mjs`
- `scripts/lib/http` — `GET /overlay`, `GET /api/overlay/queue`, `POST /api/overlay/accept` (16 KiB body cap like CDT). No draft-dispatch route.
- `static/` clerk renderers (`render-overlay-queue.mjs`, …) — same theme family, queue-first, not charts.
- `.github/agents/customer-defect-trends-overlay-drafter.agent.md` and `.claude/agents/` mirror — draft all three overlays including gist from **already-sanitized** source; precedence order from spec §4; never persist.
- `scripts/cli` verbs `draft-overlays`, `accept-overlay` (CLI accept for tests).
- `scripts/test/sanitize`, `scripts/test/overlay`, browser journey for clerk.
- Rebuild `projections/manager.json` on accept.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Sanitizer + persist reject | `npx vitest run skills/customer-defect-trends/scripts/test/sanitize` | Exit 0. Draft source with a planted customer name from Affected Customers plus `INC0012345` plus `password: x` reaches the model bundle with those three gone. `accept` with gist still containing `INC0012345` throws `GIST_PII_REJECTED` and does not write the record. Credentials-only input is redacted. |
| A2 | Overlay accept + registries + queue | `npx vitest run skills/customer-defect-trends/scripts/test/overlay` | Exit 0. Accept Delivery surface `Library-Prompt` ADDs it; RCA class without gist throws; Unknown is absence (not stored); partial accept leaves other overlays; latest accept wins; Attention set keys sort before non-attention unlabeled; `drafts/` is not read by `projectRecords`; accept does not call Jira write APIs (spy 0 on PUT/POST issue). |
| A3 | Spawn manifest halt | `npx vitest run skills/customer-defect-trends/scripts/test/overlay/spawn.test.mjs` | Exit 0. `draft-overlays` writes a manifest with `agentName: customer-defect-trends-overlay-drafter`, prints `SPAWN_MANIFEST: <path>`, does not write `drafts/` until `--resume`; `TEST_SPAWN_OUTPUT_MODE=materialize` resume writes a draft that `projectRecords` still treats as unlabeled. |
| A4 | HTTP clerk + manager isolation | `npx vitest run skills/customer-defect-trends/scripts/test/http` | Exit 0. `GET /` HTML does not contain `overlay-accept` / `Accept overlay`. `POST /api/overlay/accept` with a valid body updates the record and rebuilds projection. `GET /api/manager` after accept shows the token; before accept unlabeled. |
| A5 | Playwright clerk + manager | `PLAYWRIGHT_JSON_OUTPUT_FILE=output/playwright/customer-defect-trends/s4/results.json npx playwright test skills/customer-defect-trends/scripts/test/browser/customer-defect-trends.spec.mjs --project=chromium --reporter=json --output=output/playwright/customer-defect-trends/s4` | Exit 0. Journeys: `/overlay` shows Attention set keys first; accept a bundle with gist; `/` ranking updates; `/` still has no accept button; rejected gist shows an error and leaves the row unlabeled. |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Clerk queue | Screenshot `/overlay` at 1440px | Attention set labeled as such; no Manager charts on this page; no raw `INC` in the sanitized source pane | `output/playwright/customer-defect-trends/s4/clerk.png` |
| E2 | Manager still clerk-free | Screenshot `/` after an accept | Token visible in ranking; no accept chrome; unlabeled rates dropped only for the accepted overlay | `output/playwright/customer-defect-trends/s4/manager-after-accept.png` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Persist only on overlay accept; drafts not on Manager page | A2, A3, A4, E2 |
| Sanitizer before model; persist-reject on gist PII | A1, A5 |
| ADD Delivery surface / Capability; RCA closed + gist required | A2 |
| Attention set first queue | A2, A5, E1 |
| Spawn-manifest drafts, no in-process model, no Jira writes | A3, A2 |
| `/` has no accept UI | A4, A5, E2 |

---

### Stage 5 — Customer ranking, live Issue detail, export, ops polish

**Milestone:** `GET /` includes a standing **Customer ranking** (names visible; multi-label; top 15 + “N more”; Escalated/Regression split applies). Clicking a customer bar lists keys that carry that name. Clicking any other chart mark still opens Keys + **Customer breakdown** of that mark. Issue detail shows stripped Affected Customers text and `hasServiceNowCase`. None of those fields exist on the Trends record or in `export-test-planning`. `refresh` rebuilds gitignored `live/customer-index.json`; `project` folds it into `manager.json`; a missing index does not call Jira from serve. Repo README documents `:4320` as a different product from `:4319`. Spec §9–§10 amended: customer ranking is on the standing page; names stay off the record.

**Branch:** `wayfinder/customer-defect-trends-s5`

**Files touched:**

- `.scratch/customer-defect-trends/spec.md` §9–§12 — Customer ranking is on the standing page; names stay off the Trends record and export; page-level customer filter stays out. `CONTEXT.md` glossary: **Customer ranking** (Jira-as-is parse, not an overlay) and **Customer breakdown** (drawer). `map.md` Decisions-so-far pointer.
- `scripts/lib/customer/{parse,index,membership}.mjs` — ADF → plaintext; strip URLs/`INC`/`SN`; split commas/newlines; case-fold identity / preserve display; multi-label membership intersected with Stage 2 bucket keys.
- `scripts/lib/runtime` — `live/customer-index.json` next to records, gitignored via `output/customer-defect-trends/live/.gitignore` (or skill-level gitignore); schema rejects writing this file into `records/`.
- `scripts/lib/source/refresh.mjs` — Stage 5 also reads `customfield_10355` / `10454` into the **index only**.
- `scripts/lib/http/issueDetail.mjs` + `GET /api/issue/:key` — stripped customers text + boolean; never writes the record.
- `GET /api/manager/bucket?…` — keys + customer rollup from the index (no Jira). Empty index → `{ customers: [], reason: 'index-missing' }`.
- `static/` — Customer ranking section on `/` (reuse rank renderer); drawer toggle `Keys` / `Customers`; no names column on the Keys view.
- `scripts/lib/export/testPlanning.mjs` + CLI `export-test-planning`.
- `README.md` ports table: Customer Defect Trends `:4320`.
- `docs/handoffs/2026-09-04-customer-defect-trends.md` refresh after the stage (handoff skill).
- Playwright: fixture index with synthetic names (`Acme Fixture Co`, never live names); planted `INC999` must not appear; `/` shows the ranking.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Parse + ranking + membership + index isolation | `npx vitest run skills/customer-defect-trends/scripts/test/customer skills/customer-defect-trends/scripts/test/http/issueDetail.test.mjs skills/customer-defect-trends/scripts/test/export` | Exit 0. Parse splits `"Acme Fixture Co, Beta Fixture\nhttps://microstrategy.service-now.com/INC999"` into `["Acme Fixture Co","Beta Fixture"]` with `hasServiceNowCase: true` and no `INC` in display names. Multi-label: one key counted on two customer bars. Standing ranking bar sum may exceed N. Customer-bar membership = keys whose index list includes that name. `records/<KEY>.json` has no `customers` field after refresh. Export has no names, no `INC`, no `customfield_10355`, no `hasServiceNowCase`. Missing index → ranking `bars: []` + `index-missing`; Jira spy on serve is 0. |
| A2 | Playwright standing ranking + drawer | `PLAYWRIGHT_JSON_OUTPUT_FILE=output/playwright/customer-defect-trends/s5/results.json npx playwright test skills/customer-defect-trends/scripts/test/browser/customer-defect-trends.spec.mjs --project=chromium --reporter=json --output=output/playwright/customer-defect-trends/s5` | Exit 0. `/` shows a Customer ranking with fixture names; `INC999` is absent. Click a customer bar → Bucket list of that customer’s keys, no names column. Click a Release volume bar → Keys view has no names column; Customers view shows names for **that bucket only**. Issue detail shows stripped text + `hasServiceNowCase`. |
| A3 | README port row | `rg -n "4320" README.md \| head` | At least one line names Customer Defect Trends and `:4320` as not `:4319`. |
| A4 | Spec amendment is explicit | `rg -n "Customer ranking" .scratch/customer-defect-trends/spec.md CONTEXT.md` | Both files mention **Customer ranking**. Spec still forbids names on the Trends record and forbids a page-level customer filter. |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Standing Customer ranking | Playwright screenshot of `/` at 1440px with the fixture index | Customer ranking visible without a click; names legible; no ServiceNow ids; split control still Escalated/Regression only | `output/playwright/customer-defect-trends/s5/customer-ranking.png` |
| E2 | Customer breakdown in the drawer | Playwright: click a Release volume bar, switch to Customers, 1440px | Ranked customer rows for **that bucket only** (not the whole 936); ids stripped; Keys toggle still has no names column | `output/playwright/customer-defect-trends/s5/customer-breakdown.png` |
| E3 | Issue detail live fields | Playwright screenshot of a key | Stripped customers text; `hasServiceNowCase` yes/no; Jira link; gist only if accepted | `output/playwright/customer-defect-trends/s5/issue-detail.png` |
| E4 | README / SKILL verbs | Open `skills/customer-defect-trends/SKILL.md` and the README ports table | Verbs `refresh`, `project`, `serve`, `draft-overlays`, `export-test-planning` documented; warning not to use `:4319` | `output/verification/customer-defect-trends/s5/docs.md` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Standing Customer ranking on `/` with names | A1, A2, A4, E1 |
| Drawer Customer breakdown of the clicked mark | A2, E2 |
| Parse strips ServiceNow ids; multi-label; no names on Trends record or export | A1 |
| Missing index does not Jira-fetch from the drawer | A1 |
| Issue detail live Affected Customers with ids stripped | A1, A2, E3 |
| `hasServiceNowCase` on detail only, never on the record or Bucket list | A1, A2 |
| Test-planning export is sanitized | A1 |
| README distinguishes `:4320` from CDT `:4319` | A3, E4 |

---

## Implementation notes (non-stage)

**TDD + implementer.** For each stage: parent claims the stage branch, spawns `implementer` with the stage’s files + A-rows as the contract, does not write production code in the parent. Child writes failing tests first.

**First-to-Done changelog cost.** Stage 1 adapter must accept a stub. Live operator `refresh` after S1 may take minutes on 847 Done keys the first time; subsequent refreshes skip keys that already have `firstToDoneAt`. Do not add concurrency > 4 without a test (CDT hydrate uses 4).

**Fixture hygiene.** Research 02 names/counts are public in-repo. Do not copy live issue keys with customer text into fixtures. Synthetic keys `BCFR-S001`… are fine (prototype already used that shape).

**Manager-ready** is not a stage. After S4, an operator overlay-accepts Attention set then continues until unlabeled < 50% on all three. The page is already serving.

**Telemetry.** After skill invocations, fire `qa-skills-telemetry` per Claude.md; never block.

---

## Follow-up (not this plan)

These are the expensive/optional customer asks. v1 does not need them to show names on the dashboard.

| Item | Why it is not v1 |
|---|---|
| Persist customer names on the Trends record | Small code, medium spec reversal (ticket 09). Does not unlock any chart `live/customer-index.json` does not already feed. Do it later only if another consumer must join names without that index. |
| Page-level customer filter (every chart recomputes for one customer) | New control on `/`, every projection path grows a membership cut, Escalated/Regression split still has to compose with it. Ranking + click-through is the v1 aggregation. |
| Customer-name registry / fuzzy merge of spelling variants | Affected Customers is a textarea, not a picker. v1 is exact case-folded strings. |
