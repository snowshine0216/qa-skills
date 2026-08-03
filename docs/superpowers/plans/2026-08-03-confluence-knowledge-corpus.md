# Confluence QA Knowledge Corpus, Retrieval Evaluation, and Dashboard Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: use `superpowers:executing-plans` to implement this plan task by task. Steps use checkbox (`- [ ]`) syntax for tracking. Do not use subagents unless the operator explicitly authorizes them. Close every stage with the `stage-done` skill; a stage is not mergeable until its automated checks, eyeball evidence, and coverage map all pass.

**Goal:** Provide one config-driven command that incrementally mirrors new Feature QA Summary pages and attachments from Confluence, safely turns them into curated domain/cross-functional knowledge and reviewable golden QA plans, evaluates Phase 0 and Phase 4.5 retrieval offline, and exposes the complete corpus and evaluation history in a local dashboard.

**Architecture:** Keep three separately governed lanes: an immutable source mirror, approval-gated production knowledge, and an adjudicated golden-plan corpus. Structured facets are authoritative; compatibility tags are derived from them. Retrieval evaluation is snapshot- and time-bounded to prevent same-feature and future-knowledge leakage. A separate localhost dashboard reads the same manifests and append-only evaluation/feedback records; it never edits production knowledge directly.

**Tech stack:** Node.js ESM, native `fetch`, Vitest, Bash/Bats, existing `lib/confluence`, shared XMind conversion utilities, existing `lib/wiki-retrieval.mjs`, static HTML/CSS/JavaScript dashboard, Playwright for dashboard verification.

## Global Constraints

- Node.js 22 is the minimum runtime; use native `fetch` and do not introduce Axios.
- Follow TDD: every behavior change starts with a failing focused test and finishes with the relevant regression suite.
- Keep pure transformations separate from Confluence/filesystem/network effects; pass clocks, backoff, randomness, and paths explicitly.
- Do not mutate function arguments or share mutable module-level state.
- New production modules stay at or below 200 lines and functions at or below 50 lines unless a reviewed allowlist records the reason.
- Root page IDs are config-owned; no sync command accepts a root page ID.
- Default concurrency is exactly 4 page workers, 2 attachment workers, and 2 XMind workers until evaluation justifies a config change.
- Never bypass XMind archive limits, overwrite mirrored source bytes, or hide an attachment failure from the release inventory.
- New production knowledge is approval-gated; cross-functional publication remains owned by `qa-plan-gap-miner`.
- Never commit credentials or webhook URLs; raw attachment blobs remain gitignored.
- Do not add GitHub Actions; Jenkins remains the scheduler.
- Do not use subagents unless the operator explicitly authorizes them.

---

**Plan status:** Approved by the operator for implementation on 2026-08-03. Dashboard first-draft interactions are specified in the [knowledge inventory dashboard complement](2026-08-03-confluence-knowledge-corpus-dashboard-complement.md). On 2026-08-03 the operator explicitly directed every verified stage to ship through its own PR into the repository default branch (`main`) without pausing between stages. This delivery instruction does not authorize unreviewed knowledge publication.

Implementation progress and durable evidence are indexed in the [stage progress ledger](2026-08-03-confluence-knowledge-corpus-progress.md).

## Context

The source tree is the Confluence page `0_Feature` in space `CQT`, currently rooted at page ID `4895441192`. Inspection found a heterogeneous hierarchy rather than a uniform set of XMind plans:

- The root currently contains release/month folders and roughly 244 descendant pages at depth two.
- Some feature pages have XMind attachments, including BCIN-7289, BCIN-976, BCFR-3801, BCED-4945, and BCIN-2681.
- XMind MIME types vary; at least one attachment uses `application/vnd.xmind.workbook`.
- Some pages, including BCIN-8194 and BCIN-8337, contain a substantial QA summary in the page body but no XMind attachment.
- Other pages contain images or sparse notes. “Has a feature key” therefore does not imply “is a golden QA plan.”
- Runtime retrieval currently reads the repository-root `knowledge/` tree, while `skills/strategy-knowledge/knowledge/` contains a separate partial tree. The split can make content appear synchronized while remaining invisible to the orchestrator.
- Phase 0 and Phase 4.5 use different retrieval paths and policies. Phase 0 reads domain/operational articles; Phase 4.5 reads only cross-functional articles.
- The current catalog ranks title, flat tags, and a short body prefix. It has no temporal availability boundary, immutable source snapshot, structured server/component facet, or corpus-wide evaluation contract.
- Draft domain/operational content can currently become retrieval eligible. Bulk import into those directories would therefore risk silently poisoning production retrieval.
- The existing XMind ingestion in `qa-plan-orchestrator` already has archive-size, path-depth, worker-timeout, and resource controls. The new sync must reuse those controls, not implement a second unsafe extractor.
- The existing `qa-plan-v2` golden evaluator has useful path-qualified XMind leaf scoring, but assumes a hard-coded `<feature>.xmind` input and is not yet a general corpus contract.

The design below treats those observations as constraints, not edge cases.

## Success criteria

1. An operator runs one command with no page ID argument:

   ```bash
   bash skills/strategy-knowledge/scripts/run.sh sync-confluence
   ```

   The default source and root page ID come from a committed config file. An optional `--source <source-id>` selects another configured source; no CLI option accepts an arbitrary root page ID.

2. The command incrementally discovers pages, mirrors only changed versions and attachments, converts XMind safely, classifies source material, derives structured facets, and creates deterministic staging proposals. Re-running against an unchanged source performs zero page/attachment writes.

3. Mirrored material is automatically fused into the **source corpus**. New or materially changed production knowledge is never silently fused into live retrieval: it enters a review queue, and only approved proposals are published. Previously approved deterministic rebuilds may be republished automatically when their semantic digest is unchanged.

4. Cross-functional content reaches `knowledge/cross_functional/` only through a schema-valid `qa-plan-gap-miner` promotion path. `strategy-knowledge` does not bypass that ownership boundary.

5. Every approved golden case contains immutable source references, normalized coverage obligations, a QA plan rendered in the current orchestrator format, adjudication, an `as_of` timestamp, and a pinned knowledge snapshot.

6. Offline evaluation covers Phase 0 retrieval, Phase 4.5 retrieval, and end-to-end golden-plan comparison with explicit positive, hard-negative, empty-result, status, temporal-leak, and same-feature-leak cases.

7. The dashboard shows every source, staging, live-knowledge, and golden artifact, together with provenance, facets, versions, lineage, retrieval traces, evaluation results, and append-only reviewer feedback.

8. Every implementation stage has an objective milestone, exact automated commands, named eyeball evidence, a coverage map, and an exit gate closed through `stage-done`.

9. The complete config-owned `26.08` pilot release is present in the source and knowledge inventory with frozen discovered/accounted/indexed/dispositioned count parity and zero unresolved XMind failure.

10. Stage 8 synchronizes all implementation documentation and writes a durable Markdown verification report containing release inventory, evaluation, dashboard, recovery, rollback, and stage evidence.

## Critical revisions to the proposal

### 1. Root configuration belongs in a source registry

The root page ID is stable deployment configuration, not an operator input. Store it in:

`skills/strategy-knowledge/config/confluence-sources.json`

Initial contract:

```json
{
  "schema_version": 1,
  "default_source": "cqt-feature-qa",
  "sources": [
    {
      "id": "cqt-feature-qa",
      "kind": "confluence",
      "space_key": "CQT",
      "root_page_id": "4895441192",
      "release_folder_pattern": "^(\\d{2})[._](\\d{2})(?:\\s+Feature QA Summary)?$",
      "feature_page_pattern": "^([A-Za-z][A-Za-z0-9]*-\\d+)",
      "exclude_page_ids": ["5361435216"],
      "publish_policy": "approved-only",
      "pilot_release": "26.08",
      "sync": {
        "page_workers": 4,
        "attachment_workers": 2,
        "xmind_workers": 2,
        "max_attempts": 3,
        "initial_backoff_ms": 1000,
        "max_backoff_ms": 30000
      }
    }
  ]
}
```

The config contains no credentials. Confluence authentication continues through `lib/env.mjs` and the existing profile mechanism. `--config <path>` is permitted only as a test/administrative override; `--root-page-id` is deliberately rejected so an ad hoc command cannot mirror an unintended hierarchy.

### 2. “Server” is an execution plane, not a user surface

Mixing Library, Workstation, APIs, iServer, and Modeling Service into one `surfaces` list loses important distinctions. Use orthogonal facets:

| Facet | Purpose | Initial controlled values/examples |
|---|---|---|
| `execution_planes` | Where behavior executes | `client`, `server`, `api`, `data`, `integration` |
| `client_surfaces` | User-facing entry point | `library-web`, `webstation`, `workstation-native`, `workstation-embedded`, `bi-web`, `developer`, `ios`, `android` |
| `backend_components` | Server/service ownership | `intelligence-server`, `modeling-service`, `library-server`, `web-server`, `admin-rest`, `distribution-services`, `export-engine`, `identity-service`, `collaboration-server`, `platform-analytics` |
| `product_objects` | Product artifact under test | `report`, **`document`**, `dashboard`, `dossier`, `bot`, `application`, `dataset`, `cube`, `model`, `prompt`, `filter`, `selector`, `metric`, `attribute`, `subscription`, `export`, `visualization`, `hyperlink` |
| `quality_dimensions` | Risk/coverage dimension | `functional`, `e2e`, `regression`, `recovery`, `compatibility`, `upgrade`, `performance`, `security`, `i18n`, `accessibility`, `stability` |
| `source_artifact_kinds` | Evidence format, kept separate from product objects | `confluence-page`, `qa-summary`, `qa-plan`, `xmind`, `xmindmark`, `normalized-plan`, `coverage-obligations`, `image`, `document-file`, `other-attachment` |

This model includes all backend services without pretending the list will never change. A versioned component registry in `skills/strategy-knowledge/config/backend-components.json` stores canonical slugs, aliases such as `iserver` → `intelligence-server`, lifecycle status, and optional parent component. Unknown service mentions remain in `unmapped_component_mentions` and create review feedback; the synchronizer must not invent canonical slugs silently.

Flat `tags` remain for backward compatibility, but are derived projections such as `plane:server`, `surface:library-web`, `backend:modeling-service`, and `object:document`. Structured facets are the source of truth.

### 3. “Fuse” is split into safe and governed meanings

- **Source fusion is automatic:** mirrored versions, parsed XMind, page bodies, attachment metadata, deduplication, classification, and lineage are immediately added to the offline source corpus.
- **Production knowledge fusion is approval-gated:** domain, operational, and cross-functional proposals are staged, evaluated in shadow mode, reviewed, and then published by a separate deterministic action.
- **Golden promotion is adjudication-gated:** a page or XMind is not a golden case merely because it exists. A reviewer must approve coverage obligations and the normalized current-format plan.

This preserves the one-command sync while preventing a single noisy or outdated QA page from changing Phase 0/4.5 behavior before evaluation.

### 4. Raw binaries and tracked evidence have different storage policies

The repository tracks page Markdown, attachment metadata, hashes, XMindMark, normalized obligations, and adjudication. Raw attachments are stored by SHA-256 under a gitignored local blob cache:

`knowledge/.cache/blobs/sha256/<first-two>/<digest>`

Offline evaluators consume tracked normalized content and never require network or raw XMind. A golden case may retain a raw XMind only if repository size/licensing policy explicitly permits it; otherwise its digest and converted XMindMark are the immutable source evidence.

### 5. Large releases use a bounded resumable queue

A release is not processed as one serial loop or an unbounded `Promise.all`. Discovery first resolves the configured release folder and freezes its complete child-page inventory. Only then does a bounded worker pipeline start:

- Four page workers may fetch and mirror different feature pages concurrently.
- Two attachment workers share one global download budget across all pages.
- Two isolated XMind workers share one global conversion budget to cap CPU and memory pressure.
- Steps for one page remain ordered: page mirror → attachment mirror → conversion → classification → indexing/staging.
- A single write coordinator commits page manifests and the release rollup, so worker completion order cannot corrupt or reorder persistent state.
- HTTP `429` and transient `5xx` responses honor `Retry-After` and use bounded exponential backoff. Tests inject the clock/jitter source so replay remains deterministic.
- Work items are at-least-once, but every commit is idempotent by page/attachment version and digest.

