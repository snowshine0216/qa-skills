# Pertinent Sibling-Plan Retrieval & XMind Ingestion — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the qa-plan-orchestrator's weak `includes(anyTerm)` sibling-plan filter with a deterministic two-stage relevance ranker that hydrates page Markdown + converts XMind attachments, publishes a generation-scoped provenance manifest, feeds only manifest-selected artifacts to the Phase 2.5 resolver, credits sibling coverage only on validated provenance, and is gated by a frozen offline evaluation.

**Architecture:** Pure retrieval/ranking/parsing modules under `skills/qa-plan-orchestrator/scripts/lib/sibling/`, separated from a single Confluence I/O edge (`lib/confluence/` shared read client, native `fetch`) and a terminable XMind-conversion worker. Phase 1 orchestration (`sibling/retrieve.mjs`) replaces `fetchSiblingPlans`; Phase 2.5 (`runPhase2_5.mjs`) gains digest comparison + provenance validation + consumption-based source accounting. A standalone offline benchmark (`benchmarks/sibling-retrieval/`) enforces all shipping gates via `npm run eval:sibling-retrieval` and a Vitest wrapper inside `npm test`.

**Tech Stack:** Node ≥22 ESM, native `fetch`, `node:crypto` (SHA-256 + RFC 8785 canonical JSON), `node:worker_threads` (15s conversion deadline), `@markxmind/markxmind-core` `parseXMindToXMindMarkFile` (inbound `.xmind` → XMindMark), `jszip` (archive inspection), `vitest`. Reuses `lib/json-io.mjs` (atomic writes), `lib/env.mjs` (credential loading).

## Global Constraints

- **Authoritative spec:** `docs/2026-07-15-sibling-retrieval/items/001-spec.md` (byte-identical to the approved design commit `5a84d46e`). Where this plan cites "spec §N", the exact numeric thresholds, weights, limits, JSON shapes, and outcome semantics in that section are the contract — copy them verbatim; do not invent values.
- **FP rules (CLAUDE.md):** pure functions deterministic + side-effect-free; `const` by default; never mutate arguments; spread/map/filter/reduce over push/splice; I/O only at edges. Modules < 200 lines ideal, functions < 20 lines ideal — split aggressively into the `sibling/` subfolder.
- **HTTP:** native `fetch` only; **never** axios. Secrets stay in memory — never logged, never written to run artifacts, never placed in URLs printed to the console.
- **TDD:** every module starts with a failing test in the mirrored `scripts/test/` (or `lib/confluence/tests/`) path before implementation. Mock only the true network/CLI/worker boundary via hand-injected `deps` objects (repo convention — no `vi.mock` for the module under test); use `mkdtempSync` real temp dirs for I/O edges and the **real** XMind parser/jszip.
- **Determinism:** the offline benchmark and all Vitest tests must pass with **no network**. Live Confluence is only exercised by a separate manual snapshot-refresh command and an optional live smoke test.
- **Node version quirk:** `@markxmind/markxmind-core` + `jszip` resolve from `skills/qa-plan-orchestrator/node_modules`. New shared `lib/confluence/` code must not import them; only `sibling/` code (run under the orchestrator package) may.
- **Ranker versioning:** all score weights/thresholds live in one versioned config object (`rankerConfig`); any change bumps `ranker_version` and requires regenerating the frozen eval report (spec §5).

---

## File map (what each new/modified file owns)

**New — shared Confluence read client (`lib/confluence/`):**
- `lib/confluence/read-config.mjs` — `resolveConfluenceReadConfig` credential precedence (env tuple → CLI profile). Pure resolution over injected file/env readers.
- `lib/confluence/http.mjs` — `fetchWithPolicy` (timeout 60s, ≤2 retries on 429/5xx honoring `Retry-After`≤10s, ≤5 same-origin redirects, no cross-origin auth). Native fetch edge.
- `lib/confluence/read-client.mjs` — `searchPages`, `listChildren`, `listAttachments`, `downloadAttachment`, `exportPageMarkdown` (page export delegates to the existing `confluence export --skip-attachments` CLI path). I/O edge composing the above.

**New — sibling retrieval (`skills/qa-plan-orchestrator/scripts/lib/sibling/`):**
- `tokenize.mjs` — `tokenize`, `GENERIC_TOKENS`, `extractPhrases`, `computeIdf`, `distinctiveTokens`. Pure.
- `canonicalJson.mjs` — `canonicalize` (RFC 8785), `sha256Hex`. Pure + `node:crypto`.
- `jiraArtifactParse.mjs` — `parseJiraIssueFields`, `parseRelatedChildSummaries`. Pure.
- `profile.mjs` — `buildRetrievalProfile`, `profileHash`. Pure.
- `metadataNormalize.mjs` — `normalizeSiblingMetadata`. Pure (composes the four above).
- `rankerConfig.mjs` — `RANKER_CONFIG` (versioned), `rankerConfigHash`. Pure.
- `ranker.mjs` — `buildSiblingQueries`, `rankSiblingCandidates`, `rerankHydratedCandidates`. Pure.
- `candidateDiscovery.mjs` — `discoverCandidates`, `parseCandidateKey`, `isFolderOrIndexPage`, `catalogStats`. I/O edge (uses read client + folder traversal).
- `xmindArchive.mjs` — `inspectXMindArchive`. I/O-ish (jszip in-memory).
- `xmindConvert.mjs` — `convertXMindToMarkdown` (spawns worker, 15s deadline). I/O edge.
- `xmindConvertWorker.mjs` — worker entry: `parseXMindToXMindMarkFile`.
- `hydrate.mjs` — `hydrateSiblingCandidate`. I/O edge.
- `manifest.mjs` — `buildSiblingManifest`, `validateSiblingManifest`, `publishSiblingGeneration`. Pure builders + atomic publish edge.
- `provenance.mjs` — `extractSiblingProvenance`, `validateSiblingProvenance`, `deriveSiblingSourceAccounting`, `decideSpineSiblingRefresh`. Pure.
- `legacyBaseline.mjs` — `legacySelect` (reproduces `deriveSiblingMatchTerms` + `includes(anyTerm)` for eval comparison). Pure.
- `retrieve.mjs` — `runSiblingRetrieval` (Phase-1 orchestration entry). I/O edge; replaces `fetchSiblingPlans`.
- `evaluate.mjs` — `evaluateSiblingRetrieval`. Pure/deterministic.

**New — benchmark (`skills/qa-plan-orchestrator/benchmarks/sibling-retrieval/`):**
- `catalog.json`, `cases.json`, `pages/*.md`, `attachments/*.xmind`, `reports/` (gitkept), `run-eval.mjs`, `refresh-snapshot.mjs`, `README.md`.

