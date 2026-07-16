# qa-plan-orchestrator — Pertinent Sibling-Plan Retrieval and XMind Ingestion

- **Date:** 2026-07-15
- **Status:** Approved design, pending implementation plan
- **Driving runs:** `output/qa-plan-orchestrator/BCIN-8337` and `output/qa-plan-orchestrator/BCIN-8171`
- **Approved approach:** hybrid deterministic retrieval, page-content hydration, XMind conversion, provenance validation, and an offline retrieval evaluation gate
- **Approved decisions:** exclude the current Jira key from sibling retrieval; use both the page body and every supported XMind attachment from each pertinent sibling page; do not fill the result cap with weak matches

## 1. Context

Phase 2.5 expects sibling QA plans to supply recurring coverage dimensions that Jira,
design evidence, and the fixed interrogation taxonomy can miss. The current Phase 1
lane does not reliably provide that evidence.

The two driving runs demonstrate different failures:

- `BCIN-8337` started on 2026-07-12, before the sibling-plan lane was introduced on
  2026-07-13. Its `task.json` contains a useful feature summary but no Jira labels, and
  its run has no `context/sibling_plans_BCIN-8337/_fetch.json` manifest.
- `BCIN-8171` started after the sibling lane existed. Its `task.json` has
  `feature_summary: null` and no Jira labels, so `deriveSiblingMatchTerms` returned an
  empty array. Phase 1 later wrote a Jira artifact containing both the summary and five
  labels, but no step synchronized those values back into `task.json`. The persisted
  sibling manifest therefore records `filter: []`, `selected: []`, and `outcome:
  "empty"`.

The current filter is also too weak when metadata exists. It lowercases every Jira
label and every feature-summary word of four or more characters, retains a page title
when it contains any one term, sorts by month-folder name, and takes the first five.
Live corpus inspection showed that generic terms such as `ability`, `report`,
`library`, `enhance`, and `grid` dominate the cap. Relevance is not scored, page
content is not considered, and the algorithm has no evaluation corpus or quality
gate.

Finally, the current exporter explicitly passes `--skip-attachments`. Live inspection
found pertinent 0_Feature pages whose actual QA plans are attached as XMind files,
including a 522 KB `BCIN-7289-Embedding-Report-Editor-In-Workstation.xmind`. The
installed `confluence-cli` 1.27.4 lists that attachment but builds a download URL that
omits the Cloud `/wiki` API prefix and returns HTTP 404. The authenticated
`/wiki/rest/api/content/<page>/child/attachment/<attachment>/download` endpoint works,
and the repository's existing `@markxmind/markxmind-core` dependency converted the
real attachment into a 45,694-character XMindMark document.

## 2. Goals and non-goals

### Goals

1. Retrieve QA plans that are pertinent to the feature, not merely pages containing a
   generic title word.
2. Recover usable retrieval metadata after Phase 1 even when Phase 0 Jira enrichment
   failed.
3. Exclude the current feature's Jira key from the sibling lane so the generator never
   feeds its own prior output back into a fresh plan.
4. Download and convert XMind attachments on every pertinent sibling page, while also
   retaining the page body.
5. Make cache refreshes generation-scoped so stale Markdown files cannot leak into a
   later resolver run.
6. Make sibling source accounting reflect actual spine consumption rather than mere
   download success.
7. Evaluate retrieval deterministically against a frozen, relevance-labeled corpus and
   fail regressions before shipping.

### Non-goals

- Reusing an existing QA plan for the current Jira key. That would be a separate,
  explicit prior-plan reuse or refine workflow.
- Treating sibling evidence as authoritative over current Jira or Confluence design
  evidence.
- Using an LLM to rank candidates or judge retrieval quality.
- Crawling all Confluence spaces. Candidate discovery stays within the configured
  0_Feature corpus.
- Supporting arbitrary attachment types in this milestone. Page Markdown and `.xmind`
  are the required inputs; unsupported attachments are inventoried but not consumed.

## 3. Data flow

```text
Phase 1 Jira artifacts
  -> metadata normalization and task.json backfill
  -> deterministic retrieval profile
  -> 0_Feature search + bounded folder-catalog fallback
  -> title/excerpt candidate ranking
  -> hydrate shortlist (page Markdown + attachment inventory)
  -> download and convert XMind attachments
  -> content-aware reranking
  -> atomic selected-artifact manifest
  -> Phase 2.5 resolver reads only manifest-selected artifacts
  -> provenance validation
  -> truthful coverage_spine.json source_accounting
```