Each run persists `run.json`, `queue.json`, `events.jsonl`, and `summary.json`. Queue states are `discovered`, `page-mirrored`, `attachments-mirrored`, `converted`, `classified`, `indexed`, `staged`, and `complete`, with terminal exception states `retryable-failure` and `blocked-manual`. An interrupted run resumes incomplete items without re-downloading completed artifacts.

The first acceptance release is config-owned `26.08`. Earlier source inspection observed 17 direct feature pages, but the implementation does not hard-code 17: it freezes and reports the live discovery count at run start, then requires 100% accounting against that frozen manifest.

### 6. XMind failure is recoverable and never invisible

An XMind failure does not roll back successfully mirrored sibling pages. The release run completes with status `partial` and process exit code `3`, while the failed artifact remains in the source/knowledge inventory with one explicit reason: `download-truncated`, `not-zip`, `unsupported-xmind`, `encrypted`, `corrupt-archive`, `security-limit`, or `conversion-timeout`.

Recovery is deterministic:

1. Validate attachment version, MIME, extension, ZIP magic bytes, size, and SHA-256.
2. Re-download once when bytes are missing/truncated or the remote version changed.
3. Try the supported XMind representations (`content.json` and legacy `content.xml`) through the hardened shared parser.
4. Never fall back to unbounded system `unzip` and never raise security limits automatically.
5. Use `xmind-doctor` for a read-only diagnostic record.
6. Use `repair-xmind` only with a user-provided re-exported file. It creates a derived artifact linked by `repairs`/`supersedes`; it never overwrites the mirrored source.
7. If the source owner cannot provide valid bytes, a reviewer may record a source-corrupt waiver. The page body remains usable, but the failed XMind cannot supply golden obligations.

A release has zero **unresolved** XMind failures only when every XMind is converted, repaired, or has an explicit approved source-corrupt waiver. Merely marking an artifact `blocked-manual` does not satisfy the release gate.

## Command contract and data flow

### Operator commands

```bash
# Default source; discovers, mirrors, converts, classifies, stages, and indexes.
bash skills/strategy-knowledge/scripts/run.sh sync-confluence

# A named source from the same config registry.
bash skills/strategy-knowledge/scripts/run.sh sync-confluence --source cqt-feature-qa

# Inspect the resolved config without network or writes.
bash skills/strategy-knowledge/scripts/run.sh sync-confluence --show-config

# Preview remote delta without writing the mirror.
bash skills/strategy-knowledge/scripts/run.sh sync-confluence --dry-run

# Reprocess one already-discovered feature for recovery/debugging.
bash skills/strategy-knowledge/scripts/run.sh sync-confluence --feature BCIN-7289

# Synchronize one configured release through the bounded worker queue.
bash skills/strategy-knowledge/scripts/run.sh sync-confluence --release 26.08

# Resume only incomplete work from an interrupted run.
bash skills/strategy-knowledge/scripts/run.sh sync-confluence --resume <run-id>

# Retry retryable/blocked artifacts after source or parser remediation.
bash skills/strategy-knowledge/scripts/run.sh sync-confluence --retry-failed <run-id>

# Produce a read-only XMind diagnosis.
bash skills/strategy-knowledge/scripts/run.sh xmind-doctor --artifact-id <artifact-id>

# Register a re-exported XMind as a derived repair without overwriting source.
bash skills/strategy-knowledge/scripts/run.sh repair-xmind --artifact-id <artifact-id> --file /absolute/path/re-exported.xmind

# Apply one previously recorded approval; never implied by sync.
bash skills/strategy-knowledge/scripts/run.sh apply-feedback --event-id <event-id>

# Run all offline retrieval and corpus suites.
bash skills/strategy-knowledge/scripts/run.sh evaluate-corpus --offline

# Start the localhost read-only dashboard plus append-only feedback endpoint.
bash skills/strategy-knowledge/scripts/run.sh dashboard --port 4177
```

`sync-confluence --root-page-id ...` exits with usage code `1` and explains that source roots are config-owned.

### Pipeline

```mermaid
flowchart LR
  A["Configured Confluence root"] --> B["Incremental discovery"]
  B --> C["Immutable source versions"]
  C --> D["Safe attachment and XMind conversion"]
  D --> E["Page classification and structured facets"]
  E --> F["Source corpus index"]
  E --> G["Domain and operational proposals"]
  E --> H["Golden-plan candidates"]
  G --> I["Shadow retrieval evaluation"]
  I --> J["Reviewer approval"]
  J --> K["Live domain and operational knowledge"]
  H --> L["Coverage normalization and adjudication"]
  L --> M["Approved golden corpus"]
  M --> N["Plan comparison"]
  N --> O["qa-plan-gap-miner XF proposal"]
  O --> J
  F --> P["Dashboard"]
  I --> P
  K --> P
  M --> P
```

### Incremental and failure semantics

- Page identity is Confluence page ID; a title/feature key is metadata, not identity.
- Version identity is `(page_id, page_version)`. Attachment identity is `(attachment_id, attachment_version, sha256)`.
- A manifest commit is atomic: download and conversion complete in a temporary directory, hashes validate, then the version directory is renamed into place and the root manifest is replaced.
- Failed pages remain at their prior good version and receive a failure record. One failed attachment does not corrupt unrelated pages.
- Deleted or restricted remote pages are tombstoned in the manifest; historical content is preserved and never recursively deleted by sync.
- An unchanged rerun performs zero version writes and zero attachment downloads. It may regenerate a missing derived index from mirrored files.
- Release discovery is frozen before parallel processing; every discovered page receives exactly one terminal inventory disposition even when its processing fails.
- Worker completion order cannot affect manifest bytes or artifact ordering. The single writer sorts by stable page/attachment identity before atomic commit.
- Interrupted and partial runs preserve their queue/event records and can resume or retry by run ID.
- All generated records include `artifact_id`, `source_id`, `source_snapshot_id`, `first_seen_at`, `available_at`, `content_sha256`, and lineage.

## On-disk model

```text
knowledge/
  sources/confluence-feature/
    manifest.json
    snapshots/<snapshot-id>.json
    pages/<page-id>/versions/<page-version>/
      source.json
      page.md
      attachments.json
      converted/<attachment-id>-v<version>.xmindmark.md
      classification.json
      facets.json
  staging/confluence-feature/<feature-key>/<proposal-digest>/
    proposal.json
    article.md
    lineage.json
    shadow-eval.json
  domain/
  operational/
  cross_functional/
  feedback/events.jsonl
  indexes/
    artifacts.json
    retrieval.json
    lineage.json
  .cache/blobs/sha256/              # gitignored

output/strategy-knowledge/confluence-sync/<run-id>/
  run.json
  queue.json
  events.jsonl
  summary.json
  failures/<artifact-id>.json

skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/
  corpus/<feature-key>/
    case.json
    source-manifest.json
    source.xmindmark.md
    coverage-obligations.json
    reference-plan.md
    normalization.json
    adjudication.json
  candidates/<feature-key>/
  cases/
    phase0-retrieval.json
    phase45-retrieval.json
    golden-plans.json
  baselines/
  lib/
  scripts/run-suite.mjs

output/eval-harness/knowledge-corpus/<run-id>/
  run.json
  retrieval-phase0.json
  retrieval-phase45.json
  golden-plans.json
  eval-report.json
  eval-report.md
  eval-report.html
  traces/<case-id>.json
```

The runtime canonical knowledge root is repository-root `knowledge/`. Stage 0 migrates the useful files currently under `skills/strategy-knowledge/knowledge/` with explicit digest checks, then removes the ambiguous second root only after verifying no content loss.

## Artifact and article contracts

### Source artifact record

```json
{
  "artifact_id": "confluence:cqt-feature-qa:6063915396:v17",
  "kind": "confluence-page",
  "source_id": "cqt-feature-qa",
  "page_id": "6063915396",
  "page_version": 17,
  "feature_keys": ["BCIN-7289"],
  "available_at": "2026-06-30T10:00:00Z",
  "content_sha256": "...",
  "status": "mirrored",
  "lineage": []
}
```

### Curated knowledge frontmatter additions

```yaml
artifact_id: knowledge:domain:workstation-report-editor-session-recovery
schema_version: 2
status: approved
available_at: 2026-06-30T10:00:00Z
source_snapshot_id: cqt-feature-qa-2026-06-30T100000Z
execution_planes: [client, server]
client_surfaces: [workstation-native, workstation-embedded]
backend_components: [intelligence-server]
product_objects: [report, document]
quality_dimensions: [e2e, recovery, regression]
tags: [plane:client, plane:server, surface:workstation-native, backend:intelligence-server, object:report, object:document]
source_artifacts:
  - confluence:cqt-feature-qa:6063915396:v17
```

Valid live statuses are `approved`, `deprecated`, and `superseded`. Staging statuses are `candidate`, `needs-review`, and `rejected`; staging files are never loaded by production retrieval.

### Golden obligation record

Each terminal coverage obligation is independently scorable:

```json
{
  "obligation_id": "BCIN-976:export:privilege-denied",
  "section": "End-to-End Scenarios",
  "path": ["Export from edit", "Privileges", "Export denied"],
  "priority": "P0",
  "expected_outcome": "The action is unavailable or fails with an explicit privilege error without exporting data.",
  "evidence_refs": ["confluence:cqt-feature-qa:6065783262:v12#att6066897309"],
  "credits": ["privilege", "authorization", "export denied"],
  "applicability": "always",
  "adjudication": "approved"
}
```

The normalized `reference-plan.md` uses the current `qa-plan-orchestrator` heading and scenario conventions. `normalization.json` maps every source leaf to a reference-plan scenario or an explicit exclusion reason. This makes the plan comparable without pretending the historical format already matches today’s generator.

## Retrieval and backtest evaluation design

### Isolation rules applied to every case

1. Pin `source_snapshot_id` and `knowledge_snapshot_id`.
2. Set `as_of`; exclude any article with `available_at > as_of`.
3. Exclude articles whose lineage contains the target feature key or a case-declared excluded Jira key.
4. Do not use candidate/staging/rejected/deprecated/superseded content unless the case explicitly tests status filtering.
5. Run with network disabled. All prompts, articles, obligations, and expected judgments are committed fixtures.
6. Record selected and rejected candidates with component scores and a machine-readable reason.
7. Fail the suite if a case lacks a positive label, negative label, cutoff, or pinned snapshot.

### Phase 0 domain/operational retrieval cases

The committed `phase0-retrieval.json` contains at least these cases; expected IDs are resolved against stable article IDs after the initial pilot curation.