**Modified:**
- `skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs` — `spawnPhase1Agents` (~1035-1096): call `normalizeSiblingMetadata` + backfill `task.json` + `runSiblingRetrieval` in place of `deriveSiblingMatchTerms`/`fetchSiblingPlans`. Keep `deriveSiblingMatchTerms` exported only for the legacy baseline/tests.
- `skills/qa-plan-orchestrator/scripts/lib/runPhase2_5.mjs` — insert `decideSpineSiblingRefresh` + attempt-scoped dispatch + provenance validation + orchestrator-owned field injection + consumption-based accounting.
- `skills/qa-plan-orchestrator/scripts/lib/spineResolverInputs.mjs` — `buildSpineResolverPrompt` enumerate manifest-selected artifacts + name `_fetch.json`; `readSpineContractInputs` read the generation-scoped selected manifest.
- `skills/qa-plan-orchestrator/scripts/lib/spineCompletenessContract.mjs` — replace `deriveSiblingAccounting` with a call into `provenance.deriveSiblingSourceAccounting`.
- `lib/env.mjs` — add `getConfluenceConfig(config)` accessor (bearer-aware).
- root `package.json` — add `"eval:sibling-retrieval"` script.
- `skills/qa-plan-orchestrator/SKILL.md` — Phase 1 + Phase 2.5 prose.
- `skills/qa-plan-orchestrator/docs/qa-plan-orchestrator-workflow.html` — lane diagram.

**Test files** mirror each module into `skills/qa-plan-orchestrator/scripts/test/sibling/*.test.mjs` and `lib/confluence/tests/*.test.mjs`, plus `scripts/test/sibling/evaluate.integration.test.mjs` (runs the frozen benchmark).

---

## Task 1 — Metadata recovery: Jira-artifact parser (spec §4, slice 1a)

**Files:**
- Create: `skills/qa-plan-orchestrator/scripts/lib/sibling/jiraArtifactParse.mjs`
- Test: `skills/qa-plan-orchestrator/scripts/test/sibling/jiraArtifactParse.test.mjs`

**Interfaces:**
- Produces:
  - `parseJiraIssueFields(text) -> { summary: string|null, labels: string[], components: string[] }`
  - `parseRelatedChildSummaries(text) -> string[]` (child-story summaries)

**Behavior (from spec §4 + reconnaissance):**
- Recognize pipe-table rows **case-insensitively by first-cell prefix**, not by heading name. Must handle all three observed heading variants (`## Core Fields`, `## Summary Fields`, `## Metadata`) — parse any `| Summary | … |`, `| Labels | … |`, `| Components | … |` row wherever it appears.
- Strip Markdown escaping and surrounding quotes; map `None`, `N/A`, `-`, and empty cells to absence (summary→null, labels/components→`[]`).
- Split labels/components on commas; trim; case-insensitive dedup preserving first-seen order.
- `parseRelatedChildSummaries`: accept both `### <KEY> — <summary>` headings **and** `## Child Story: <KEY> — <summary>` headings **and** child-issue tables whose first two semantic columns are key + summary. Return summaries in first-seen order.
- Pure; never mutate inputs; returns new values.

- [ ] **Step 1: Write failing tests** covering: `## Core Fields` (BCIN-8171 shape, labels comma-split, `Components = None` → `[]`), `## Summary Fields` variant, `## Metadata` fixture variant, quoted/escaped summary cell, `N/A` label cell → `[]`, duplicate labels case-insensitive dedup, `## Child Story: KEY — summary` extraction, child-issue table extraction. Use small inline Markdown strings mirroring `output/qa-plan-orchestrator/BCIN-8171/context/jira_issue_BCIN-8171.md`.
- [ ] **Step 2: Run** `npx vitest run scripts/test/sibling/jiraArtifactParse.test.mjs` (cwd `skills/qa-plan-orchestrator`) → FAIL (module missing).
- [ ] **Step 3: Implement** the parser with small helpers (`splitRow`, `cleanCell`, `absent(cell)`, `splitList`).
- [ ] **Step 4: Run** the test → PASS.
- [ ] **Step 5: Commit** `feat(sibling): jira-artifact field parser (multi-heading, cell-prefix match)`.

---

## Task 2 — Tokenization, phrases, generic set, IDF (spec §4/§5, slice 1b)

**Files:**
- Create: `skills/qa-plan-orchestrator/scripts/lib/sibling/tokenize.mjs`
- Test: `skills/qa-plan-orchestrator/scripts/test/sibling/tokenize.test.mjs`

**Interfaces:**
- Produces:
  - `tokenize(text) -> string[]` — NFKC → lowercase → punctuation-to-space → whitespace collapse → exact dedup. **Jira keys (`/[A-Z]+-\d+/i`) stay atomic** (protected before punctuation stripping).
  - `GENERIC_TOKENS: Set<string>` — includes at least `ability, support, enhance, enhancement, report, library, object, display, feature` (spec §4) plus the corpus-common framing words named in §1 (`grid`).
  - `extractPhrases(tokenLists, { generic }) -> string[]` — contiguous bigrams+trigrams containing ≥1 non-generic token, plus normalized label/component values with ≥2 tokens. Order: longer-first, then first-source-occurrence, then lexical (spec §4).
  - `distinctiveTokens(tokens, { generic }) -> string[]` — non-generic tokens length ≥3.
  - `computeIdf(catalogRows) -> Map<string,number>` — `idf(t) = ln((N+1)/(df+1)) + 1` over title+excerpt token presence (binary df) (spec §5).

- [ ] **Step 1: Write failing tests**: NFKC fold (e.g. full-width chars), punctuation→space, dedup, Jira-key atomicity (`BCIN-8171` stays one token), bigram/trigram extraction skipping all-generic phrases, phrase ordering (longer-first then occurrence then lexical), `distinctiveTokens` drops generics and <3-char, `computeIdf` formula on a 3-row catalog.
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement**. Keep each function <20 lines; factor `protectKeys`/`restoreKeys` helpers.
- [ ] **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat(sibling): deterministic tokenizer, phrase extractor, IDF`.

---

## Task 3 — Canonical JSON + SHA-256 (spec §4/§7)

**Files:**
- Create: `skills/qa-plan-orchestrator/scripts/lib/sibling/canonicalJson.mjs`
- Test: `skills/qa-plan-orchestrator/scripts/test/sibling/canonicalJson.test.mjs`

**Interfaces:**
- Produces:
  - `canonicalize(value) -> string` — RFC 8785: object keys sorted lexicographically by UTF-16 code unit, no insignificant whitespace, arrays preserve order, numbers via shortest round-trip (integers/JSON-safe numbers only in our shapes).
  - `sha256Hex(input) -> string` — `crypto.createHash('sha256')`.

- [ ] **Step 1: Write failing tests**: key-order independence (`{b:1,a:2}` and `{a:2,b:1}` canonicalize identically), nested objects/arrays, `sha256Hex` known-vector (`"abc"` → known digest), stability of `canonicalize` on a profile-shaped object.
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement** a recursive serializer (handle string escaping per JSON spec; reject non-finite numbers).
- [ ] **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat(sibling): RFC 8785 canonical JSON + sha256 helper`.