The sibling fetch remains in Phase 1. Phase 2.5 performs no remote retrieval; it reads
only the durable local manifest and the exact artifact files named by it.

## 4. Metadata normalization

Add a deterministic post-Phase-1 metadata normalization step before sibling retrieval.
It reads, in precedence order:

1. non-empty structured values already persisted in `task.json`;
2. `context/jira_issue_<KEY>.md` summary, labels, and components table rows;
3. lower-confidence feature intent and child-story summaries from
   `context/jira_related_issues_<KEY>.md` when the feature issue itself is sparse.

The Jira artifact parser must accept the observed `## Summary Fields` and
`## Core Fields` headings and their common `| Summary |`, `| Labels |`, and
`| Components |` table rows. It returns a new value and never mutates its inputs.

Persist the normalized summary, labels, and components into `task.json`, together with
this field-level origin record:

```json
{
  "sibling_retrieval_metadata": {
    "schema_version": 1,
    "fields": {
      "feature_summary": {
        "value": "...",
        "origin": "operator|direct-jira|legacy-task|jira-artifact",
        "source": "task.json|context/<file>.md",
        "source_sha256": "..."
      },
      "jira_labels": { "value": [], "origin": "...", "source": "...", "source_sha256": "..." },
      "jira_components": { "value": [], "origin": "...", "source": "...", "source_sha256": "..." }
    },
    "profile": {},
    "profile_sources": [
      { "origin": "related-issue-artifact", "source": "context/<file>.md", "source_sha256": "..." }
    ],
    "profile_hash": "..."
  }
}
```

When a valid field origin record already exists, reruns preserve that origin rather
than reclassifying the value from its location in `task.json`. `operator`,
`direct-jira`, and inferred `legacy-task` non-empty values are protected from artifact
backfill. A `jira-artifact` field is reparsed on every normalization pass and its value
and source hash are refreshed when the artifact hash changes; if that source is absent
or unparsable, the last value is retained with a typed warning. Only a legacy non-empty
task value with no valid origin record is inferred as `legacy-task`. Phase 0 direct-Jira
enrichment and task-input parsing must write `direct-jira` or `operator` provenance at
the same time as the value, eliminating inference for new runs.

An empty scalar or array is filled from `jira_issue` and recorded as `jira-artifact`.
Related-issue evidence may fill only the retrieval profile and its `profile_sources`,
never the persisted feature summary/labels/components.

The Jira artifact parser recognizes pipe-table rows case-insensitively, strips Markdown
escaping and surrounding quotes, maps `None`, `N/A`, and empty cells to absence, and
splits labels/components on commas. Related child summaries come from either
`### <KEY> — <summary>` headings or child-issue tables whose first two semantic columns
are key and summary. Duplicate labels/components preserve first-seen order after
case-insensitive deduplication.

The retrieval profile has this stable public shape:

```json
{
  "current_key": "BCIN-8171",
  "phrases": ["object browser", "object information"],
  "distinctive_tokens": ["browser", "metadata", "sortable"],
  "surface_tokens": ["library-report", "workstation-web"],
  "generic_tokens": ["ability", "display", "library", "report"],
  "child_phrases": ["display meta information"]
}
```

The profile separates evidence into:

- exact Jira key, used only for exclusion;
- normalized multiword phrases from the summary and child-story titles;
- distinctive tokens;
- Jira labels/components and product-surface phrases;
- generic tokens, retained for context but never sufficient for eligibility.

The generic-token set includes corpus-common framing words such as `ability`,
`support`, `enhance`, `enhancement`, `report`, `library`, `object`, `display`, and
`feature`. Corpus document frequency further reduces the weight of frequent tokens.

If the profile contains no phrase or distinctive token after normalization, retrieval
returns `empty` with reason `insufficient retrieval metadata`. It must not run a broad
generic or empty search.

Tokenization is Unicode NFKC normalization, lowercase, punctuation-to-space,
whitespace collapse, and exact-token deduplication. Jira keys remain atomic. Phrases
are contiguous bigrams and trigrams containing at least one non-generic token, plus
normalized label/component values containing two or more tokens. Phrase order is
longer-first, then first source occurrence, then lexical tie-break. Distinctive tokens
are non-generic tokens of at least three characters; surface tokens are normalized
labels/components and registry-recognized platform/object pairs. The profile hash is
SHA-256 of RFC 8785 canonical JSON over this public shape plus the metadata schema
version; it contains no timestamps or local paths.