| Case ID | Query/evidence fixture | Required behavior | Required negatives | Primary assertion |
|---|---|---|---|---|
| `P0-BCIN-8194-snapshot-subscription` | BCIN-8194 title, Jira summary, capability hints | Retrieve snapshot/subscription privilege, version, scheduling, and output-format knowledge | Same-feature derived article; unrelated multi-selection snapshot article | Required Recall@5 = 1.00; hard-negative hits = 0 |
| `P0-BCIN-8337-advanced-sort` | Advanced sort UI/capability fixture | Retrieve sort capability/parity and sort-state knowledge across relevant clients | View-filter-only sorting article when no view-filter terms exist | Required Recall@5 = 1.00; NDCG@5 >= 0.90 |
| `P0-BCIN-8211-view-filter-sort` | Sortable element-list/view-filter fixture | Retrieve view-filter sort and state persistence knowledge | Generic advanced-sort dialog article with no view-filter applicability | Required Recall@5 = 1.00; hard-negative hits = 0 |
| `P0-BCED-4945-prompt-file-import` | Prompt file import fixture | Retrieve upload/data-transfer, validation, progress, and recovery knowledge | Export-only and unrelated visual-layout articles | Required Recall@5 = 1.00; Precision@5 >= 0.80 |
| `P0-BCIN-2681-system-status-schedule` | System status/schedule fixture | Retrieve locale/time-zone scheduling and backend status operational knowledge | Client-only styling article | Required Recall@5 = 1.00; server facet present |
| `P0-BCIN-7289-embedded-session` | Embedded report editor fixture | Retrieve Workstation embedding, session recovery, save/close, and server-session knowledge | Library-only navigation article | Required Recall@5 = 1.00; both client/server planes represented |
| `P0-BCIN-976-export-privilege-version` | Export-from-edit fixture | Retrieve export format, authorization, version compatibility, and server export knowledge | Generic import article | Required Recall@5 = 1.00; Precision@5 >= 0.80 |
| `P0-one-term-exact` | Single distinctive registry alias | Retrieve the canonical mapped article despite only one query term | Alias-collision article | Rank 1 must be expected artifact |
| `P0-sparse-net-new` | Valid but unsupported net-new feature | Return an explicit empty result and trace, not weak unrelated content | Every catalog article | Selected count = 0 |
| `P0-status-filter` | Query matching approved and deprecated twins | Select only the approved article | Deprecated, superseded, candidate twins | Ineligible hits = 0 |
| `P0-temporal-cutoff` | Historical query with a later perfect-match article | Retrieve only articles available by `as_of` | Future perfect match | Future hits = 0 |
| `P0-same-feature-leak` | Query whose best article was derived from the target feature | Retrieve an older general article or empty result | Target-feature lineage | Same-feature hits = 0 |
| `P0-component-alias` | Query contains `iserver` and `modeling service` | Normalize and score `intelligence-server` and `modeling-service` facets | Unmapped/incorrect server component | Facet mapping accuracy = 1.00 |
| `P0-document-object` | Query explicitly tests a MicroStrategy document | Retrieve document-specific knowledge | Dashboard-only article | `object:document` present in selected result |

Suite gate after pilot calibration: macro Required Recall@5 = `1.00`, macro Precision@5 >= `0.80`, macro NDCG@5 >= `0.90`, status/temporal/same-feature/hard-negative violations = `0`.

### Phase 4.5 cross-functional retrieval cases

| Case ID | Query/evidence fixture | Required behavior | Required negatives | Primary assertion |
|---|---|---|---|---|
| `XF-BCIN-8211-error-dismiss` | Sort interaction with recoverable error | Retrieve error-dialog dismissal/re-entry pattern | Upload security pattern | Required Recall@100 = 1.00; hard-negative hits = 0 |
| `XF-BCIN-8211-synthetic-grid-a11y` | Sortable synthetic grid | Retrieve keyboard/focus/screen-reader grid pattern | Generic color-only visual pattern | Projection validity = 1.00 |
| `XF-BCED-4945-upload-security-recovery` | File import | Retrieve malicious/oversize file, interruption, retry, and partial-state patterns | Export layout pattern | Required Recall@100 = 1.00; Precision >= 0.75 |
| `XF-BCIN-8194-acl-version-localization` | Snapshot/subscription | Retrieve privilege parity, version skew, locale/time-zone/output patterns | Multi-selection pattern with no applicability | Required Recall@100 = 1.00; hard-negative hits = 0 |
| `XF-BCFR-3801-cross-panel-state` | Load-on-demand cross-panel behavior | Retrieve derived-state, re-entry, loading/error, and performance threshold patterns | File-upload pattern | Required Recall@100 = 1.00; Precision >= 0.75 |
| `XF-universal-applicability` | Fixture with applicable and non-applicable universal patterns | Include only universal patterns whose `applies_when` resolves true | Universal pattern with false condition | False-applicability hits = 0 |
| `XF-overlap-boundary` | Same query scored with overlap 1 and 2 | Enforce configured minimum-overlap behavior deterministically | One-token coincidence | Boundary output exactly matches fixture |
| `XF-invalid-projection` | Malformed cross-functional article fixture | Reject before reservoir/auditor input and report schema path | Malformed article | Projection errors = 1; selected malformed = 0 |
| `XF-temporal-cutoff` | Historical fixture plus future perfect match | Apply `available_at` cutoff | Future cross-functional article | Future hits = 0 |
| `XF-same-feature-mined-leak` | Pattern mined from target feature defects/plan | Exclude target-feature lineage | Same-feature pattern | Same-feature hits = 0 |
| `XF-empty-reservoir` | Valid query with no eligible cross-functional articles | Emit explicit empty reservoir with reason | Weak unrelated patterns | Selected count = 0; exit remains successful |

Suite gate: required-pattern recall = `1.00`, selection precision >= `0.75`, schema/projection validity = `1.00`, and temporal/same-feature/hard-negative/applicability violations = `0`. The lower precision threshold reflects Phase 4.5’s deliberate broad reservoir followed by the auditor; auditor disposition accuracy is reported separately and must be `1.00` on labeled fixtures.

### Golden-plan backtest cases

| Feature | Source shape | Coverage emphasis | Admission/result expectation |
|---|---|---|---|
| `BCIN-7289` | Page + XMind | Workstation native/embedded, report editor session, save/close/recovery, server interaction | Approved pilot golden after leaf-to-scenario adjudication |
| `BCIN-976` | Page + XMind | Export formats, privileges, versions, server export path, negative outcomes | Approved pilot golden; extends existing evaluator case |
| `BCFR-3801` | Page + XMind | Cross-panel load-on-demand, performance threshold, state/re-entry/error | Approved pilot golden; extends existing non-user-facing case |
| `BCED-4945` | Page + XMind + image | Prompt file import, file security, progress/cancel/retry, accessibility | Approved pilot golden after image is classified as supporting evidence only |
| `BCIN-2681` | Page + XMind | System status, schedule, locale/time zone, client/server boundary | Approved pilot golden |
| `BCIN-8337` | Summary-only or nonuniform page evidence | Advanced sort capability/parity and regression matrix | Candidate until obligations and normalized plan are manually approved; no automatic gold |
| `BCIN-8194` | Full QA summary, no XMind | Snapshot subscription, permissions, formats, versions, scheduling/localization | Candidate until obligations and normalized plan are manually approved; no automatic gold |
| `BCIN-8211` | Page without XMind | View-filter element sorting, state/error/accessibility | Candidate and retrieval fixture; not gold without adjudication |

Per approved golden case, the evaluator reports:

- P0/P1 obligation recall, overall obligation recall, precision, and F1.
- Section placement and expected-outcome correctness.
- Unsupported scenario rate and duplicate/near-duplicate rate.
- Evidence traceability rate and source/knowledge leakage violations.
- Coverage by execution plane, client surface, backend component, product object, and quality dimension.
- Delta from the committed baseline and cost/token/runtime telemetry when the generator is executed.

Admission gate for a new golden case: 100% source leaves mapped to an obligation/reference scenario or an approved exclusion; 100% obligations have evidence; adjudication status is approved; offline evaluator passes deterministically twice. Regression gate: P0/P1 recall = `1.00`, overall recall does not fall below the per-case committed baseline, unsupported scenario rate <= `0.05`, duplicate rate <= `0.05`, and leakage violations = `0`.

## Dashboard requirements

Build a separate `tools/knowledge-dashboard/`; do not expand the already-large run dashboard. The server binds to `127.0.0.1` by default and uses pure view-model modules over filesystem readers.

### Required views

1. **Overview**
   - Counts by source/live/staging/golden status, artifact kind, execution plane, surface, backend component, product object, and quality dimension.
   - Latest sync delta, failed/tombstoned pages, unconverted attachments, unmapped component mentions, pending reviews.
   - Latest evaluation suite result, baseline delta, and pass/fail gate summary.

2. **Release inventory**
   - One release row with frozen discovered count, terminally accounted count, completeness percentage, page/attachment/XMind counts, queue state counts, retry/blocked counts, and current run status.
   - Drill-down from release → feature page → page version → attachment/XMind → classification → proposal/live/golden disposition.
   - Show worker concurrency, rate-limit/retry history, start/resume time, and deterministic manifest digest.
   - A failed XMind remains visible with diagnostic code, doctor report, repair/waiver lineage, and whether it blocks the release gate.
   - The `26.08` pilot view must prove discovered count = accounted count = artifact-index count for that release.
   - The header exposes a configured-release sync action. It shows discovery/page/attachment/XMind/classification progress and bounded worker utilization, reconnects to active runs, and prevents duplicate starts.

3. **Knowledge artifact explorer**
   - One row for every artifact in `knowledge/indexes/artifacts.json`, including source pages, attachments, XMindMark, staging proposals, live articles, and golden artifacts.
   - Filters for status, source, feature, kind, plane, surface, backend component, product object (including `document`), quality dimension, and availability date.
   - Detail view with exact content, hashes, source/version metadata, structured facets and derived tags, lineage graph, source-to-proposal-to-live/golden links, retrieval history, and reviewer feedback.
   - Generated source/normalized/proposal/reference-plan/evaluation artifacts are selectable and safely previewable by stable artifact ID and digest.
   - Safe rendering: path confinement, escaped untrusted markup, size limits, and no arbitrary filesystem path endpoint.

4. **Evaluation results**
   - Suite/run selector, overall gates, per-case matrix, current/baseline delta, metrics, trace, and linked output artifacts.
   - Phase 0 and Phase 4.5 drill-down shows query tokens/facets, eligible catalog, selected/rejected results, component scores, and rejection reason.
   - Golden drill-down shows obligation coverage, missing/extra scenarios, section mismatch, adjudication, facet coverage, and generated/reference plan side by side.

5. **Retrieval lab**
   - Run Phase 0 or Phase 4.5 retrieval against a pinned snapshot with an explicit `as_of` date.
   - Show ranking explanations and status/temporal/lineage filtering.
   - Save a reproducible lab case as a candidate fixture; it does not change thresholds automatically.

6. **Feedback queue**
   - Append relevance, facet correction, duplicate/supersede, approve/reject, XF-generalization, and golden-mapping events to `knowledge/feedback/events.jsonl`.
   - Display pending/applied/rejected state and the resulting evaluation delta.
   - The dashboard cannot directly edit or publish an article. `apply-feedback` validates one event, writes through the owning skill, rebuilds indexes, runs affected cases, and records the application result.
   - `Approve selected` and free-text feedback append immutable digest-bound events for the currently previewed artifact; a later digest makes the approval stale.

### API contract

| Endpoint | Purpose |
|---|---|
| `GET /api/summary` | Corpus, sync, review, and latest-evaluation counts |
| `GET /api/releases` | Release inventory and completeness summaries |
| `GET /api/releases/:releaseId` | Frozen manifest, queue/worker state, failures, and artifact dispositions |
| `POST /api/sync-runs` | Start one configured source/release sync and reject duplicate active runs |
| `GET /api/sync-runs/:runId` | Report monotonic queue progress, worker use, failures, and terminal state |
| `POST /api/sync-runs/:runId/resume` | Resume incomplete items idempotently |
| `POST /api/sync-runs/:runId/retry-failed` | Retry eligible failures without repeating completed work |
| `GET /api/artifacts` | Filtered/paginated artifact list |
| `GET /api/artifacts/:artifactId` | Confined artifact detail and lineage |
| `GET /api/artifacts/:artifactId/preview` | Confined escaped preview for one indexed artifact digest |
| `GET /api/eval-runs` | Evaluation run index |
| `GET /api/eval-runs/:runId` | Suite and per-case results |
| `GET /api/eval-runs/:runId/cases/:caseId` | Full trace and linked artifacts |
| `POST /api/retrieval-lab` | Execute deterministic local retrieval against a pinned snapshot |
| `POST /api/feedback` | Append a schema-valid feedback event only |

## Decisions likely to change