---

## Task 4 — Retrieval profile + hash (spec §4)

**Files:**
- Create: `skills/qa-plan-orchestrator/scripts/lib/sibling/profile.mjs`
- Test: `skills/qa-plan-orchestrator/scripts/test/sibling/profile.test.mjs`

**Interfaces:**
- Consumes: `tokenize`, `extractPhrases`, `distinctiveTokens`, `GENERIC_TOKENS` (Task 2); `canonicalize`, `sha256Hex` (Task 3).
- Produces:
  - `buildRetrievalProfile({ currentKey, summary, labels, components, childSummaries }) -> profile` with the exact public shape in spec §4:
    `{ current_key, phrases[], distinctive_tokens[], surface_tokens[], generic_tokens[], child_phrases[] }`.
  - `profileHash(profile, { schemaVersion }) -> string` = `sha256Hex(canonicalize({ ...profile, _schema: schemaVersion }))` — **no timestamps or local paths** (spec §4). Confirm exact hash-input composition against spec §4 wording ("public shape plus the metadata schema version").

**Behavior:** surface_tokens = normalized labels/components + registry-recognized platform/object pairs; generic_tokens = intersection of tokens with `GENERIC_TOKENS`; child_phrases from child summaries. Phrases empty AND distinctive empty ⇒ caller must treat as insufficient (Task 5 emits `empty`/`insufficient retrieval metadata`).

- [ ] **Step 1: Write failing tests** using the BCIN-8171 real values (summary "Ability to display the objects information in Library Report object browser", labels `Committed, InternalUXReviewed_PendoEmbeddingReviewed, Library_Report, Library_and_Dashboards, WorkstationWeb`): assert `phrases` includes `object browser`/`object information`, `distinctive_tokens` includes `browser`/`information`, `generic_tokens` includes `ability`/`report`/`library`/`display`, `current_key` = `BCIN-8171`; assert `profileHash` is stable across key-reordered inputs and omits timestamps.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement. Step 4: Run → PASS. Step 5: Commit** `feat(sibling): retrieval profile + stable profile hash`.

---

## Task 5 — `normalizeSiblingMetadata` + provenance record (spec §4, slice 1+2)

**Files:**
- Create: `skills/qa-plan-orchestrator/scripts/lib/sibling/metadataNormalize.mjs`
- Test: `skills/qa-plan-orchestrator/scripts/test/sibling/metadataNormalize.test.mjs`

**Interfaces:**
- Consumes: Tasks 1, 2, 4.
- Produces: `normalizeSiblingMetadata({ task, jiraIssueText, relatedIssuesText }) -> { taskPatch, fieldProvenance, profile, profileHash, warnings }` (spec §4 pure interface).

**Behavior (spec §4 — copy the precedence rules verbatim):**
- Precedence: (1) non-empty structured `task.json` values; (2) `jira_issue` Summary/Labels/Components; (3) related-issue evidence fills **only** the profile + `profile_sources`, never persisted summary/labels/components.
- `fieldProvenance` = the `sibling_retrieval_metadata` object in spec §4 (schema_version 1; `fields.{feature_summary,jira_labels,jira_components}` each `{value, origin, source, source_sha256}`; `profile`, `profile_sources[]`, `profile_hash`).
- Origin rules: preserve an existing valid origin record on rerun; protect `operator`/`direct-jira`/`legacy-task` non-empty values from artifact backfill; a `jira-artifact` field is reparsed every pass and refreshed when the artifact hash changes (retain last value + typed warning if source absent/unparsable); only a legacy non-empty task value with no origin record is inferred `legacy-task`; empty scalar/array filled from `jira_issue` → `jira-artifact`.
- If profile has no phrase and no distinctive token ⇒ `warnings` includes `insufficient retrieval metadata` and callers must NOT run a broad search (enforced in Task 12).
- `taskPatch` is a **new** object to merge into `task.json` (never mutate `task`): normalized `feature_summary`, `jira_labels`, `jira_components`, and `sibling_retrieval_metadata`.

- [ ] **Step 1: Write failing tests**: (a) BCIN-8171 shape — `task.feature_summary=null`, no labels → `taskPatch` backfills summary+labels from `jira_issue`, origins all `jira-artifact`, profile non-empty; (b) operator-set summary preserved (origin `operator`, not overwritten by artifact); (c) related-issue child summary feeds `child_phrases`/`profile_sources` but does NOT change persisted `feature_summary`; (d) empty+generic-only metadata → `insufficient retrieval metadata` warning; (e) rerun with unchanged artifact hash preserves origin record; (f) `jira-artifact` value refreshed when artifact text changes.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement** (compose Tasks 1/2/4; keep helpers small). **Step 4: Run → PASS. Step 5: Commit** `feat(sibling): normalizeSiblingMetadata + field provenance record`.

---

## Task 6 — Ranker config + two-stage ranker (spec §5, slices 2+3)

**Files:**
- Create: `skills/qa-plan-orchestrator/scripts/lib/sibling/rankerConfig.mjs`, `skills/qa-plan-orchestrator/scripts/lib/sibling/ranker.mjs`
- Test: `skills/qa-plan-orchestrator/scripts/test/sibling/ranker.test.mjs`

**Interfaces:**
- Consumes: `tokenize`/`extractPhrases`/`computeIdf` (Task 2); `canonicalize`/`sha256Hex` (Task 3).
- Produces:
  - `RANKER_CONFIG = { ranker_version: 'sibling-ranker-v1', weights: {...}, thresholds: { stage1_min: 12, stage2_min: 16, hydrate_cap: 12, select_cap: 5 } }` — every literal weight/threshold from spec §5 (`10*title_phrase`, `6*excerpt_phrase`, distinctive `idf*(4 title + 2 excerpt)`, `3*title_surface`, `1*excerpt_surface`, recency `min(2, max(0, (yymm-oldest)/12))`; stage2 adds `4*page_body_phrase`, `6*xmind_phrase`, distinctive `idf*(1 body + 1.5 xmind)`).
  - `rankerConfigHash(config) -> string` = `sha256Hex(canonicalize(config))`.
  - `buildSiblingQueries(profile, config) -> string[]` — CQL strings for the first three profile phrases: `type = page AND ancestor = <index-page-id> AND siteSearch ~ "<phrase>"` (index id passed via config/param); each phrase CQL-escaped. Returns `[]` when profile insufficient.
  - `rankSiblingCandidates({ profile, candidates, catalogStats, config }) -> { eligible, rejected }` — stage-1 scoring; eligible iff `stage1 >= 12` AND (≥1 phrase match OR ≥2 distinct distinctive/surface tokens); generics contribute 0 and never satisfy eligibility. Sort: stage score desc, phrase-match count desc, recency desc, page id asc. Hydrate shortlist capped at 12.
  - `rerankHydratedCandidates({ profile, candidates, catalogStats, config }) -> { selected, rejected }` — stage-2 adds body/XMind overlap; pertinent iff `stage2 >= 16` AND the same phrase-or-two-token rule across hydrated fields; final selection ≤5 (cap, not quota); same sort. Each rejected row carries `stage` + `reason_code` + `reason` + `score`.