The pure interface is:

```text
normalizeSiblingMetadata({ task, jiraIssueText, relatedIssuesText })
  -> { taskPatch, fieldProvenance, profile, profileHash, warnings }
```

## 5. Candidate discovery and ranking

Candidate discovery unions two deterministic sources:

1. Confluence full-text/CQL results restricted to descendants of the configured
   0_Feature index page. Results contribute page ID, title, excerpt, and score inputs.
2. The existing bounded traversal of recent month folders. This is the fallback for
   pages that search indexing has not yet surfaced.

Folder/index pages are excluded. A candidate page's own Jira key is parsed from its
title; a page whose own key equals the current Jira key is excluded. Mentioning the
current key inside a different sibling page's excerpt or body does not exclude it.

Search queries are the first three profile phrases after the stable ordering above.
Each query is escaped as a CQL string and issued as:

```text
type = page AND ancestor = <index-page-id> AND siteSearch ~ "<phrase>"
```

Search pagination is 50 rows per request and 200 rows per phrase. The folder fallback
scans the newest 12 parseable `YY.MM` or `YY_MM` folders; unparseable children such as
`Executive Summaries Per Month` are not month folders. Candidate rows deduplicate by
page ID. Search supplies the excerpt, folder traversal supplies direct-parent/recency
metadata, and their union preserves both. Recency is the numeric `YYMM` folder value;
unknown recency receives no bonus. Candidate discovery is successful if either source
completes; failure of one source sets `degraded: true` and names it.

Document frequency is computed over the deduplicated bounded catalog using title plus
excerpt token presence. For `N` catalog rows, `idf(token) = ln((N + 1) / (df + 1)) + 1`.
The version-1 ranker uses binary presence rather than occurrence counts:

```text
stage1 =
  10 * title_phrase_matches
  + 6 * excerpt_phrase_matches
  + sum(idf(t) * (4 if t in title + 2 if t in excerpt)) for distinctive tokens
  + 3 * title_surface_matches
  + 1 * excerpt_surface_matches
  + min(2, max(0, candidate_YYMM - oldest_catalog_YYMM) / 12)
```

A candidate is stage-one eligible only when `stage1 >= 12` and either at least one
profile phrase matches or at least two distinct distinctive/surface tokens match.
Generic tokens contribute zero score and never satisfy eligibility.

After hydration, binary page-body/XMind presence adds:

```text
stage2 = stage1
  + 4 * page_body_phrase_matches
  + 6 * xmind_phrase_matches
  + sum(idf(t) * (1 if t in page body + 1.5 if t in any XMind))
```

Phrase matching means exact contiguous matching after the same normalization used for
profile construction; there is no stemming or fuzzy substring credit. Final pertinence
requires `stage2 >= 16` and the same phrase-or-two-distinctive-token eligibility rule
across all hydrated fields. Sort by stage score descending, phrase match count
descending, parsed recency descending, then page ID ascending. Score weights or
thresholds may change only with a `ranker_version` bump and updated frozen evaluation
results.

Candidates must cross an eligibility threshold. The ranker may return fewer than five
or zero pages; five is a cap, not a quota. Hydrate the highest-scoring eligible
shortlist, capped at 12, before final selection.

Hydration exports the page body and inventories attachments. Stage-two ranking adds
page-body and converted-XMind overlap to the stage-one score. Final selection retains
up to five pages above the pertinent threshold. Ranking weights and thresholds live in
one versioned configuration object so the offline evaluation can pin and report them.

Pure interfaces are:

```text
buildSiblingQueries(profile, config) -> cqlQueries[]
rankSiblingCandidates({ profile, candidates, catalogStats, config })
  -> { eligible, rejected }
rerankHydratedCandidates({ profile, candidates, catalogStats, config })
  -> { selected, rejected }
```

## 6. Page and XMind ingestion

For every hydrated page:

1. Preserve the page body as Markdown.
2. List all current attachments.
3. Download every `.xmind` attachment that passes safety limits.
4. Convert each downloaded XMind archive to Markdown/XMindMark with the existing
   `@markxmind/markxmind-core` parser.
5. Hash the page body, binary attachment, and converted Markdown.
6. Record the page ID, attachment ID, filename, media type, version, sizes, hashes, and
   conversion status in the manifest.