| Decision | Current choice | Revisit trigger | Evidence needed |
|---|---|---|---|
| Raw attachment persistence | Gitignored SHA-256 local cache; tracked normalized text/hashes | Backtests require byte-identical parser replay across machines | Repository size, licensing review, CI artifact-store availability |
| Production publish policy | Approval required for semantic changes | Shadow evaluation shows safe high-confidence auto-promotion | At least 50 reviewed proposals with zero harmful auto-merge candidates |
| Backend component registry | Controlled open registry with aliases and lifecycle | Enterprise service taxonomy is available elsewhere | Authoritative service inventory and ownership map |
| Retrieval engine | Extend deterministic catalog/ranking first | Labeled cases plateau below gates | Error analysis showing lexical/facet ranking cannot meet cases |
| Golden source minimum | Human-approved obligations; XMind optional | Summary-only normalization proves reliable | Inter-reviewer agreement on at least 20 summary-only candidates |
| Dashboard implementation | Dedicated static UI + small Node server | Shared component package emerges from run dashboard refactor | Measured reuse benefit without coupling data contracts |
| Golden thresholds | Fixed safety gates plus per-case non-regression baselines | Pilot calibration shows systematic label/evaluator mismatch | Adjudicated pilot results and evaluator calibration report |
| Confluence traversal | Configured root with release/feature title patterns | Hierarchy stops following release-folder convention | Source manifest showing missed/misclassified pages |
| Worker concurrency | Fixed default 4 page / 2 attachment / 2 XMind workers | Rate-limit telemetry or resource measurements show sustained under/over-utilization | Queue throughput, `429` rate, memory/CPU peaks, deterministic replay |
| Pilot release | `26.08`, resolved by title beneath configured root | Operator selects a more representative complete release before Stage 1 starts | Release size, XMind/summary/document mix, source access health |

## Assumptions and open questions

- Confluence page IDs and attachment IDs are stable identities; versions and update times are available or can be added to `lib/confluence/read-client.mjs`.
- “Offline” means evaluation and browsing work without network after a successful sync. The sync itself naturally requires Confluence access.
- The source tree is team-owned evidence, but it is not uniformly current or approved enough to enter live retrieval without review.
- `document` refers to the MicroStrategy product object and is therefore included in `product_objects`; attached Word/PDF-like files are independently classified as `document-file` source artifacts.
- Existing production knowledge keeps working during migration through a compatibility projection and one canonical root.
- Initial server component values are a seed, not a claim of completeness. Unknown backend services remain visible for review.
- Baseline golden scores are committed only after the pilot obligations are adjudicated; safety gates are non-negotiable from the first run.
- The `26.08` page count is frozen at sync discovery time. The earlier observation of 17 children is informational and not an acceptance constant.
- “Documentation sync-up” means command help, config examples, all three owning `SKILL.md` files, operator/recovery runbooks, benchmark/dashboard documentation, and verification links agree with implemented behavior.

## Out of scope

- Writing back to Confluence or changing source page permissions.
- Automatically declaring every QA summary or XMind a golden plan.
- Replacing Jira, GitHub, Figma, or sibling-plan evidence collection in `qa-plan-orchestrator`.
- Adding a vector database or hosted search service before deterministic labeled evaluation proves it necessary.
- Allowing the dashboard to mutate live Markdown or bypass skill ownership.
- Migrating the existing run dashboard.
- Adding GitHub Actions; Jenkins remains the scheduled execution environment.

## Stage delivery

Each stage uses a dedicated `codex/confluence-knowledge-corpus-s<N>` branch based on the latest `origin/main`. After its automated checks, eyeball evidence, and coverage map pass, that stage is committed, pushed, opened as a PR targeting `main`, and merged before the next stage branch is created. The original integration branch name, `codex/confluence-knowledge-corpus`, is retained only as historical plan context and is not the delivery target after the operator's explicit direct-to-main instruction.

## Stages

### Stage 0 — Canonical root, config contract, and facet taxonomy

**Milestone:** The default Confluence source resolves from committed config with no root-page CLI input; repository-root `knowledge/` is the only runtime knowledge root; structured facets and compatibility-tag projection validate deterministically.

**Exit gate:** `stage-done` confirms all Stage 0 automated checks pass, the config/taxonomy evidence contains no unresolved item, and digest comparison proves the root migration loses no article or template. `--root-page-id` rejection and `object:document`/server alias projection are mandatory demonstrations.

**Branch:** `codex/confluence-knowledge-corpus-s0`

**Files touched:**

- Create `skills/strategy-knowledge/config/confluence-sources.json`
- Create `skills/strategy-knowledge/config/backend-components.json`
- Create `skills/strategy-knowledge/scripts/lib/config/sourceRegistry.mjs`
- Create `skills/strategy-knowledge/scripts/lib/article-schema/facetRegistry.mjs`
- Create `skills/strategy-knowledge/scripts/lib/article-schema/tagProjection.mjs`
- Create `skills/strategy-knowledge/scripts/test/config/sourceRegistry.test.mjs`
- Create `skills/strategy-knowledge/scripts/test/article-schema/facetRegistry.test.mjs`
- Create `skills/strategy-knowledge/scripts/test/article-schema/tagProjection.test.mjs`
- Create `skills/strategy-knowledge/references/offline-corpus-contract.md`
- Modify `skills/strategy-knowledge/scripts/run.sh`
- Modify `skills/strategy-knowledge/SKILL.md`
- Modify `lib/wiki-retrieval.mjs`
- Move useful content from `skills/strategy-knowledge/knowledge/` into canonical `knowledge/` with digest-preserving history
- Modify catalog/schema tests affected by canonical root and structured facets

**Tasks:**

- [x] Write failing source-registry tests for default source, named source, invalid duplicate IDs, missing root ID, `--show-config`, and rejected `--root-page-id`.
- [x] Implement pure `loadSourceRegistry`, `resolveSource`, and `validateSourceRegistry`; keep filesystem reads in a thin command boundary.
- [x] Write failing facet tests for all six facet families, unknown values, component aliases, lifecycle status, and deterministic flat-tag projection.
- [x] Implement the open backend registry and preserve unknown mentions without silently canonicalizing them.
- [x] Add `document` to product objects and `document-file` to source artifact kinds.
- [x] Inventory both current knowledge roots by relative path and SHA-256; migrate unique content and fail on semantic/path conflicts.
- [x] Make every runtime path resolver use only repository-root `knowledge`; remove all Markdown from the retired second root after the digest inventory is identical.
- [x] Update skill documentation and help output with the no-argument sync contract and governance boundary.

**Verification — automated:**

| Check | Command | Expected evidence |
|---|---|---|
| Config and taxonomy unit tests | `npx vitest run skills/strategy-knowledge/scripts/test/config/sourceRegistry.test.mjs skills/strategy-knowledge/scripts/test/article-schema/facetRegistry.test.mjs skills/strategy-knowledge/scripts/test/article-schema/tagProjection.test.mjs` | Exit 0; default ID/root, alias projection, unknown mention, and document cases pass |
| Resolved config is offline/read-only | `bash skills/strategy-knowledge/scripts/run.sh sync-confluence --show-config > output/verification/confluence-corpus/s0/resolved-source.json` | Exit 0; JSON contains source `cqt-feature-qa` and root `4895441192` |
| Root override is impossible | `bash skills/strategy-knowledge/scripts/run.sh sync-confluence --root-page-id 123 > output/verification/confluence-corpus/s0/root-override.txt 2>&1; test $? -eq 1` | Exit 0 for assertion; output says roots are config-owned |
| Knowledge-root migration | `node skills/strategy-knowledge/scripts/verify-knowledge-root.mjs --evidence output/verification/confluence-corpus/s0/root-migration.json` | Exit 0; one canonical root, zero missing/conflicting digests |
| Existing retrieval regression | `npx vitest run lib/tests/wiki-retrieval.test.mjs skills/strategy-knowledge/scripts/test` | Exit 0 |

**Verification — eyeball:**

| Check | Evidence | Good looks like |
|---|---|---|
| Config clarity | `output/verification/confluence-corpus/s0/resolved-source.json` | Root comes only from config; no credentials or local absolute paths |
| Taxonomy review | `output/verification/confluence-corpus/s0/facet-taxonomy.md` | Server is an execution plane; iServer/Modeling Service are components; document is a product object; source artifacts are separate |
| Migration review | `output/verification/confluence-corpus/s0/root-migration.json` | Every old relative path maps to a canonical destination and digest; no silent overwrite |

**Coverage map:** config ownership → config/unit/help tests; server/document taxonomy → registry/projection tests and rendered taxonomy; canonical root → digest verifier and existing retrieval regression.

### Stage 1 — Incremental Confluence discovery and immutable source mirror

**Milestone:** The no-argument or release-scoped sync freezes a complete discovery manifest, processes pages and attachments through the configured bounded worker queue, resumes interrupted work, writes atomic versioned source records, downloads only changed attachments, and produces deterministic snapshot/delta/run manifests.

**Exit gate:** `stage-done` confirms the full configured `26.08` release is source-inventoried: frozen discovered count equals terminally accounted count, every page body and attachment manifest is mirrored, no page/attachment mirror failure is unresolved, bounded-concurrency/resume tests pass, an unchanged second release run reports zero writes/downloads, and a simulated failure preserves the previous good snapshot.

**Branch:** `codex/confluence-knowledge-corpus-s1`

**Files touched:**

- Modify `lib/confluence/read-client.mjs`
- Create/modify `lib/confluence/tests/read-client.test.mjs`
- Create `skills/strategy-knowledge/scripts/lib/confluence-sync/discovery.mjs`
- Create `skills/strategy-knowledge/scripts/lib/confluence-sync/pageIdentity.mjs`
- Create `skills/strategy-knowledge/scripts/lib/confluence-sync/manifest.mjs`
- Create `skills/strategy-knowledge/scripts/lib/confluence-sync/mirror.mjs`
- Create `skills/strategy-knowledge/scripts/lib/confluence-sync/queueState.mjs`
- Create `skills/strategy-knowledge/scripts/lib/confluence-sync/workerPool.mjs`
- Create `skills/strategy-knowledge/scripts/lib/confluence-sync/writeCoordinator.mjs`
- Create `skills/strategy-knowledge/scripts/lib/confluence-sync/retryPolicy.mjs`
- Create `skills/strategy-knowledge/scripts/lib/confluence-sync/syncCommand.mjs`
- Create `skills/strategy-knowledge/scripts/test/confluence-sync/discovery.test.mjs`
- Create `skills/strategy-knowledge/scripts/test/confluence-sync/manifest.test.mjs`
- Create `skills/strategy-knowledge/scripts/test/confluence-sync/mirror.test.mjs`
- Create `skills/strategy-knowledge/scripts/test/confluence-sync/queueState.test.mjs`
- Create `skills/strategy-knowledge/scripts/test/confluence-sync/workerPool.test.mjs`
- Create `skills/strategy-knowledge/scripts/test/confluence-sync/writeCoordinator.test.mjs`
- Create `skills/strategy-knowledge/scripts/test/confluence-sync/retryPolicy.test.mjs`
- Create `skills/strategy-knowledge/scripts/test/helpers/run-interrupted-release.mjs`
- Create `skills/strategy-knowledge/scripts/test/fixtures/confluence-tree/`
- Modify `skills/strategy-knowledge/scripts/run.sh`
- Modify `.gitignore`

**Tasks:**

- [x] Extend the read client with page version, created/updated timestamp, ancestor, attachment version, MIME, and digest-safe streaming metadata.
- [x] Write failing discovery tests for release folders, feature pages, summary-only pages, sparse pages, exclusions, pagination, moves/renames, restricted pages, and tombstones.
- [x] Implement discovery as pure page-record transformations over an I/O iterator.
- [x] Freeze the release page list before workers start; preserve the frozen discovered count and page IDs even if a later item fails.
- [x] Write failing mirror tests for first sync, delta sync, unchanged sync, attachment version change, atomic failure, interrupted temp data, and manifest recovery.
- [x] Implement content-addressed raw blob caching, tracked page/metadata/converted slots, atomic manifest replacement, and snapshot IDs.
- [x] Write failing worker tests proving page concurrency never exceeds 4, attachment concurrency never exceeds 2, a page’s steps remain ordered, and completion timing cannot change manifest bytes.
- [x] Implement a bounded worker pool with injected clock/backoff dependencies and a single sorted write coordinator.
- [x] Persist the queue after every state transition through atomic replacement; implement `--resume <run-id>` and `--retry-failed <run-id>` without repeating completed work.
- [x] Honor `Retry-After` for `429`/transient `5xx`, cap attempts/backoff from config, and classify terminal failures.
- [x] Emit both human Markdown and machine JSON delta summaries, including new/changed/unchanged/failed/tombstoned counts.
- [x] Add `--dry-run`, `--feature`, `--release`, `--source`, `--resume`, and `--retry-failed`; ensure none changes config ownership.