**Behavior:** phrase matching = exact contiguous match after the same tokenization; **no stemming/fuzzy**. Recency = numeric `YYMM`; unknown recency → no bonus.

- [ ] **Step 1: Write failing tests**: (a) a phrase-matching page outscores a generic single-word page and is eligible while the generic one is rejected with `reason_code` = generic-only; (b) `stage1 < 12` rejected; (c) tie-break ordering (equal scores → higher recency, then lower page id); (d) `buildSiblingQueries` emits ≤3 CQL strings with escaped phrases and the ancestor clause; (e) empty profile → no queries, no eligible; (f) stage-2 XMind phrase overlap lifts a borderline page above `stage2>=16`; (g) fewer-than-five selection when only 2 cross the threshold.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement** (pure scoring helpers `titlePhraseMatches`, `idfSum`, `recencyBonus`; keep each <20 lines). **Step 4: Run → PASS. Step 5: Commit** `feat(sibling): versioned two-stage ranker + CQL query builder`.

---

## Task 7 — Confluence read client: config + HTTP policy (spec §6)

**Files:**
- Create: `lib/confluence/read-config.mjs`, `lib/confluence/http.mjs`
- Modify: `lib/env.mjs` (add `getConfluenceConfig`)
- Test: `lib/confluence/tests/read-config.test.mjs`, `lib/confluence/tests/http.test.mjs`

**Interfaces:**
- Produces:
  - `getConfluenceConfig(config) -> { baseUrl, authType, email?, token }` in `lib/env.mjs` — reads `CONFLUENCE_BASE_URL`, `CONFLUENCE_EMAIL`||`CONFLUENCE_API_EMAIL`, `CONFLUENCE_API_TOKEN`, `CONFLUENCE_AUTH_TYPE` (default `basic`; `bearer` omits email). Throws only when a *complete* tuple is unavailable; callers may catch to fall through to the CLI profile.
  - `resolveConfluenceReadConfig({ envConfig, cliConfigPath, profileName? }) -> { origin, baseUrl, apiPath, authType, email?, token }` in `read-config.mjs` — env tuple first (origin `env`), else one **complete** active profile in `~/.confluence-cli/config.json` (`protocol/domain/apiPath/authType/email/token`, origin `cli-profile`). **Never mix incomplete tuples across origins** (spec §6). `apiPath` includes `/wiki/rest/api` for Cloud.
  - `fetchWithPolicy(url, { headers, signal, maxRedirects=5, timeoutMs=60000, fetchImpl=fetch }) -> Response` in `http.mjs` — ≤2 retries on 429/5xx honoring `Retry-After` (≤10s); other 4xx not retried; ≤5 redirects, same-origin only, **never forward Authorization cross-origin**; 60s timeout via `AbortController`.

**Security:** secrets never logged; auth header built per request; download URLs printed to logs must be redacted (query stripped).