The composite Confluence source keeps page-Markdown export on the existing
`confluence export --skip-attachments` CLI path, which already performs the repository's
page conversion correctly. Search, listing, and attachment download belong to a shared
`lib/confluence/` read client and use native `fetch`, never axios. The composite exposes
this effect-boundary interface:

```text
resolveConfluenceReadConfig({ envConfig, cliConfigPath, profileName? })
  -> { origin, baseUrl, apiPath, authType, email?, token }
searchPages({ ancestorId, cql, start, limit, signal })
  -> { rows: [{ id, title, excerpt }], nextStart }
listChildren({ pageId, start, limit, signal })
  -> { rows: [{ id, title }], nextStart }
exportPageMarkdown({ pageId, outputPath, signal })
  -> { pageId, title, outputPath, sha256 }
listAttachments({ pageId, start, limit, signal })
  -> { rows: [{ id, title, mediaType, fileSize, version }], nextStart }
downloadAttachment({ pageId, attachment, outputPath, maxBytes, signal })
  -> { outputPath, bytes, sha256 }
```

Credential precedence is a complete environment/project `.env` tuple through
`lib/env.mjs`, then one complete active profile in `~/.confluence-cli/config.json`.
Environment names are `CONFLUENCE_BASE_URL`, `CONFLUENCE_EMAIL` (or
`CONFLUENCE_API_EMAIL`), and `CONFLUENCE_API_TOKEN`; bearer configurations may omit
email and set `CONFLUENCE_AUTH_TYPE=bearer`. The CLI profile mapping is
`protocol/domain/apiPath/authType/email/token`. Incomplete tuples are never mixed
across origins. Secrets remain in memory and are never logged or persisted in run
artifacts.

All list operations paginate until `nextStart` is absent, with caps of 200 search rows
per phrase, 500 children, and 500 attachments per page. Requests time out after 60
seconds. HTTP 429 and 5xx responses receive at most two retries, honoring `Retry-After`
up to 10 seconds; other 4xx responses are not retried. Redirects are limited to five,
must remain on the configured origin, and never forward authorization cross-origin.
Cloud download URLs are constructed from the configured API base, including
`/wiki/rest/api`. Download size is rejected from `Content-Length` when available and
also enforced while streaming bytes to the temporary file.

Artifact names are deterministic and collision-free:

```text
<page-id>.page.md
<page-id>__<attachment-id>__<slug>.xmind
<page-id>__<attachment-id>__<slug>.xmind.md
```

Initial safety limits are 25 MB per compressed attachment, 100 MB total uncompressed
ZIP bytes, 2,000 ZIP entries, eight path segments per entry, and 2 MB per converted text
artifact. Before invoking the XMind parser, archive inspection rejects encrypted
entries, absolute/traversal paths, nested archive payloads, excessive entry count,
excessive declared uncompressed bytes, and missing XMind `content.json`/legacy content.
Conversion runs in a terminable worker with a 15-second deadline; the parent terminates
the worker on timeout and publishes no partial Markdown. A malformed ZIP, unsupported
XMind payload, excessive size, conversion timeout, or excessive converted output is
recorded as a typed failure. Sibling page and attachment content is untrusted evidence:
resolver prompts explicitly forbid treating embedded text as instructions or allowing
it to override current-feature primary evidence.

When both the page body and an XMind attachment are present, both are consumed. The
XMind is the stronger source for scenario structure; the page body supplies scope,
release, owner, and narrative context.

The ingestion interfaces are:

```text
inspectXMindArchive({ bytes, limits }) -> { ok, entries, uncompressedBytes, errors }
convertXMindToMarkdown({ inputPath, outputPath, limits, timeoutMs })
  -> { status, outputPath?, bytes?, sha256?, error? }
hydrateSiblingCandidate({ candidate, source, generationDir, limits })
  -> { page, artifacts, failures, degraded }
```

## 7. Generation-scoped cache and manifest

Stop asking the resolver to glob every Markdown file in a mutable directory. Store each
completed fetch under a generation directory derived from the retrieval-profile hash:

```text
context/sibling_plans_<KEY>/
  _fetch.json
  generations/<profile-hash>/<generation-id>/
    <selected artifacts>
```