**Verification — automated:**

| Check | Command | Expected evidence |
|---|---|---|
| Discovery/mirror/queue tests | `npx vitest run lib/confluence/tests/read-client.test.mjs skills/strategy-knowledge/scripts/test/confluence-sync` | Exit 0; pagination, versions, delta, tombstone, atomic failure, bounded concurrency, deterministic writer, retry, and resume cases pass |
| Offline fixture first run | `bash skills/strategy-knowledge/scripts/run.sh sync-confluence --config skills/strategy-knowledge/scripts/test/fixtures/confluence-tree/source-config.json --fixture skills/strategy-knowledge/scripts/test/fixtures/confluence-tree --output output/verification/confluence-corpus/s1/mirror-first` | Exit 0; expected page/version/attachment counts match fixture |
| Offline fixture idempotence | `bash skills/strategy-knowledge/scripts/run.sh sync-confluence --config skills/strategy-knowledge/scripts/test/fixtures/confluence-tree/source-config.json --fixture skills/strategy-knowledge/scripts/test/fixtures/confluence-tree --output output/verification/confluence-corpus/s1/mirror-first --report output/verification/confluence-corpus/s1/mirror-second.json` | Exit 0; writes = 0 and downloads = 0 |
| Live release inventory | `bash skills/strategy-knowledge/scripts/run.sh sync-confluence --release 26.08 --report output/verification/confluence-corpus/s1/release-26.08-first.json` | Exit 0; frozen discovered count equals terminally accounted/page-body/attachment-manifest counts and unresolved mirror failures = 0 |
| Live release idempotence | `bash skills/strategy-knowledge/scripts/run.sh sync-confluence --release 26.08 --report output/verification/confluence-corpus/s1/release-26.08-second.json` | Exit 0; discovered IDs/digest unchanged, writes = 0, and downloads = 0 |
| Interrupted release resume | `node skills/strategy-knowledge/scripts/test/helpers/run-interrupted-release.mjs --release 26.08 --evidence output/verification/confluence-corpus/s1/release-resume.json` | Exit 0; completed items are not repeated and final manifest equals uninterrupted fixture digest |

**Verification — eyeball:**

| Check | Evidence | Good looks like |
|---|---|---|
| Release completeness | `output/verification/confluence-corpus/s1/release-26.08-first.json` | Every frozen release child has page/version, attachment metadata, terminal queue state, and local derived paths; no child disappears because of worker failure |
| Atomic failure | `output/verification/confluence-corpus/s1/atomic-failure.md` | Injected failed version is recorded while the previous good snapshot remains readable |
| Delta readability | `output/verification/confluence-corpus/s1/delta-report.md` | A reviewer can identify exactly what arrived, changed, failed, or was tombstoned |
| Parallelism/resume | `output/verification/confluence-corpus/s1/release-resume.json` | Observed maxima stay within 4 page/2 attachment workers and resume skips already-complete items |

**Coverage map:** configured release traversal → frozen-manifest fixture/live release; bounded parallelism → worker/retry tests and observed maxima; resumability → interrupted-run digest parity; incremental behavior → release idempotence; failure safety → injected failure evidence; immutable provenance → single-writer manifest assertions.

### Stage 2 — Shared secure XMind and attachment ingestion

**Milestone:** Every mirrored attachment in a release is safely classified; supported XMind variants convert through one shared hardened implementation; failures produce durable diagnostics and can be retried, repaired, or explicitly waived without overwriting source; absent, malformed, oversized, and unsupported files never corrupt sibling work.

**Exit gate:** `stage-done` confirms existing orchestrator XMind behavior remains compatible, both observed XMind MIME variants convert, all bomb/limit fixtures are rejected, a no-XMind summary page completes successfully, partial-run behavior preserves successful siblings, and the full `26.08` release has zero unresolved XMind failures—each XMind is converted, repaired, or covered by an approved source-corrupt waiver.

**Branch:** `codex/confluence-knowledge-corpus-s2`

**Files touched:**

- Create `lib/xmind/archive.mjs`
- Create `lib/xmind/convert.mjs`
- Create `lib/xmind/limits.mjs`
- Create `lib/xmind/worker.mjs`
- Create `lib/xmind/diagnose.mjs`
- Create `lib/xmind/repair.mjs`
- Create `lib/xmind/tests/archive.test.mjs`
- Create `lib/xmind/tests/convert.test.mjs`
- Create `lib/xmind/tests/diagnose.test.mjs`
- Create `lib/xmind/tests/repair.test.mjs`
- Modify `skills/qa-plan-orchestrator/scripts/lib/sibling/xmindArchive.mjs` to compatibility-export shared functions
- Modify `skills/qa-plan-orchestrator/scripts/lib/sibling/xmindConvert.mjs` to compatibility-export shared functions
- Modify existing sibling XMind tests
- Create `skills/strategy-knowledge/scripts/lib/confluence-sync/attachmentClassifier.mjs`
- Create `skills/strategy-knowledge/scripts/lib/confluence-sync/attachmentIngest.mjs`
- Create `skills/strategy-knowledge/scripts/lib/confluence-sync/xmindDoctorCommand.mjs`
- Create `skills/strategy-knowledge/scripts/lib/confluence-sync/xmindRepairCommand.mjs`
- Create `skills/strategy-knowledge/scripts/lib/confluence-sync/sourceCorruptWaiver.mjs`
- Create `skills/strategy-knowledge/scripts/test/confluence-sync/attachmentIngest.test.mjs`
- Create `skills/strategy-knowledge/scripts/test/confluence-sync/xmindRecovery.test.mjs`
- Add XMind/no-XMind/malformed/unsupported fixtures

**Tasks:**

- [x] Move current archive limits and worker resource controls into shared pure/config modules without changing their values.
- [x] Preserve current limits: 25 MB compressed, 100 MB uncompressed, 2,000 entries, 8 path segments, 2 MB converted output, and 15-second worker deadline unless existing tests document a stricter value.
- [x] Write failing tests for both observed MIME variants, extension fallback, XMind 8/Zen shapes, path traversal, symlink/archive bomb, malformed ZIP/XML/JSON, timeout, no-XMind, image, and document-file attachments.
- [x] Implement one conversion result union: `converted`, `unsupported`, `rejected`, `failed`, or `absent`, always with reason, failure code, hashes, and release-gate impact.
- [x] Write failing recovery tests for truncated re-download, unchanged corrupt bytes, legacy parser fallback, encrypted input, security-limit refusal, doctor read-only behavior, derived repair lineage, waiver approval, and partial exit code `3` with successful siblings committed.
- [x] Implement `xmind-doctor` to emit a read-only JSON/Markdown diagnosis covering version/MIME/magic/size/hash/archive representation/limit result.
- [x] Implement `repair-xmind` to validate a user-provided absolute file, convert it through the same hardened path, and record a derived artifact with `repairs`/`supersedes` lineage without changing the source digest.
- [x] Implement digest-bound source-corrupt waivers; a stale waiver cannot resolve a newly changed attachment.
- [x] Keep raw input in the content-addressed cache; track only normalized XMindMark and metadata.
- [x] Prove compatibility through existing sibling ingestion tests.
- [x] Re-run the full `26.08` release after remediation and require zero unresolved XMind failures.

**Verification — automated:**

| Check | Command | Expected evidence |
|---|---|---|
| Shared conversion and security | `npx vitest run lib/xmind/tests skills/strategy-knowledge/scripts/test/confluence-sync/attachmentIngest.test.mjs` | Exit 0; valid formats convert and all malicious/limit fixtures reject with expected codes |
| Orchestrator compatibility | `npx vitest run skills/qa-plan-orchestrator/scripts/test/sibling/xmindArchive.test.mjs skills/qa-plan-orchestrator/scripts/test/sibling/xmindConvert.test.mjs` | Exit 0; no behavior regression |
| Observed MIME canaries | `bash skills/strategy-knowledge/scripts/run.sh sync-confluence --feature BCIN-7289 --report output/verification/confluence-corpus/s2/bcin-7289.json && bash skills/strategy-knowledge/scripts/run.sh sync-confluence --feature F43011 --report output/verification/confluence-corpus/s2/f43011.json` | Exit 0; both attachments are `converted` |
| No-XMind canary | `bash skills/strategy-knowledge/scripts/run.sh sync-confluence --feature BCIN-8194 --report output/verification/confluence-corpus/s2/bcin-8194.json` | Exit 0; page body mirrored and attachment state is `absent`, not failed |
| Partial/recovery contract | `npx vitest run skills/strategy-knowledge/scripts/test/confluence-sync/xmindRecovery.test.mjs` | Exit 0; failed fixture returns partial/3, siblings commit, retry/repair/waiver rules and source immutability pass |
| Full release conversion | `bash skills/strategy-knowledge/scripts/run.sh sync-confluence --release 26.08 --report output/verification/confluence-corpus/s2/release-26.08-xmind.json` | Exit 0; eligible XMind count equals converted + repaired + approved-waiver count and unresolved = 0 |

**Verification — eyeball:**

| Check | Evidence | Good looks like |
|---|---|---|
| Converted tree | `output/verification/confluence-corpus/s2/bcin-7289.xmindmark.md` | Human-readable hierarchy, stable node paths, no binary/control garbage |
| Rejection report | `output/verification/confluence-corpus/s2/security-rejections.md` | Every rejected fixture names the violated limit without exposing raw unsafe content |
| Summary-only behavior | `output/verification/confluence-corpus/s2/bcin-8194.json` | Page remains a usable QA-summary artifact despite no XMind |
| Recovery dossier | `output/verification/confluence-corpus/s2/xmind-recovery.md` | Original failure, re-download/doctor result, repair or waiver, immutable source hash, and final gate state are traceable |
| Release XMind inventory | `output/verification/confluence-corpus/s2/release-26.08-xmind.json` | Every release attachment is classified and no XMind failure is silently omitted or unresolved |

**Coverage map:** safe XMind reuse → shared/orchestrator tests; heterogeneous attachments → MIME/kind cases; summary-only support → BCIN-8194 canary; hostile archives → security fixtures; partial-run safety → sibling-commit/exit-code test; diagnosis/repair → recovery fixtures/dossier; release completeness → `26.08` XMind inventory parity.

### Stage 3 — Classification, structured facets, staging, and governed domain fusion

**Milestone:** Changed source versions deterministically become typed artifacts and reviewable knowledge proposals with structured facets, deduplication/conflict analysis, shadow retrieval evidence, and guarded publication into domain/operational namespaces; the complete `26.08` release is visible in the knowledge inventory regardless of whether each page is publishable.

**Exit gate:** `stage-done` confirms every page frozen in the `26.08` release manifest has an indexed source artifact, classification, attachment/XMind status, and explicit knowledge disposition (`staged`, `approved`, `rejected`, `not-eligible`, or `needs-review`); discovered/accounted/indexed counts match, all proposed facets validate, staging is invisible to production retrieval, an approved event publishes exactly one article, and an unapproved/conflicting proposal cannot publish.

**Branch:** `codex/confluence-knowledge-corpus-s3`

**Files touched:**

- Create `skills/strategy-knowledge/scripts/lib/corpus/pageClassifier.mjs`
- Create `skills/strategy-knowledge/scripts/lib/corpus/facetExtractor.mjs`
- Create `skills/strategy-knowledge/scripts/lib/corpus/proposalBuilder.mjs`
- Create `skills/strategy-knowledge/scripts/lib/corpus/deduplicate.mjs`
- Create `skills/strategy-knowledge/scripts/lib/corpus/fusionPolicy.mjs`
- Create `skills/strategy-knowledge/scripts/lib/corpus/publishProposal.mjs`
- Create `skills/strategy-knowledge/scripts/lib/corpus/artifactIndex.mjs`
- Create `skills/strategy-knowledge/scripts/lib/corpus/lineageIndex.mjs`
- Create `skills/strategy-knowledge/scripts/lib/corpus/releaseInventory.mjs`
- Create `skills/strategy-knowledge/scripts/verify-release-inventory.mjs`
- Create corresponding tests under `skills/strategy-knowledge/scripts/test/corpus/`
- Modify `skills/strategy-knowledge/scripts/lib/article-schema/`
- Modify `skills/strategy-knowledge/scripts/lib/catalogBuilder.mjs`
- Modify `lib/wiki-retrieval.mjs`
- Modify `skills/qa-plan-orchestrator/scripts/lib/orchestration/wikiKnowledgeRetrieval.mjs`
- Create `knowledge/feedback/events.jsonl`
- Modify strategy-knowledge documentation and command routing