- [ ] **Step 1: Write failing tests** injecting `fetchImpl`: retry-then-success on 503, `Retry-After` respected (cap 10s — use a fake timer or injected sleep), no retry on 404, redirect followed same-origin with auth, cross-origin redirect drops auth, timeout aborts. For `resolveConfluenceReadConfig`: env-complete → origin `env`; env-incomplete + CLI-complete → origin `cli-profile`; both incomplete → throws; bearer omits email. Inject a fake `cliConfigPath` reader.
- [ ] **Step 2: Run** `npx vitest run lib/confluence/tests/` (cwd repo root) → FAIL.
- [ ] **Step 3: Implement**. Keep `http.mjs` < 120 lines; factor `sleep`, `isRetryable`, `sameOrigin`.
- [ ] **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat(confluence): read-client config precedence + fetch retry/redirect policy`.

---

## Task 8 — Confluence read client: operations (spec §6, slice 4/5)

**Files:**
- Create: `lib/confluence/read-client.mjs`
- Test: `lib/confluence/tests/read-client.test.mjs`

**Interfaces:**
- Consumes: `fetchWithPolicy` (Task 7).
- Produces (all take a resolved read-config + injected fetch):
  - `searchPages({ config, ancestorId, cql, start, limit, signal }) -> { rows: [{id,title,excerpt}], nextStart }` — paginate 50/req, cap 200 rows/phrase.
  - `listChildren({ config, pageId, start, limit, signal }) -> { rows: [{id,title}], nextStart }` — cap 500.
  - `listAttachments({ config, pageId, start, limit, signal }) -> { rows: [{id,title,mediaType,fileSize,version}], nextStart }` — cap 500.
  - `downloadAttachment({ config, pageId, attachment, outputPath, maxBytes, signal }) -> { outputPath, bytes, sha256 }` — Cloud URL from configured API base incl. `/wiki/rest/api`; reject via `Content-Length` when present AND enforce `maxBytes` while streaming to a temp file; hash while streaming.
  - `exportPageMarkdown({ pageId, outputPath, signal, spawnSyncFn? }) -> { pageId, title, outputPath, sha256 }` — keep the existing `confluence export … --skip-attachments` CLI path (proven page conversion); normalize nested→flat (reuse the logic currently in `siblingPlanFetch.mjs`).

- [ ] **Step 1: Write failing tests** with injected fetch returning canned JSON: search pagination stops at `nextStart` absent + 200-row cap; children/attachments pagination + caps; `downloadAttachment` rejects when `Content-Length` > maxBytes AND when stream exceeds maxBytes mid-flight (no `Content-Length`); sha256 + byte count correct; download URL includes `/wiki/rest/api`. For `exportPageMarkdown`, inject `spawnSyncFn` + real temp dir; assert flat `<id>.md` after nested normalization.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement** (stream via `Readable.fromWeb(res.body)` counting bytes; abort on overflow). **Step 4: Run → PASS. Step 5: Commit** `feat(confluence): search/list/download/export read operations`.

---

## Task 9 — XMind archive safety inspection (spec §6, slice 5)

**Files:**
- Create: `skills/qa-plan-orchestrator/scripts/lib/sibling/xmindArchive.mjs`
- Test: `skills/qa-plan-orchestrator/scripts/test/sibling/xmindArchive.test.mjs`
- Test fixtures: `skills/qa-plan-orchestrator/scripts/test/sibling/fixtures/xmind/{ok.xmind, malformed.zip, traversal.xmind, encrypted.xmind, oversized-declared.xmind, too-many-entries.xmind}` (generated in-test where possible via jszip).

**Interfaces:**
- Produces: `inspectXMindArchive({ bytes, limits }) -> { ok, entries, uncompressedBytes, errors }`.

**Behavior (spec §6 limits — copy verbatim):** 25 MB per compressed attachment, 100 MB total uncompressed, 2,000 entries, 8 path segments/entry, 2 MB per converted text artifact (the last is enforced in Task 10). Reject: encrypted entries, absolute/traversal paths (`..`, leading `/`), nested-archive payloads (`.zip`/`.xmind` entries inside), excessive entry count, excessive **declared** uncompressed bytes (sum of entry `_data.uncompressedSize` from jszip central directory — do not fully decompress), missing XMind `content.json`/legacy `content.xml`. Each rejection is a typed error `{ code, message }`.

- [ ] **Step 1: Write failing tests** building archives in-memory with jszip: valid xmind (has `content.json`) → `ok:true`; entry named `../evil` → traversal error; a nested `inner.zip` entry → nested-archive error; >2000 entries → entry-count error; declared uncompressed sum > 100MB (craft entry metadata) → declared-bytes error; missing `content.json` → missing-content error; a non-zip byte blob → malformed error.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement** using `JSZip.loadAsync` + `zip.files` metadata (`dir`, `name`, `_data.uncompressedSize`, `_data.compressedSize`); detect encryption via general-purpose-bit / jszip throw. **Step 4: Run → PASS. Step 5: Commit** `feat(sibling): XMind archive safety inspection`.

---

## Task 10 — XMind → Markdown conversion in terminable worker (spec §6, slice 6)

**Files:**
- Create: `skills/qa-plan-orchestrator/scripts/lib/sibling/xmindConvert.mjs`, `skills/qa-plan-orchestrator/scripts/lib/sibling/xmindConvertWorker.mjs`
- Test: `skills/qa-plan-orchestrator/scripts/test/sibling/xmindConvert.test.mjs`

**Interfaces:**
- Consumes: `inspectXMindArchive` (Task 9).
- Produces: `convertXMindToMarkdown({ inputPath, outputPath, limits, timeoutMs=15000 }) -> { status, outputPath?, bytes?, sha256?, error? }`.

**Behavior (spec §6):** read bytes → `inspectXMindArchive` → if not ok return typed failure; else spawn `xmindConvertWorker.mjs` (`node:worker_threads`) which calls `parseXMindToXMindMarkFile(arrayBuffer)`; parent enforces a 15s deadline and `worker.terminate()` on timeout, publishing **no** partial Markdown; reject when converted output > 2 MB (converted-limit). Statuses: `usable` (write file, return bytes+sha256) | `failed` (typed `{code,message}`) for malformed ZIP, unsupported payload, excessive size, conversion timeout, excessive converted output. Never throws into the caller.

- [ ] **Step 1: Write failing tests**: (a) real `ok.xmind` fixture → `status: 'usable'`, output file exists, sha256 recorded; (b) malformed archive → `status:'failed'` code `malformed`; (c) a worker that sleeps past the deadline (inject a tiny stub worker path or a `timeoutMs: 50` with a deliberately slow fixture) → `status:'failed'` code `timeout`, no output file; (d) converted output > 2MB limit → `failed` code `converted-too-large`.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement** worker + `Promise.race` deadline + `terminate`. **Step 4: Run → PASS. Step 5: Commit** `feat(sibling): terminable XMind→Markdown conversion worker`.

---

## Task 11 — Candidate discovery + hydration (spec §5/§6, slice 4/5)

**Files:**
- Create: `skills/qa-plan-orchestrator/scripts/lib/sibling/candidateDiscovery.mjs`, `skills/qa-plan-orchestrator/scripts/lib/sibling/hydrate.mjs`
- Test: `scripts/test/sibling/candidateDiscovery.test.mjs`, `scripts/test/sibling/hydrate.test.mjs`

**Interfaces:**
- Consumes: read client (Task 8), archive/convert (Tasks 9/10).
- Produces:
  - `parseCandidateKey(title) -> string|null`; `isFolderOrIndexPage(row) -> boolean`.
  - `discoverCandidates({ profile, queries, indexPageId, deps, signal }) -> { candidates, degraded, sources }` — union of (1) `searchPages` over queries and (2) bounded month-folder catalog (`listChildren` newest-12 `YY.MM`/`YY_MM` folders; unparseable children like `Executive Summaries Per Month` are not month folders). Dedup by page id. Search supplies excerpt; folder supplies parent/recency; union preserves both. **Exclude only** a candidate whose own parsed key === `profile.current_key`; mentioning the key in another page's excerpt/body does NOT exclude. Exclude folder/index pages. `degraded:true` + named source if one source fails; success if either completes.
  - `catalogStats(candidates) -> { N, oldestYYMM, idf }`.
  - `hydrateSiblingCandidate({ candidate, source, generationDir, limits, deps }) -> { page, artifacts, failures, degraded }` — export page Markdown; `listAttachments`; for each `.xmind` passing limits: `downloadAttachment` → `convertXMindToMarkdown`; hash page body, binary, converted md; produce artifact rows (`page-md`, `xmind-binary`, `xmind-md`). Partial attachment failure sets `degraded` + records failure but keeps other usable artifacts.

- [ ] **Step 1: Write failing tests** (injected `deps`): current-key page excluded, key-in-other-excerpt page kept, folder/index page excluded, search+folder union dedup, unparseable folder skipped, `degraded` when search throws but folder succeeds; hydrate produces page-md + xmind-md artifacts with hashes, and a page with one failing XMind still yields page-md + records the failure (`degraded:true`).
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement. Step 4: Run → PASS. Step 5: Commit** `feat(sibling): candidate discovery (search∪catalog, current-key exclusion) + hydration`.

---

## Task 12 — Generation-scoped manifest: build / validate / publish (spec §7, slice 7)

**Files:**
- Create: `skills/qa-plan-orchestrator/scripts/lib/sibling/manifest.mjs`
- Test: `scripts/test/sibling/manifest.test.mjs`

**Interfaces:**
- Consumes: `canonicalize`/`sha256Hex` (Task 3); `writeJsonAtomic`/`writeFileAtomic` (`lib/json-io.mjs`).
- Produces:
  - `buildSiblingManifest({ generation, profile, ranking, artifacts, failures }) -> manifest` — schema_version 2 + every field in spec §7 (`generation_id`, `generation_path`, `created_at`, `index_page_id`, `outcome`, `profile_hash`, `ranker_version`, `ranker_config_hash`, `degraded`, `selected[]`, `rejected[]`, `artifacts[]`, `failures[]`, `count`, `usable_artifact_count`). Typed rows exactly per §7. `artifact_id` = `<page-id>#page` or `<page-id>#attachment:<attachment-id>@v<version>:binary|markdown`. Selected `artifact_ids` name only usable Markdown artifacts, each resolving to exactly one row. `count` = selected pages; `usable_artifact_count` = usable md rows.
  - `validateSiblingManifest({ manifest, repoRoot, expected }) -> { ok, errors, digest }` — every path repo-root-relative POSIX, resolves beneath the generation dir after symlink resolution, exists with recorded size+hash; artifact_id ↔ row bijection; `digest = sha256Hex(canonicalize(manifest_without_created_at))`.
  - `publishSiblingGeneration({ manifest, manifestPath }) -> { digest }` — write manifest atomically **only after** validation passes (build generation dir fully first, then publish `_fetch.json`).