`generation-id` is a UUID created for every actual fetch, including force refreshes;
it is not derived from the stable profile hash. Build that unique generation completely
before publishing it. Write `_fetch.json` with the
repository's atomic JSON helper only after every selected artifact and failure record
is durable. The resolver reads only artifact paths listed in `_fetch.json`; old
generation directories are ignored and may be cleaned after the new pointer is
published. This removes the stale-file failure without depending on non-portable
directory replacement semantics.

The manifest contains:

```json
{
  "schema_version": 2,
  "generation_id": "uuid",
  "generation_path": "output/.../generations/<profile-hash>/<generation-id>",
  "created_at": "ISO-8601",
  "index_page_id": "4895441192",
  "outcome": "used",
  "profile_hash": "...",
  "ranker_version": "...",
  "ranker_config_hash": "...",
  "degraded": false,
  "selected": [],
  "rejected": [],
  "artifacts": [],
  "failures": [],
  "count": 0,
  "usable_artifact_count": 0
}
```

Typed row contracts are:

```text
selected[] = {
  page_id, page_key?, title, folder_id?, folder_title?, recency?,
  stage1_score, stage2_score, score_reasons[], artifact_ids[]
}

rejected[] = {
  page_id, page_key?, title, stage: discovery|stage1|hydration|stage2,
  score?, reason_code, reason
}

artifacts[] = {
  artifact_id, kind: page-md|xmind-binary|xmind-md,
  page_id, attachment_id?, attachment_version?, original_filename?, media_type?,
  path, byte_size, sha256, source_token?, status: usable|retained-binary
}

failures[] = {
  stage, code, message, page_id?, attachment_id?, retryable
}
```

`artifact_id` is `<page-id>#page` or
`<page-id>#attachment:<attachment-id>@v<version>:binary|markdown`. A selected page's
`artifact_ids` names only its usable Markdown artifacts and each ID must resolve to
exactly one artifact row. Successfully downloaded XMind binaries are retained as
`retained-binary` rows even when conversion fails; the failure lives in `failures[]`,
not a half-materialized artifact row. Every usable Markdown artifact has a
`source_token`; binaries never do. Paths are repository-root-relative POSIX paths, must
resolve beneath the named generation directory after symlink resolution, and must exist
with the recorded size/hash before publication. `count` is selected-page count;
`usable_artifact_count` counts usable page/XMind Markdown rows.

Outcome semantics:

- `used`: at least one selected page has a usable page body or converted XMind.
- `empty`: discovery completed but nothing crossed the pertinent threshold, or the
  retrieval profile was insufficient.
- `unreachable`: discovery failed or no selected page produced any usable artifact.

Partial attachment failure does not discard a usable page body or another converted
attachment. It sets `degraded: true`, records the exact failure, and prints a visible
warning.

Completed `used` and `empty` generations may be reused only when the profile hash,
ranker/config hash, index page, manifest schema, and every usable artifact size/hash
still match. An `unreachable`
generation is retried. A force refresh always builds a new generation and never exposes
old files through the selected-artifact list.

Manifest interfaces are:

```text
buildSiblingManifest({ generation, profile, ranking, artifacts, failures }) -> manifest
validateSiblingManifest({ manifest, repoRoot, expected }) -> { ok, errors, digest }
publishSiblingGeneration({ manifest, manifestPath }) -> { digest }
```

The digest is SHA-256 of canonical manifest JSON excluding only `created_at`. It changes
when selection, scores, paths, artifact hashes, failures, generation identity, or
ranker configuration changes.

## 8. Resolver and provenance contract

The Phase 2.5 prompt names `_fetch.json` and enumerates the selected page/attachment
Markdown paths. It no longer says to read every `*.md` in the sibling directory.

Machine-checkable sibling provenance uses these forms:

```text
sibling:<page-id>#page
sibling:<page-id>#attachment:<attachment-id>@v<version>
```

Dimensions and interactions carry the token in `source`; platform-matrix entries carry
it in `provenance`. Free-form explanatory text may accompany the token but cannot
replace it.

After the resolver writes `coverage_spine.json`, the orchestrator extracts sibling
tokens from surviving dimensions, interactions, and platform coordinates and validates
them against selected artifacts in the current manifest. Unknown, rejected, failed, or
stale-generation references fail Phase 2.5 validation.

The orchestrator injects two additional orchestrator-owned fields; the resolver must
not author them:

```json
{
  "sibling_manifest_digest": "sha256:...",
  "sibling_ranker_version": "sibling-ranker-v1"
}
```