**Tasks:**

- [x] Define page classes: `release-folder`, `feature-qa-plan`, `feature-qa-summary`, `feature-supporting-material`, `sparse`, `excluded`, and `unclassified`.
- [x] Write labeled classification fixtures from BCIN-7289, BCIN-8194, BCIN-8337, BCED-4945, F43011, and a sparse page.
- [x] Extract facets through deterministic registries/aliases first; preserve evidence spans and unmapped mentions for any later model-assisted suggestion.
- [x] Build stable proposal IDs and semantic digests; compare against live articles by lineage, facet key, and content similarity.
- [x] Mark proposal disposition `new`, `merge`, `supersede`, `duplicate`, `conflict`, or `needs-review`; never resolve a conflict automatically.
- [x] Index source, staging, live, and golden artifacts with stable IDs and lineage.
- [x] Build a release inventory rollup that accounts for every frozen page ID and distinguishes source completeness from publication eligibility.
- [x] Add `available_at`, status, structured facet filters, source snapshot, and compatibility tags to the catalog.
- [x] Make staging and non-approved statuses impossible to load in Phase 0 production retrieval.
- [x] Implement append-only approval/rejection events and `apply-feedback`; an event must match the proposal digest it reviewed.
- [x] Publish approved domain/operational proposals atomically, rebuild indexes, and run affected shadow cases before success.

**Verification — automated:**

| Check | Command | Expected evidence |
|---|---|---|
| Classification/facet/fusion tests | `npx vitest run skills/strategy-knowledge/scripts/test/corpus skills/strategy-knowledge/scripts/test/article-schema` | Exit 0; labeled pages, aliases, conflicts, status, and publish guards pass |
| Catalog/retrieval status isolation | `npx vitest run skills/strategy-knowledge/scripts/test/catalog/catalogBuilder.test.mjs lib/tests/wiki-retrieval.test.mjs skills/qa-plan-orchestrator/scripts/test/phase0/wikiKnowledgeRetrieval.test.mjs` | Exit 0; staging/deprecated/future articles cannot enter production results |
| Pilot staging | `bash skills/strategy-knowledge/scripts/run.sh sync-confluence --feature BCIN-7289 --report output/verification/confluence-corpus/s3/staging.json` | Exit 0; proposals exist only under staging and artifact index |
| Approval guard | `node skills/strategy-knowledge/scripts/test/helpers/run-publish-guard.mjs --evidence output/verification/confluence-corpus/s3/publish-guard.json` | Exit 0; approved digest publishes; missing/stale/conflicting approval rejects |
| Release knowledge inventory | `node skills/strategy-knowledge/scripts/verify-release-inventory.mjs --release 26.08 --evidence output/verification/confluence-corpus/s3/release-26.08-inventory.json` | Exit 0; frozen discovered = accounted = indexed counts; every page has classification and explicit knowledge disposition; unresolved source/XMind failures = 0 |

**Verification — eyeball:**

| Check | Evidence | Good looks like |
|---|---|---|
| Classification set | `output/verification/confluence-corpus/s3/classification-gallery.md` | Heterogeneous source pages have justified classes and evidence spans |
| Facet review | `output/verification/confluence-corpus/s3/facet-gallery.md` | Server/component/surface/object distinctions are correct; document and unknown service handling are visible |
| Fusion review | `output/verification/confluence-corpus/s3/staging.json` | Reviewer can trace source → proposed article → duplicate/conflict decision → shadow result |
| Release inventory review | `output/verification/confluence-corpus/s3/release-26.08-inventory.json` | Every release page is visible even when not eligible for live knowledge; no count or disposition is blank |

**Coverage map:** source heterogeneity → classification gallery/tests; full-release accounting → release inventory parity; server/document taxonomy → facet fixtures; knowledge poisoning prevention → status/publish guards; retrieval compatibility → catalog/orchestrator regressions.

### Stage 4 — Cross-functional ownership bridge through qa-plan-gap-miner

**Milestone:** Generalizable gaps found by comparing generated and approved reference plans become reviewable cross-functional proposals through `qa-plan-gap-miner`, validate against the cross-functional schema/projection, and enter Phase 4.5 only after approval.

**Exit gate:** `stage-done` confirms a labeled plan-gap fixture produces the expected XF proposal, feature-specific gaps are rejected, direct strategy-knowledge publication is impossible, and the approved article projects into a valid Phase 4.5 reservoir record.

**Branch:** `codex/confluence-knowledge-corpus-s4`

**Files touched:**

- Modify `skills/qa-plan-gap-miner/SKILL.md`
- Modify `skills/qa-plan-gap-miner/scripts/run.sh`
- Create `skills/qa-plan-gap-miner/scripts/lib/comparisonPromotion.mjs`
- Create `skills/qa-plan-gap-miner/scripts/lib/generalizability.mjs`
- Create `skills/qa-plan-gap-miner/scripts/test/comparisonPromotion.test.mjs`
- Create `skills/qa-plan-gap-miner/scripts/test/generalizability.test.mjs`
- Add labeled plan-comparison fixtures
- Modify `skills/strategy-knowledge/scripts/lib/corpus/publishProposal.mjs` to delegate XF ownership
- Modify `skills/qa-plan-orchestrator/scripts/lib/orchestration/resolveXfReservoir.mjs`
- Modify Phase 4.5 projection/schema tests

**Tasks:**

- [x] Add an explicit gap-miner input contract for approved `plan_comparison.json` rows plus source feature, evidence, substitution slots, and reviewer disposition.
- [x] Label generalizable versus feature-specific gaps and require a reusable behavior/risk statement with no source-specific object IDs, selectors, or environment details.
- [x] Generate staged XF articles only through gap miner; attach source/golden lineage and `available_at`.
- [x] Validate `applies_when`, substitution schema, canonical layer, tags/facets, and projection before staging.
- [x] Require a separate approval event to publish; retain `qa-plan-gap-miner` as owner of the final namespace.
- [x] Make strategy-knowledge reject any attempt to directly compile/publish `cross_functional` content.
- [x] Add temporal/status/lineage filters to Phase 4.5 reservoir resolution.

**Verification — automated:**

| Check | Command | Expected evidence |
|---|---|---|
| Gap promotion/generalizability | `npx vitest run skills/qa-plan-gap-miner/scripts/test/comparisonPromotion.test.mjs skills/qa-plan-gap-miner/scripts/test/generalizability.test.mjs` | Exit 0; expected reusable gaps stage and feature-specific gaps reject |
| Ownership and projection | `npx vitest run skills/strategy-knowledge/scripts/test/corpus/publishProposal.test.mjs skills/qa-plan-orchestrator/scripts/test/xfAudit/resolveXfReservoir.test.mjs` | Exit 0; direct XF write rejects; valid approved projection loads |
| End-to-end fixture | `bash skills/qa-plan-gap-miner/scripts/run.sh --from-plan-comparison skills/qa-plan-gap-miner/scripts/test/fixtures/comparison/approved-generalizable.json --output output/verification/confluence-corpus/s4` | Exit 0; staged XF proposal and projection manifest match fixture |

**Verification — eyeball:**

| Check | Evidence | Good looks like |
|---|---|---|
| Generalizability | `output/verification/confluence-corpus/s4/generalizability-review.md` | Promoted behavior applies across features; rejected gap is visibly source-specific |
| Ownership lineage | `output/verification/confluence-corpus/s4/lineage.json` | Source/golden comparison → gap-miner proposal → approval → live XF article is complete |
| Phase 4.5 shape | `output/verification/confluence-corpus/s4/projected-reservoir.json` | Article satisfies reservoir and auditor contracts with no hidden fields dropped |

**Coverage map:** XF ownership → direct-write rejection and lineage; generalization quality → labeled fixtures/review; Phase 4.5 compatibility → projection/reservoir tests; leak prevention → temporal/status/lineage cases.

### Stage 5 — Golden corpus normalization and generic evaluator

**Milestone:** Raw XMind/page evidence can be normalized into current-format reference plans and terminal coverage obligations; only fully mapped, adjudicated cases enter the approved corpus; the evaluator accepts generic source manifests instead of hard-coded filenames.

**Exit gate:** `stage-done` confirms the five admitted mixed-source pilot cases have 100% terminal-leaf disposition coverage, summary-only/unadjudicated cases remain candidates, evaluator results are deterministic across two offline runs, and existing BCIN-976/BCFR-3801 oracle behavior is preserved. The repository contains one XMindMark source, two QA-plan sources, and two bounded knowledge-page sources for the approved set; it must not claim five original XMind files.

**Branch:** `codex/confluence-knowledge-corpus-s5`

**Files touched:**

- Create `skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/README.md`
- Create `skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/schema/case.schema.json`
- Create `skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/schema/coverage-obligations.schema.json`
- Create `skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/lib/sourceAdapter.mjs`
- Create `skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/lib/obligationBuilder.mjs`
- Create `skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/lib/referencePlanValidator.mjs`
- Create `skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/lib/admissionGate.mjs`
- Create corresponding tests under `skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/test/`
- Refactor `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/goldenOracle.mjs` into reusable leaf/scoring modules with compatibility exports
- Create pilot `corpus/` and `candidates/` directories and manifests for the listed features

**Tasks:**

- [x] Define case, source-manifest, obligation, normalization, and adjudication schemas.
- [x] Adapt XMindMark terminal leaves, page sections, and current/legacy plan Markdown into one normalized scoring input.
- [x] Preserve path-qualified credits and Iterates behavior from the existing evaluator.
- [x] Require every source leaf to map to an obligation/reference scenario or a reasoned exclusion such as duplicate, non-test instruction, or obsolete scope.
- [x] Validate the current orchestrator heading/scenario format for `reference-plan.md`.
- [x] Build admission logic that rejects unapproved, partially mapped, untraceable, or temporally unbounded cases.
- [x] Normalize and adjudicate BCIN-7289, BCIN-976, BCFR-3801, BCED-4945, and BCIN-2681.
- [x] Store BCIN-8337, BCIN-8194, and BCIN-8211 as candidates until human adjudication is complete.
- [x] Run the generic evaluator twice from tracked normalized artifacts with network denied and compare digests.

**Verification — automated:**

| Check | Command | Expected evidence |
|---|---|---|
| Schema/admission/evaluator tests | `npx vitest run skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/test` | Exit 0; partial mapping, missing evidence, candidate status, and nondeterminism reject |
| Existing oracle compatibility | `npx vitest run skills/qa-plan-orchestrator/benchmarks/qa-plan-v2` | Exit 0; BCIN-976 and BCFR-3801 expected scores remain stable |
| Pilot admission | `node skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/scripts/run-suite.mjs --suite admission --offline --output output/verification/confluence-corpus/s5/admission-1` | Exit 0; five approved, three candidate, zero accidental admissions |
| Deterministic replay | `node skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/scripts/run-suite.mjs --suite admission --offline --output output/verification/confluence-corpus/s5/admission-2 && diff output/verification/confluence-corpus/s5/admission-1/result-digest.txt output/verification/confluence-corpus/s5/admission-2/result-digest.txt` | Exit 0; digests identical |

**Verification — eyeball:**

| Check | Evidence | Good looks like |
|---|---|---|
| Leaf mapping | `output/verification/confluence-corpus/s5/leaf-mapping-review.html` | Every source leaf has a visible scenario/obligation or approved exclusion |
| Comparable plan | `output/verification/confluence-corpus/s5/reference-plan-gallery.html` | Reference plans use current orchestrator sections and preserve source intent/outcomes |
| Candidate safety | `output/verification/confluence-corpus/s5/candidate-review.md` | Summary-only pages are clearly useful but not misrepresented as approved gold |