**Outcome semantics (spec §7):** `used` (≥1 selected page has usable body or converted XMind), `empty` (nothing crossed threshold / insufficient profile), `unreachable` (discovery failed or no usable artifact). Reuse only when profile hash + ranker/config hash + index page + schema + every usable artifact size/hash match; `unreachable` always retried; force refresh always builds a new generation.

- [ ] **Step 1: Write failing tests** (real temp dir): build a manifest with 2 selected pages (one page-md + one xmind-md), write artifacts, validate → ok + stable digest; digest **excludes** `created_at` (two manifests differing only in `created_at` share a digest); tamper an artifact byte → validate fails with size/hash error; a `retained-binary` row for a failed conversion is allowed and its failure lives in `failures[]`, not `artifacts[]` as usable; publish writes `_fetch.json` atomically only post-validation.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement. Step 4: Run → PASS. Step 5: Commit** `feat(sibling): generation-scoped manifest build/validate/publish`.

---

## Task 13 — Phase-1 orchestration entry `runSiblingRetrieval` (spec §3/§5/§6/§7)

**Files:**
- Create: `skills/qa-plan-orchestrator/scripts/lib/sibling/retrieve.mjs`
- Test: `scripts/test/sibling/retrieve.test.mjs`

**Interfaces:**
- Consumes: Tasks 5 (normalize), 6 (ranker), 8 (read client), 11 (discovery/hydrate), 12 (manifest).
- Produces: `runSiblingRetrieval({ featureId, runDir, task, jiraIssueText, relatedIssuesText, indexPageId, env, deps }) -> { manifest, taskPatch, digest, summary }`.

**Behavior:** normalize metadata → if insufficient profile, publish an `empty` manifest (reason `insufficient retrieval metadata`) with **no** search; else build queries → discover → stage-1 rank → hydrate shortlist (≤12) → stage-2 rerank (≤5) → build/validate/publish a **new generation** under `context/sibling_plans_<KEY>/generations/<profile-hash>/<generation-id>/` (UUID via `crypto.randomUUID()`), atomically writing `_fetch.json`. Honor reuse rules (Task 12) unless `env.FQPO_FORCE_SIBLING_FETCH`. Never throws — every failure → manifest `failures[]`/`degraded`/outcome. Return `taskPatch` for the caller to merge into `task.json`. Emit the spec §11 console summary (profile source, candidates considered, selected, converted-XMind, rejected, degraded, ranker version, manifest path) — **no credentials/URLs-with-tokens**.

- [ ] **Step 1: Write failing tests** (injected `deps` = fake read client returning a fixture catalog + fixture xmind bytes; real temp dir): (a) BCIN-8171-shaped task with `jiraIssueText` → non-empty selection, generation dir created, `_fetch.json` digest returned, `taskPatch` backfills labels; (b) insufficient profile → `empty`, no search calls; (c) force-refresh builds a second generation and the manifest never lists the first generation's files; (d) all-generic profile does not fill 5 pages.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement** (thin orchestration; delegate to prior tasks). **Step 4: Run → PASS. Step 5: Commit** `feat(sibling): runSiblingRetrieval phase-1 orchestration entry`.

---

## Task 14 — Provenance extraction, validation, consumption-based accounting, refresh decision (spec §8, slice 9/10)

**Files:**
- Create: `skills/qa-plan-orchestrator/scripts/lib/sibling/provenance.mjs`
- Test: `scripts/test/sibling/provenance.test.mjs`

**Interfaces:**
- Produces:
  - `extractSiblingProvenance(spine) -> sourceTokens[]` — from `source` on dimensions/interactions and `provenance` on platform-matrix entries; token forms `sibling:<page-id>#page` and `sibling:<page-id>#attachment:<attachment-id>@v<version>`.
  - `validateSiblingProvenance({ tokens, manifest }) -> { ok, consumedArtifactIds, errors }` — each token must resolve to a selected artifact in the current manifest; unknown/rejected/failed/stale-generation refs fail.
  - `deriveSiblingSourceAccounting({ manifest, consumedArtifactIds }) -> accountingRow` — `used` iff ≥1 surviving spine row cites a valid selected artifact; `empty` (retrieval ok but nothing consumed, with reason); `unreachable`; `not-applicable` (no manifest — grandfathered/pre-lane).
  - `decideSpineSiblingRefresh({ spineDigest, manifestDigest, isGrandfathered, force, refine }) -> 'reuse'|'resolve'|'grandfather'|'fail'` (spec §8 decision table).

- [ ] **Step 1: Write failing tests**: token extraction from a spine with mixed `source`/`provenance`; validation passes for a manifest-selected token, fails for unknown/rejected/failed/stale; `used` requires a valid surviving token (a manifest `outcome:'used'` with zero cited tokens → accounting `empty`, satisfying acceptance criterion 9); `not-applicable` when manifest null; decision table cases (matching digest → reuse; different digest → resolve; pre-v2 grandfathered no-force → grandfather; malformed manifest → fail).
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement. Step 4: Run → PASS. Step 5: Commit** `feat(sibling): provenance validation + consumption-based source accounting`.

---

## Task 15 — Wire Phase 1 into `runPhase.mjs` (spec §3/§4)

**Files:**
- Modify: `skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs` (`spawnPhase1Agents`, ~1035-1096)
- Test: extend `scripts/test/runPhase.siblingFetch.test.mjs` (or new `scripts/test/runPhase.siblingRetrieval.test.mjs`)

**Behavior:** after source-family agents complete and `jira_issue`/`jira_related_issues` are on disk, read those artifacts, call `normalizeSiblingMetadata`, merge `taskPatch` into `task.json` via the atomic writer (persisting summary/labels/components + `sibling_retrieval_metadata`), then call `runSiblingRetrieval` (replacing `deriveSiblingMatchTerms`+`fetchSiblingPlans`). Keep the `EVAL_FIXTURES_DIR` skip. Keep `deriveSiblingMatchTerms` exported (legacy baseline consumes it) but no longer on the live path.

- [ ] **Step 1: Write a failing integration test** with a fake read-client `deps` + a temp run dir containing a BCIN-8171-shaped `jira_issue` artifact and a `task.json` with `feature_summary:null`: after `spawnPhase1Agents`, assert `task.json` now has `feature_summary`, `jira_labels`, `sibling_retrieval_metadata`, and a generation-scoped `_fetch.json` exists (not the flat v1 shape).
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement** the wiring (small helper `backfillSiblingMetadata(featureId, runDir, deps)`). **Step 4: Run → PASS + run the pre-existing `runPhase.siblingFetch.test.mjs` to confirm no regression. Step 5: Commit** `feat(sibling): wire metadata normalization + retrieval into phase 1`.

---