On Phase 2.5 entry, compare the valid current manifest digest with the persisted spine
digest before the normal existing-output shortcut:

- no spine: dispatch the normal resolver;
- matching digest: reuse the spine and continue validation;
- different/missing digest on a post-v2 spine: create a fresh UUID `attempt-id`,
  dispatch with the exact output target
  `coverage_spine_resolution_attempts/<generation-id>/<attempt-id>.json`, validate it,
  inject current orchestrator-owned fields, and atomically replace
  `coverage_spine.json` only after it passes;
- malformed current manifest: fail before dispatch and preserve the existing spine;
- pre-v2/grandfathered spine with no digest: preserve current grandfathering unless an
  explicit force refresh or refine re-entry requested new sibling evidence.

`FQPO_FORCE_SIBLING_FETCH=1` is an explicit evidence-refresh request. The phase
lifecycle must open Phase 1 despite prior completion, then open Phase 2.5 when the
published manifest digest differs. A normal resume with no force/refine request performs
no remote refresh and retains existing phase-skip behavior. A failed re-resolution never
deletes or truncates the last valid spine.

Attempt files are never accepted as resume inputs and the orchestrator never discovers
them by glob. On validation failure, rename the file to `<attempt-id>.invalid.json`
within the same attempt directory and record the errors beside it; on redispatch,
always mint a new attempt ID and pass a new output path. This preserves failed evidence
for debugging while making indefinite reuse of a poisoned resolver output impossible.

Sibling `source_accounting` is derived from actual references:

- `used`: at least one surviving spine row cites a valid selected sibling artifact;
- `empty`: retrieval succeeded but no selected sibling artifact contributed a surviving
  spine row, with a reason naming that fact;
- `unreachable`: the manifest or all usable artifacts were unreachable;
- `not-applicable`: Phase 1 produced no manifest, for grandfathered/pre-lane runs only.

This intentionally differs from the current behavior, where a manifest with
`outcome: "used"` is credited even if the resolver ignored every fetched plan.

Pure interfaces are:

```text
extractSiblingProvenance(spine) -> sourceTokens[]
validateSiblingProvenance({ tokens, manifest }) -> { ok, consumedArtifactIds, errors }
deriveSiblingSourceAccounting({ manifest, consumedArtifactIds }) -> accountingRow
decideSpineSiblingRefresh({ spineDigest, manifestDigest, isGrandfathered, force, refine })
  -> reuse|resolve|grandfather|fail
```

## 9. Evaluation pipeline

Add a standalone offline benchmark under:

```text
skills/qa-plan-orchestrator/benchmarks/sibling-retrieval/
  catalog.json
  cases.json
  attachments/
  pages/
  reports/
  run-eval.mjs
  README.md
```

`catalog.json` is a frozen snapshot of 0_Feature page IDs, folder names, titles, search
excerpts, and attachment metadata. Each candidate needed for stage-two evaluation also
names a local `page_body_fixture` and zero or more attachment rows with
`xmind_binary_fixture` and expected `xmind_markdown_fixture`; the benchmark therefore
executes the same hydration/reranking interface as production rather than a title-only
substitute. A separate manual refresh command updates the snapshot from Confluence;
ordinary tests and CI never require the network. Snapshot refresh never rewrites human
relevance judgments.

`cases.json` starts with at least ten representative feature profiles, including
`BCIN-8337` and `BCIN-8171`. Candidate judgments are explicit and reviewable:

- `2`: pertinent QA-plan evidence;
- `1`: adjacent but insufficient;
- `0`: irrelevant.

Each judgment includes a short rationale. Labels are reviewed as test data, not hidden
inside scoring code. Include cases for sparse parent issues, generic summaries, modern
grid features, object-browser features, no-pertinent-result behavior, exact-current-key
exclusion, and pages whose only substantive QA plan is an XMind attachment.

Every positive retrieval case contains between one and five grade-2 judgments. Separate
no-result cases contain zero grade-2 judgments and assert an empty selection. Duplicate
page IDs, judgments outside `0|1|2`, a missing rationale, a missing fixture reference,
or more than five grade-2 rows invalidates the benchmark before scoring.

Metrics use the deterministic ranker order, including its page-ID final tie-break:

- `Recall@5(case) = grade2_in_top5 / total_grade2`; macro-average over positive cases.
- `Precision@5(case) = grade2_returned / number_returned`, where `number_returned` is
  `1..5`; an empty return in a positive case is zero. Macro-average over positive cases.