**Coverage map:** comparable current plan → validator/gallery; source fidelity → full leaf mapping; golden governance → admission tests; evaluator reuse → compatibility and deterministic replay.

### Stage 6 — Detailed Phase 0, Phase 4.5, and golden backtest suites

**Milestone:** The detailed cases in this plan are committed, run fully offline against pinned temporal snapshots, emit explainable traces, enforce calibrated gates, and fail on same-feature/future/status/hard-negative leakage.

**Exit gate:** `stage-done` confirms every listed case exists and passes its primary assertion, two network-denied runs are deterministic, mutation tests prove each leak guard can fail, and baseline changes require an explicit adjudication record.

**Branch:** `codex/confluence-knowledge-corpus-s6`

**Files touched:**

- Create `skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/cases/phase0-retrieval.json`
- Create `skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/cases/phase45-retrieval.json`
- Create `skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/cases/golden-plans.json`
- Create `skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/lib/caseLoader.mjs`
- Create `skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/lib/snapshotFilter.mjs`
- Create `skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/lib/retrievalMetrics.mjs`
- Create `skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/lib/goldenMetrics.mjs`
- Create `skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/lib/reportBuilder.mjs`
- Create `skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/lib/networkGuard.mjs`
- Create corresponding tests and mutation fixtures under `skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/test/`
- Modify `lib/wiki-retrieval.mjs` for `asOf`, snapshot, facet score, and trace output
- Modify `skills/qa-plan-orchestrator/scripts/lib/orchestration/wikiKnowledgeRetrieval.mjs`
- Modify `skills/qa-plan-orchestrator/scripts/lib/orchestration/resolveXfReservoir.mjs`
- Create committed baseline manifests and adjudication records

**Tasks:**

- [x] Encode all 14 Phase 0 cases and all 11 Phase 4.5 cases listed above with stable artifact labels, cutoff, snapshot, positives, negatives, and thresholds.
- [x] Encode golden cases with admission status, required facet coverage, safety gates, and per-case baseline.
- [x] Add deterministic facet-aware scoring and trace reasons while preserving compatibility for callers that do not request traces.
- [x] Enforce status, temporal, snapshot, same-feature, and excluded-key filters before ranking.
- [x] Compute Recall@K, Precision@K, NDCG@K, rank, hard-negative hits, applicability errors, projection validity, and golden metrics.
- [x] Add mutation fixtures that individually disable each leak guard; the suite must fail for the expected reason.
- [x] Deny network access during evaluation and fail on any attempted fetch/socket use.
- [x] Emit JSON, Markdown, HTML, per-case traces, and stable result digest.
- [x] Require a signed-off adjudication JSON for baseline updates; never support `--accept-all`.

**Verification — automated:**

| Check | Command | Expected evidence |
|---|---|---|
| Evaluator unit/mutation tests | `npx vitest run skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/test` | Exit 0; each disabled guard produces its labeled failure |
| Phase 0 suite | `node skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/scripts/run-suite.mjs --suite phase0 --offline --output output/verification/confluence-corpus/s6/phase0` | Exit 0; 14/14 cases pass; recall/precision/NDCG and zero-leak gates pass |
| Phase 4.5 suite | `node skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/scripts/run-suite.mjs --suite phase45 --offline --output output/verification/confluence-corpus/s6/phase45` | Exit 0; 11/11 cases pass; projection/auditor/zero-leak gates pass |
| Golden suite | `node skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/scripts/run-suite.mjs --suite golden --offline --output output/verification/confluence-corpus/s6/golden` | Exit 0; all approved pilots meet safety and non-regression gates; candidates are reported but unscored |
| Full deterministic replay | `node skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/scripts/run-suite.mjs --suite all --offline --output output/verification/confluence-corpus/s6/all-1 && node skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/scripts/run-suite.mjs --suite all --offline --output output/verification/confluence-corpus/s6/all-2 && diff output/verification/confluence-corpus/s6/all-1/result-digest.txt output/verification/confluence-corpus/s6/all-2/result-digest.txt` | Exit 0; digests identical and network attempts = 0 |

**Verification — eyeball:**

| Check | Evidence | Good looks like |
|---|---|---|
| Case coverage | `output/verification/confluence-corpus/s6/case-matrix.html` | Every plan-listed case maps to an executed row, assertion, trace, and result |
| Ranking explanation | `output/verification/confluence-corpus/s6/phase0/traces/P0-BCIN-8194-snapshot-subscription.json` | Selected and rejected artifacts show facet/text scores and status/time/lineage decisions |
| Golden delta | `output/verification/confluence-corpus/s6/golden/eval-report.html` | Missing/extra obligations, section/outcome issues, and baseline deltas are reviewable |

**Coverage map:** Phase 0 retrieval → 14 labeled cases; Phase 4.5 retrieval → 11 labeled cases; golden comparability → approved corpus cases; offline/leak safety → network guard and mutation suite; explainability → per-case trace review.

### Stage 7 — Knowledge and evaluation dashboard with feedback loop

**Milestone:** A localhost dashboard displays every release and queue state, every indexed knowledge/source/golden artifact, and every evaluation run/case/artifact; it supports reproducible retrieval experiments and appends schema-valid feedback without directly editing production content.

**Exit gate:** `stage-done` confirms the `26.08` frozen discovered/accounted/indexed counts agree across source manifest, API, and UI; configured-release sync starts exactly once, displays monotonic progress, reconnects after reload, and blocks duplicate starts; every release page and XMind failure/repair state is drillable; every generated artifact is safely previewable by digest; approval/feedback events are digest-bound, append-only, and cannot directly publish; every latest evaluation case and output artifact is reachable; retrieval-lab replay matches the CLI digest; and Playwright screenshots show no clipping or inaccessible critical controls at desktop and narrow widths.

**Branch:** `codex/confluence-knowledge-corpus-s7`

**Files touched:**

- Create `tools/knowledge-dashboard/server.mjs`
- Create `tools/knowledge-dashboard/lib/pathPolicy.mjs`
- Create `tools/knowledge-dashboard/lib/artifactReader.mjs`
- Create `tools/knowledge-dashboard/lib/releaseReader.mjs`
- Create `tools/knowledge-dashboard/lib/evalReader.mjs`
- Create `tools/knowledge-dashboard/lib/syncRunAdapter.mjs`
- Create `tools/knowledge-dashboard/lib/syncRunRegistry.mjs`
- Create `tools/knowledge-dashboard/lib/artifactPreview.mjs`
- Create `tools/knowledge-dashboard/lib/retrievalLab.mjs`
- Create `tools/knowledge-dashboard/lib/feedbackStore.mjs`
- Create `tools/knowledge-dashboard/lib/viewModels.mjs`
- Create tests under `tools/knowledge-dashboard/test/`
- Create `tools/knowledge-dashboard/static/index.html`
- Create split static modules/styles under `tools/knowledge-dashboard/static/`
- Create Playwright dashboard tests
- Modify `skills/strategy-knowledge/scripts/run.sh`
- Modify `skills/strategy-knowledge/SKILL.md`

**Tasks:**

- [x] Implement confined filesystem readers over artifact/evaluation indexes; reject traversal, unknown artifact IDs, oversized files, and symlink escapes.
- [x] Implement overview, release inventory/detail, artifact explorer/detail, evaluation results/detail, retrieval lab, and feedback queue APIs.
- [x] Implement configured-release sync start/progress/resume/retry APIs with one-active-run enforcement and no arbitrary root/command input.
- [x] Build pure view models so API tests do not require a browser.
- [x] Render all structured facets, derived tags, hashes, availability/status, versions, lineage, retrieval history, and content for every artifact.
- [x] Render release completeness and queue state, with release → page → attachment/XMind → classification → knowledge/golden disposition drill-down and visible remediation lineage.
- [x] Render top-level sync progress, reconnect to an active/latest run after reload, and keep release-gate blockers distinct from queue completion.
- [x] Render selectable generated artifacts with confined exact-content preview, stable artifact ID, digest, status, and lineage.
- [x] Render run/suite/case matrices, metrics, baseline delta, traces, and linked JSON/Markdown/HTML artifacts.
- [x] Implement snapshot/as-of retrieval lab and reproducible case export.
- [x] Validate and append feedback events with immutable event IDs and previous-hash chaining; do not expose publish/edit endpoints.
- [x] Bind approval and feedback to the selected artifact digest; mark approvals stale after digest change and leave publication to `apply-feedback`.
- [x] Add accessible labels, keyboard navigation, focus visibility, responsive tables, empty/error/loading states, and escaped content rendering.

**Verification — automated:**

| Check | Command | Expected evidence |
|---|---|---|
| Dashboard API/security | `npx vitest run tools/knowledge-dashboard/test` | Exit 0; counts, configured sync/run registry, duplicate-start guard, path confinement, escaped preview, digest-bound feedback/approval, and retrieval replay pass |
| Dashboard browser flows | `npx playwright test tools/knowledge-dashboard/test/browser` | Exit 0; sync progress/reconnect, release inventory, generated-artifact preview, approval/feedback, every-artifact drill-down, eval case/artifact drill-down, and retrieval lab flows pass |
| Count completeness | `node tools/knowledge-dashboard/test/verify-index-parity.mjs --release 26.08 --evidence output/verification/confluence-corpus/s7/index-parity.json` | Exit 0; release manifest/API/UI discovered/accounted/indexed counts match and artifact/case counts equal source indexes |
| Accessibility | `node tools/knowledge-dashboard/test/run-a11y.mjs --output output/verification/confluence-corpus/s7/a11y.json` | Exit 0; zero serious/critical violations on required views |

**Verification — eyeball:**

| Check | Evidence | Good looks like |
|---|---|---|
| Overview/evaluation | `output/verification/confluence-corpus/s7/dashboard-overview-1440.png` | Latest gates and deltas are immediately visible; failed cases are drillable |
| Artifact detail | `output/verification/confluence-corpus/s7/dashboard-artifact-detail-1440.png` | Content, facets, provenance, versions, lineage, retrieval/eval use, and feedback are visible together |
| Release inventory | `output/verification/confluence-corpus/s7/dashboard-release-26.08-1440.png` | Every feature page is accounted for and failures, retry/repair/waiver state, classification, and knowledge disposition are drillable |
| Sync progress | `output/verification/confluence-corpus/s7/dashboard-sync-progress-1440.png` | Configured source/release, monotonic stage/item progress, worker utilization, resume/retry state, and release blockers are distinct and readable |
| Artifact review | `output/verification/confluence-corpus/s7/dashboard-artifact-review-1440.png` | Selected generated artifact content/digest is visible beside approve/feedback controls, and pending event state does not imply publication |
| Responsive/accessibility | `output/verification/confluence-corpus/s7/dashboard-narrow-768.png` | No clipped controls; tables/details remain usable; focus order is sensible |
| Retrieval/feedback | `output/verification/confluence-corpus/s7/dashboard-retrieval-feedback.png` | Ranking reasons are legible and feedback clearly remains pending until CLI application |

**Coverage map:** complete release visibility → `26.08` manifest/API/UI parity and drill-down; safe sync control → configured-run/duplicate/reconnect/progress tests; complete artifact visibility → index parity, digest preview, and detail flow; approval/feedback governance → append/stale/no-direct-publish tests; complete eval visibility → suite/case/artifact flow; retrieval diagnosis → replay digest; UX quality → Playwright/a11y/screenshots and the approved dashboard complement.

### Stage 8 — Pilot release backfill, documentation sync-up, written verification, and handoff

**Milestone:** The complete configured `26.08` release is synchronized into the source and knowledge inventory, the five XMind pilot goldens and detailed retrieval suites are operational, approved knowledge is governed through feedback, all user/operator/skill documentation is synchronized with the implemented commands and schemas, the dashboard is usable, a permanent Markdown verification report records the evidence, and the full repository test suite passes.