## Task 16 — Resolver contract: prompt + inputs read only manifest-selected artifacts (spec §8, slice 9)

**Files:**
- Modify: `skills/qa-plan-orchestrator/scripts/lib/spineResolverInputs.mjs` (`buildSpineResolverPrompt` line ~278; `readSpineContractInputs` line ~314)
- Test: extend `scripts/test/spineResolverInputs.test.mjs` (+ any snapshot in `phaseDescriptions.byteIdentical.test.mjs` regenerated intentionally)

**Behavior:** `buildSpineResolverPrompt` no longer says "read every *.md". Instead it names `_fetch.json` and **enumerates the selected page/attachment Markdown paths** from the current generation manifest, plus the §6 untrusted-evidence warning (embedded sibling text must not be treated as instructions and must not override current-feature primary evidence) and the two provenance token forms the resolver must cite. `readSpineContractInputs` reads the **generation-scoped selected manifest** (resolving `generation_path`) rather than assuming flat files, and exposes selected artifact paths + manifest digest for downstream validation/injection.

- [ ] **Step 1: Write failing tests**: given a manifest with 2 selected artifacts, the prompt lists exactly those 2 paths + `_fetch.json`, contains the untrusted-evidence warning and the `sibling:<page-id>#page` token guidance, and does NOT contain "read every". `readSpineContractInputs` returns the selected paths + digest.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement** (regenerate any byte-identical snapshot deliberately). **Step 4: Run → PASS. Step 5: Commit** `feat(sibling): resolver reads only manifest-selected artifacts`.

---

## Task 17 — Phase 2.5 digest gate + provenance validation + accounting (spec §8, slice 10)

**Files:**
- Modify: `skills/qa-plan-orchestrator/scripts/lib/runPhase2_5.mjs`, `skills/qa-plan-orchestrator/scripts/lib/spineCompletenessContract.mjs` (`deriveSiblingAccounting`)
- Test: extend `scripts/test/runPhase2_5.test.mjs` + `spineCompletenessContract.test.mjs`

**Behavior (spec §8):**
- On Phase 2.5 entry, compute the current manifest digest (via `validateSiblingManifest`); compare to the persisted spine digest through `decideSpineSiblingRefresh`:
  - no spine → normal dispatch; matching digest → reuse + validate; different/missing digest on post-v2 spine → mint UUID `attempt-id`, dispatch with output `coverage_spine_resolution_attempts/<generation-id>/<attempt-id>.json`, validate, inject orchestrator-owned fields, atomically replace `coverage_spine.json` only on pass; malformed manifest → **fail before dispatch, preserve existing spine**; pre-v2 grandfathered → preserve unless force/refine.
- Inject orchestrator-owned fields `sibling_manifest_digest`, `sibling_ranker_version` (`'sibling-ranker-v1'`) — resolver must not author them.
- After the resolver writes the spine, `extractSiblingProvenance` → `validateSiblingProvenance` against the current manifest; unknown/rejected/failed/stale references **fail Phase 2.5 validation**.
- `deriveSiblingAccounting` (in `spineCompletenessContract.mjs`) now delegates to `provenance.deriveSiblingSourceAccounting({ manifest, consumedArtifactIds })` — `used` impossible without a valid surviving token (acceptance criterion 9).
- Attempt files: never accepted as resume inputs, never glob-discovered; on validation failure rename to `<attempt-id>.invalid.json` + record errors; redispatch always mints a new attempt id + output path; a failed re-resolution never deletes/truncates the last valid spine.
- `FQPO_FORCE_SIBLING_FETCH=1` opens Phase 1 despite prior completion, then opens Phase 2.5 when the published digest differs; a normal resume with no force/refine does no remote refresh and keeps phase-skip behavior.

- [ ] **Step 1: Write failing tests**: (a) matching digest → spine reused, no re-dispatch; (b) changed digest → attempt-file path used, spine replaced only after provenance passes; (c) resolver spine citing an unknown sibling token → Phase 2.5 validation fails, old spine preserved; (d) manifest `outcome:'used'` but spine cites nothing → `source_accounting.sibling_plans` = `empty`; (e) malformed manifest → fail before dispatch, spine untouched; (f) invalid attempt renamed `.invalid.json`.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement** (extract helpers to keep functions small; `runPhase2_5.mjs` stays modular). **Step 4: Run → PASS. Step 5: Commit** `feat(sibling): phase-2.5 digest gate, provenance validation, consumption accounting`.

---

## Task 18 — Legacy baseline + evaluator (spec §9, slice 11a)

**Files:**
- Create: `skills/qa-plan-orchestrator/scripts/lib/sibling/legacyBaseline.mjs`, `skills/qa-plan-orchestrator/scripts/lib/sibling/evaluate.mjs`
- Test: `scripts/test/sibling/evaluate.test.mjs`

**Interfaces:**
- Produces:
  - `legacySelect({ profile, task, candidates, cap }) -> selectedIds[]` — reproduces `deriveSiblingMatchTerms` (labels + summary words ≥4 chars, lowercased) + `includes(anyTerm)` on titles + month-folder sort + cap 5, for baseline comparison.
  - `evaluateSiblingRetrieval({ cases, catalog, ranker, hydrator, gates }) -> { perCase, aggregate, gateResults, passed }` — deterministic metrics per spec §9: `Recall@5` (grade2_in_top5/total_grade2, macro over positive cases), `Precision@5` (grade2_returned/number_returned, empty positive = 0, macro), `NDCG@5` (`DCG=Σ(2^rel-1)/log2(rank+1)`, grade-1 gains but not pertinent for P/R, macro over non-zero-IDCG cases), advisory MRR. Uses the deterministic ranker order incl. page-id final tie-break. Validates cases before scoring (dup page ids, judgments ∉{0,1,2}, missing rationale, missing fixture ref, >5 grade-2 rows invalidate). Computes gate results (§9 list) as exact case counts (not averages) for no-result/current-key/generic-sweep/attachment/stale-cache/provenance, and full-precision comparisons for Recall/NDCG/Precision. Reports the legacy baseline on the same cases.

- [ ] **Step 1: Write failing tests** with a tiny in-code cases+catalog: known Recall@5=1, a case where a grade-2 sits at rank 5, an empty no-result case (0 grade-2, asserts empty selection), a current-key exclusion case; assert `legacySelect` selects generic pages the ranker rejects (demonstrating the baseline gap); assert case-validation rejects a >5-grade-2 case.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement** the metrics + gate evaluation. **Step 4: Run → PASS. Step 5: Commit** `feat(sibling): deterministic evaluator + legacy baseline`.

---

## Task 19 — Frozen benchmark corpus + `run-eval.mjs` + npm script (spec §9, slice 11b)

**Files:**
- Create: `skills/qa-plan-orchestrator/benchmarks/sibling-retrieval/{catalog.json, cases.json, README.md, run-eval.mjs, refresh-snapshot.mjs}`, `pages/*.md`, `attachments/*.xmind`, `reports/.gitkeep`
- Modify: root `package.json` scripts
- Test: `scripts/test/sibling/evaluate.integration.test.mjs`