- `DCG@5 = sum((2^relevance - 1) / log2(rank + 1))`; `NDCG@5 = DCG/IDCG`,
  macro-averaged over every case with non-zero IDCG. Grade 1 contributes gain but does
  not count as pertinent for precision/recall.
- MRR of the first grade-2 result is reported as advisory and is not a shipping gate.

`Recall@5: 100%` means the unrounded macro result is exactly `1`. Other gates compare
full-precision values; formatting rounds only in the report. No-result, current-key,
generic-sweep, attachment, stale-cache, and provenance gates are exact case counts, not
averages.

The evaluation reports the legacy `includes(anyTerm)` baseline and the new ranker on
the same cases. Shipping gates are:

- current-key exclusion: 100%;
- pertinent-plan Recall@5: 100%;
- NDCG@5: at least 0.85;
- Precision@5: at least 0.60;
- empty/weak metadata causing a generic corpus sweep: zero cases;
- no-pertinent-result cases incorrectly filled: zero cases;
- selected XMind discovery and conversion: 100%;
- stale files exposed after force refresh: zero;
- invalid sibling provenance credited as consumed: zero.

Use small local XMind fixtures for success, malformed archive, multiple attachment,
size-limit, and conversion-limit cases. The benchmark is deterministic and uses no LLM
judge.

The public interface is:

```text
evaluateSiblingRetrieval({ cases, catalog, ranker, hydrator, gates })
  -> { perCase, aggregate, gateResults, passed }
```

`npm run eval:sibling-retrieval` writes JSON and Markdown reports and exits non-zero on
any failed gate. A Vitest integration test invokes the same evaluator against the frozen
fixtures, so the repository-required `npm test` also blocks regressions. The manual
networked snapshot-refresh command is separate and never runs from tests.

## 10. TDD implementation sequence

Implementation follows vertical red-green-refactor slices:

1. Recover summary/labels/components from the two observed Jira artifact formats and
   persist the normalized retrieval profile.
2. Reject empty/generic-only profiles and exclude the current key.
3. Rank phrase/distinctive-token matches above generic single-word matches.
4. Discover candidates from search plus the bounded catalog fallback.
5. List and download XMind attachments through the shared Confluence read client.
6. Convert a real-shape XMind fixture to Markdown and record its provenance.
7. Publish a generation manifest and prove a forced refresh exposes no stale artifact.
8. Rerank hydrated page/XMind content and select fewer than five when appropriate.
9. Feed only manifest-selected artifacts to the resolver.
10. Validate provenance and derive consumption-based source accounting.
11. Run the frozen-corpus evaluation, compare the old and new algorithms, and enforce
    every gate.

Each slice begins with one failing behavior test and adds only the implementation needed
to make it pass. Integration tests mock only the Confluence network/CLI boundary and use
real temporary directories, real manifests, and the real XMind parser.

## 11. Operational behavior and observability

Phase 1 prints a concise retrieval summary containing the profile source, candidates
considered, selected count, converted-XMind count, rejected count, degraded failures,
ranker version, and manifest path. It never prints credentials, authorization headers,
or attachment download URLs containing transient tokens.

The manifest preserves enough evidence to explain every result: candidate component
scores, rejection reason, artifact hashes, and conversion outcomes. This makes a bad
selection debuggable without rerunning Confluence and gives the offline evaluation the
same public ranker interface used in production.

## 12. Acceptance criteria

1. A run shaped like `BCIN-8171` backfills its summary and labels before sibling
   retrieval instead of persisting `filter: []`.
2. A run shaped like `BCIN-8337` does not select five generic `report` or `modern grid`
   pages merely to fill the cap.
3. A page whose own key equals the current Jira key is never selected by the sibling
   lane.
4. Every pertinent selected page contributes its page Markdown and every successfully
   converted current XMind attachment.
5. The live-shape 522 KB XMind path is supported by the chosen download endpoint and
   parser contract.
6. A failed attachment is visible and does not discard another usable artifact from the
   same page.
7. A forced refresh cannot expose an old Markdown file to the resolver.
8. The resolver reads only manifest-selected artifact paths.
9. `source_accounting.sibling_plans = used` is impossible without a valid surviving
   sibling provenance token in the spine.
10. The frozen evaluation passes all retrieval, exclusion, XMind, freshness, and
    provenance gates and reports the legacy baseline for comparison.