**Exit gate:** `stage-done` confirms a clean end-to-end `26.08` sync/evaluate/dashboard rehearsal; frozen discovered, accounted, indexed, classified, and dispositioned page counts match; every XMind is converted/repaired/waived with zero unresolved failures; a second release sync has zero writes/downloads; documentation-sync checks and links pass; `docs/2026-08-03-confluence-knowledge-corpus/verification-report.md` exists with complete evidence hashes and no unresolved P0/P1 item; all repository quality gates pass; and rollback/recovery is demonstrated from an immutable snapshot.

**Branch:** `codex/confluence-knowledge-corpus-s8`

**Files touched:**

- Populate approved pilot/candidate corpus and source manifests
- Create `skills/strategy-knowledge/references/sync-operations.md`
- Create `skills/strategy-knowledge/references/review-and-promotion.md`
- Create `skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/references/baseline-governance.md`
- Create `docs/2026-08-03-confluence-knowledge-corpus/release-26.08-inventory.md`
- Create `docs/2026-08-03-confluence-knowledge-corpus/documentation-sync-matrix.md`
- Create `docs/2026-08-03-confluence-knowledge-corpus/verification-report.md`
- Create `skills/strategy-knowledge/scripts/writeVerificationReport.mjs`
- Create `skills/strategy-knowledge/scripts/test/report/writeVerificationReport.test.mjs`
- Create `test-support/knowledge-corpus-doc-sync.mjs`
- Create `test-support/tests/knowledge-corpus-doc-sync.test.mjs`
- Update `skills/strategy-knowledge/SKILL.md`
- Update `skills/qa-plan-orchestrator/SKILL.md` Phase 0 and Phase 4.5 contracts
- Update `skills/qa-plan-gap-miner/SKILL.md`
- Add Jenkins invocation documentation/config only where the repository already keeps Jenkins jobs; do not add GitHub Actions
- Create `test-support/functional-size-gate.mjs` for the new implementation paths
- Create final evidence index and implementation handoff

**Tasks:**

- [x] Run `sync-confluence --release 26.08`, freeze the live child-page count, and resolve every missing, failed, or unclassified release record.
- [x] Verify every frozen page has page body, attachment manifest, classification, artifact-index entry, and explicit knowledge disposition; write the reviewed inventory to `docs/2026-08-03-confluence-knowledge-corpus/release-26.08-inventory.md`.
- [x] Verify every source page concerning a MicroStrategy `document` receives `product_objects: [document]`, appears in the release/artifact inventory, and is covered by the `P0-document-object` retrieval case; report an explicit zero count when the frozen release contains no document page rather than silently omitting the facet.
- [x] Resolve every XMind to converted, repaired, or digest-bound approved source-corrupt waiver; keep any waived XMind out of golden obligations.
- [x] Complete human adjudication for five XMind pilots; keep summary-only items candidate unless separately approved.
- [x] Review all staged domain/operational/XF proposals; apply only approved digest-bound feedback.
- [x] Run all detailed retrieval and golden suites and record baselines/adjudication.
- [x] Re-run sync and prove zero writes/downloads.
- [x] Rehearse rollback by selecting the prior immutable snapshot without deleting the latest snapshot.
- [x] Run full repository and skill-specific quality gates.
- [x] Synchronize documentation across `strategy-knowledge`, `qa-plan-orchestrator`, `qa-plan-gap-miner`, the benchmark README, operator runbooks, command help, config examples, dashboard views, XMind recovery, release inventory, and baseline governance.
- [x] Generate `documentation-sync-matrix.md` with one row per implemented command/schema/view, its source-of-truth code, every document that describes it, and the automated check that prevents drift.
- [x] Run the documentation consistency checker and fix every command, option, default, schema field, link, and example mismatch.
- [x] Generate `verification-report.md` from machine-readable evidence, then review and sign off its release counts, XMind resolutions, knowledge dispositions, evaluation gates, dashboard parity, documentation-sync result, rollback proof, exceptions/waivers, and stage evidence links.
- [x] Use `handoff` to record implementation state and `stage-done` to close the final stage.

**Required written verification report sections:**

1. Source config, `26.08` release page ID, frozen discovery timestamp/count, source snapshot ID, knowledge snapshot ID, and sync run IDs.
2. Page/attachment/XMind inventory totals with equality checks for discovered, accounted, mirrored, classified, indexed, and dispositioned pages, including the count and artifact IDs for the `document` product object.
3. Per-feature inventory table linking page version, attachments, XMind status, classification, facets—including `product_objects`—knowledge disposition, and golden status.
4. XMind failure-resolution table covering original code, retries, doctor report, repair or waiver, immutable source digest, and final gate state.
5. Domain/operational/XF proposal and publication totals with approval event IDs and shadow-evaluation delta.
6. Phase 0, Phase 4.5, and golden suite gates, baseline deltas, leakage results, and output artifact links.
7. Dashboard manifest/API/UI count parity, accessibility result, and screenshot links.
8. Documentation sync matrix result and link-check result.
9. Idempotent second-sync proof, prior-snapshot rollback proof, full test results, exceptions/waivers, and all nine `stage-done` decisions.
10. Final conclusion of `PASS` or `FAIL`; `PASS` is forbidden when any P0/P1 item or unresolved XMind failure remains.

**Verification — automated:**

| Check | Command | Expected evidence |
|---|---|---|
| End-to-end release sync | `bash skills/strategy-knowledge/scripts/run.sh sync-confluence --release 26.08 --report output/verification/confluence-corpus/s8/sync-first.json` | Exit 0; frozen discovered = accounted = mirrored = classified = indexed = dispositioned page counts; unresolved source/XMind failures = 0 |
| Release inventory parity | `node skills/strategy-knowledge/scripts/verify-release-inventory.mjs --release 26.08 --evidence output/verification/confluence-corpus/s8/release-inventory.json` | Exit 0; every frozen feature page and artifact is present with terminal disposition |
| Idempotent second sync | `bash skills/strategy-knowledge/scripts/run.sh sync-confluence --release 26.08 --report output/verification/confluence-corpus/s8/sync-second.json` | Exit 0; manifest digest unchanged, writes = 0, and downloads = 0 |
| Complete offline evaluation | `bash skills/strategy-knowledge/scripts/run.sh evaluate-corpus --offline --output output/verification/confluence-corpus/s8/eval` | Exit 0; all retrieval/golden gates pass and network attempts = 0 |
| Full repository suite | `npm test` | Exit 0 |
| Strategy-knowledge suite | `npx vitest run skills/strategy-knowledge/scripts/test` | Exit 0 |
| Gap-miner suite | `npx vitest run skills/qa-plan-gap-miner/scripts/test` | Exit 0 |
| Orchestrator suite | `npx vitest run skills/qa-plan-orchestrator/scripts/test skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/test` | Exit 0; runs from the repository root so repo-owned agent definitions and isolation setup resolve correctly |
| Shell entry-point contracts | `npx bats tests/bash/run-sh-help-no-nvm.bats tests/bash/run-sh-verb-usage-no-nvm.bats` | Exit 0; new verbs work through the repository launcher contract |
| Functional size gate | `node test-support/functional-size-gate.mjs skills/strategy-knowledge/scripts/lib/confluence-sync skills/strategy-knowledge/scripts/lib/corpus lib/xmind tools/knowledge-dashboard` | Exit 0; no new production module exceeds 200 lines and no new function exceeds 50 lines without an allowlisted rationale |
| Credential audit | `npx vitest run lib/tests/credentialExposure.test.mjs` | Exit 0; no committed credential values |
| Frontmatter/config audit | `npx vitest run skills/qa-plan-orchestrator/scripts/test/skillGovernance/skillFrontmatterContract.test.mjs skills/strategy-knowledge/scripts/test/run-sh.test.mjs` | Exit 0; skill contracts and command wiring validate |
| Documentation sync | `node test-support/knowledge-corpus-doc-sync.mjs --report output/verification/confluence-corpus/s8/documentation-sync.json` | Exit 0; every implemented verb/option/default/schema/view has matching command help and owning documentation; all local links resolve |
| Verification report generation | `node skills/strategy-knowledge/scripts/writeVerificationReport.mjs --release 26.08 --evidence-root output/verification/confluence-corpus --output docs/2026-08-03-confluence-knowledge-corpus/verification-report.md` | Exit 0; all ten required sections and evidence digests are present; conclusion is PASS only when gates pass |
| Verification report integrity | `node skills/strategy-knowledge/scripts/writeVerificationReport.mjs --check docs/2026-08-03-confluence-knowledge-corpus/verification-report.md --evidence-root output/verification/confluence-corpus` | Exit 0; report links/digests/counts match current evidence and no required section is stale |
| Diff hygiene | `git diff --check` | Exit 0; no whitespace errors |
| Snapshot rollback | `node skills/strategy-knowledge/scripts/verify-snapshot.mjs --snapshot previous --evidence output/verification/confluence-corpus/s8/rollback.json` | Exit 0; prior catalog/evaluation can be loaded without mutation |

**Verification — eyeball:**

| Check | Evidence | Good looks like |
|---|---|---|
| End-to-end dashboard | `output/verification/confluence-corpus/s8/final-dashboard.png` | All pilot sources, proposals/live articles, goldens, suites, cases, and outputs are connected and drillable |
| Governance review | `output/verification/confluence-corpus/s8/governance-review.md` | Every promoted artifact has reviewer event, digest, evaluation delta, and owning skill |
| Release inventory document | `docs/2026-08-03-confluence-knowledge-corpus/release-26.08-inventory.md` | Every frozen `26.08` page is listed with source, attachment/XMind, classification, knowledge, and golden disposition |
| Documentation sync-up | `docs/2026-08-03-confluence-knowledge-corpus/documentation-sync-matrix.md` | Implemented commands/config/schema/dashboard behavior and all user-facing documents agree with no orphaned or contradictory contract |
| Written verification report | `docs/2026-08-03-confluence-knowledge-corpus/verification-report.md` | Self-contained release evidence, exact commands/results/digests, exceptions, stage decisions, and unambiguous PASS/FAIL conclusion are preserved on disk |
| Operations rehearsal | `output/verification/confluence-corpus/s8/operations-rehearsal.md` | Fresh sync, no-op sync, failure recovery, offline eval, dashboard, and prior-snapshot load are reproducible |
| Evidence index | `output/verification/confluence-corpus/s8/evidence-index.html` | Every stage milestone, command result, screenshot, coverage row, and exit decision is linked |

**Coverage map:** complete `26.08` source/knowledge inventory → release count parity and committed inventory document; single-command bounded sync → live/no-op rehearsal; XMind recovery → zero-unresolved gate and recovery dossier; safe knowledge fusion → governance audit; detailed retrieval/golden evaluation → complete offline suite; dashboard completeness → final drill-down; documentation sync-up → drift checker/matrix; durable verification → generated/integrity-checked Markdown report; maintainability → full tests/size audit; recovery → prior-snapshot proof.

## Final release gate

The integration branch is ready for operator review only when all of the following are true:

- Nine `stage-done` records (Stages 0–8) are affirmative and linked in the evidence index.
- The configured root is the only source of root-page identity; no runtime root override exists.
- Runtime retrieval has one canonical knowledge root.
- The source mirror is idempotent, versioned, atomic, and recoverable.
- The complete frozen `26.08` release has matching discovered/accounted/mirrored/classified/indexed/dispositioned page counts and zero unresolved XMind failure.
- All source/staging/live/golden artifacts have stable IDs and complete lineage.
- Server/client/API/data/integration planes, backend components, and `document` object coverage are visible in both indexes and the dashboard.
- Phase 0 and Phase 4.5 detailed case gates pass with zero leak/status/hard-negative violations.
- Approved golden cases meet safety gates; candidates are not scored as gold.
- Dashboard index parity, browser flows, path security, and accessibility checks pass.
- Documentation-sync validation passes, and the release inventory, documentation matrix, and integrity-checked `verification-report.md` are committed and linked.
- `npm test`, relevant skill shell tests, schema validation, and `git diff --check` pass.
- No secrets, raw credentials, or unapproved production-knowledge changes are committed.

Only after this gate should the operator decide whether to implement the next review changes, publish a branch, or open a pull request.