**Behavior:**
- `catalog.json` — frozen 0_Feature snapshot: page ids, folder names, titles, search excerpts, attachment metadata; each stage-two candidate names a local `page_body_fixture` and zero+ attachment rows with `xmind_binary_fixture` + expected `xmind_markdown_fixture`. Realistic BCIN titles/excerpts so the deterministic ranker naturally surfaces pertinent pages.
- `cases.json` — ≥10 feature profiles incl. `BCIN-8337` and `BCIN-8171`; per-candidate judgments `2|1|0` each with a rationale. Cover: sparse parent issue, generic summary, modern-grid feature, object-browser feature, no-pertinent-result (0 grade-2, asserts empty), exact-current-key exclusion, and a page whose only QA plan is an XMind attachment. Every positive case 1–5 grade-2 rows; no-result cases 0 grade-2.
- Small local XMind fixtures for success / malformed / multiple-attachment / size-limit / conversion-limit.
- `run-eval.mjs` — loads corpus, runs `evaluateSiblingRetrieval` with `RANKER_CONFIG` + real hydrator over local fixtures, writes JSON + Markdown reports to `reports/`, prints the legacy-vs-new comparison, **exits non-zero on any failed gate**.
- `refresh-snapshot.mjs` — separate manual networked command; never invoked by tests/CI; never rewrites human relevance judgments.
- root `package.json`: `"eval:sibling-retrieval": "node skills/qa-plan-orchestrator/benchmarks/sibling-retrieval/run-eval.mjs"`.
- The integration test invokes the same evaluator against the frozen fixtures so `npm test` blocks regressions.

**The gates (must all pass — definition of done):** current-key exclusion 100%, Recall@5 = 100% (unrounded 1), NDCG@5 ≥ 0.85, Precision@5 ≥ 0.60, generic-sweep 0 cases, no-result-filled 0 cases, XMind discovery+conversion 100%, stale-after-refresh 0, invalid-provenance-credited 0.

**Tuning note:** the fixtures and `RANKER_CONFIG` are co-designed — author realistic corpus rows where the deterministic ranker genuinely ranks grade-2 pages into the top 5. If a gate fails, adjust the **fixtures/excerpts** (test data) or, only with a `ranker_version` bump + report regen, the weights — never hand-tune labels to mask a ranker defect.

- [ ] **Step 1: Write the integration test** asserting `evaluateSiblingRetrieval(frozen corpus)` returns `passed:true` with every gate satisfied and a populated legacy baseline. Run → FAIL (corpus/module missing).
- [ ] **Step 2: Author** catalog/cases/fixtures + `run-eval.mjs`; iterate corpus until the integration test passes and `node run-eval.mjs` exits 0.
- [ ] **Step 3: Add** the npm script; run `npm run eval:sibling-retrieval` → exit 0, gates PASS, baseline reported.
- [ ] **Step 4: Run** `npx vitest run scripts/test/sibling/evaluate.integration.test.mjs` → PASS.
- [ ] **Step 5: Commit** `feat(sibling): frozen offline benchmark + eval:sibling-retrieval gate`.

---

## Task 20 — Docs: SKILL.md + workflow.html (user completion requirement)

**Files:**
- Modify: `skills/qa-plan-orchestrator/SKILL.md` (Phase 1 + Phase 2.5 prose), `skills/qa-plan-orchestrator/docs/qa-plan-orchestrator-workflow.html`
- Optionally: `skills/qa-plan-orchestrator/scripts/lib/phaseDescriptions/*` if they narrate the sibling lane

**Behavior:** Update the workflow so it accurately shows: Jira metadata recovery + provenance; deterministic sibling candidate discovery/ranking; current-key exclusion; Confluence page + XMind ingestion; generation-scoped manifests; Phase 2.5 selected-artifact consumption; `coverage_spine.json` provenance validation; evaluation + failure paths. Keep SKILL.md prose in sync.

- [ ] **Step 1:** Update `SKILL.md` Phase 1/Phase 2.5 sections.
- [ ] **Step 2:** Update `qa-plan-orchestrator-workflow.html`; **render it in a browser (mcp__Claude_Browser__navigate to the file:// path) and visually inspect** the diagram end-to-end; screenshot for evidence.
- [ ] **Step 3:** Commit `docs(sibling): workflow.html + SKILL.md reflect the new sibling lane`.

---

## Task 21 — Full-suite verification + optional live smoke (user completion requirement)

**Files:** none new (verification only)

- [ ] **Step 1:** `npm run eval:sibling-retrieval` → exit 0; capture the gate table + legacy comparison.
- [ ] **Step 2:** `npm test` (vitest + bash) green; if any pre-existing unrelated failures, isolate and document.
- [ ] **Step 3:** Relevant Bash tests (`bats tests/bash/*.bats`) as touched.
- [ ] **Step 4:** If `CONFLUENCE_*` creds are present in `.env`, run a **separate** live smoke: resolve config → search/list/download+convert the real 522 KB `BCIN-7289-Embedding-Report-Editor-In-Workstation.xmind` via the `/wiki/rest/api/.../download` endpoint → assert conversion produces a non-trivial XMindMark doc. Keep this out of the deterministic suite.
- [ ] **Step 5:** Commit any doc/report evidence under the run dir.

---

## Self-review (spec coverage map)

| Spec section | Task(s) |
|---|---|
| §4 metadata normalization + provenance record | 1, 2, 3, 4, 5, 15 |
| §5 candidate discovery + two-stage ranking | 6, 11 |
| §6 page + XMind ingestion, read client, safety limits | 7, 8, 9, 10, 11 |
| §7 generation-scoped cache + manifest | 12, 13 |
| §8 resolver + provenance contract, digest gate, accounting | 14, 16, 17 |
| §9 evaluation pipeline + gates + baseline | 18, 19 |
| §10 TDD sequence | every task is red-green-refactor |
| §11 observability (console summary, no secrets) | 13 (summary), 7/8 (redaction) |
| §12 acceptance criteria 1–10 | 15(1), 6/11/19(2), 11/18/19(3), 11(4), 8/10/21(5), 11(6), 12/13/19(7), 16(8), 14/17(9), 18/19(10) |
| workflow.html + visual inspection | 20 |
| full test + live smoke | 21 |

**Decisions likely to change during implementation:**
- Exact split of `read-client.mjs` vs `http.mjs` (may merge if each stays < 200 lines).
- Whether `canonicalJson.mjs` lives under `sibling/` or is promoted to `lib/` (promote if a second consumer appears).
- Precise `RANKER_CONFIG` weights are pinned by spec §5, but the **frozen corpus excerpts** are the primary tuning surface to meet the Recall/NDCG/Precision gates (never the labels).
- Worker fixture mechanics for the timeout test (a stub slow-worker path vs a genuinely large fixture).
