# Knowledge Dashboard Run, Review, and Optional Evaluation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `superpowers:subagent-driven-development` (recommended) or `superpowers:executing-plans` to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give operators one main-worktree-owned dashboard for repeatable Confluence sync runs, XMind-only hierarchical golden candidates, governed company glossary expansion, S1–S5 progress, generated-artifact review, append-only journey history, optional retrieval evaluation, and reproducible empty-then-seeded verification.

**Architecture:** Discover the Git main worktree with the existing `resolveMainWorktreeRoot()` and derive every mutable production path from `<mainRoot>/output`. Every sync/evaluation gets a collision-safe run ID and immutable run directory; canonical source and knowledge indexes are updated by a single writer and retain run/snapshot lineage. A sync executes five pre-publication phases and stops at `awaiting-review`. Only successfully converted XMind-backed feature pages generate golden candidates; each candidate keeps the complete source forest for human review and derives terminal leaves for deterministic coverage metrics. A versioned company glossary expands exact abbreviation tokens during normalization. The dashboard can maintain that glossary and approve/reject every required promotion bundle, but only the existing governed apply flows may publish knowledge or admit a golden. Evaluation remains optional and is both readable and runnable from the dashboard.

**Tech Stack:** Node.js ESM, native HTTP/fetch, Vitest, Playwright and `playwright-cli`, JSON/JSONL ledgers, the existing `strategy-knowledge` CLI, and the `qa-plan-orchestrator` offline evaluator.

## Global constraints

- Node.js 22 or newer; use the repository Node runtime loader.
- TDD is mandatory: add a failing test before every behavior change.
- The main worktree path is never hard-coded; production uses `resolveMainWorktreeRoot({ allowFallback: false })`.
- All mutable sync, evaluation, dashboard, feedback, audit, and verification output lives under `<mainRoot>/output`.
- Production code never reads from or writes to a linked worktree's `output/`. The only exception is a named Stage 4 verification import helper that reads historical evidence from the executing worktree and copies it once into a new, non-overwriting main-output run directory with a digest manifest.
- Evaluation output is optional. Missing, empty, or no-valid-run `<mainRoot>/output/knowledge-corpus` is a valid dashboard state.
- There is no evaluation-folder selector, filesystem picker, root-page-ID input, arbitrary command, arbitrary script, or browser-supplied output path.
- Evaluation is always offline; the CLI and dashboard force `--offline` and `NO_NETWORK=1`.
- One sync is active globally in the first release because source/inventory indexes have one write coordinator. One evaluation is active globally, and sync/evaluation are mutually exclusive.
- Work within one sync is parallel but bounded: four page workers, two attachment workers, and two XMind workers by default. Phase-final index and journal commits are serialized.
- Every new run has a unique run ID. Resume and retry reuse the original run ID and append attempts/events; they never create a second logical run.
- A sync never publishes production knowledge, promotes XF knowledge, admits a golden, changes a baseline, or runs evaluation implicitly.
- Golden eligibility is source-shape-gated: only a feature page with at least one successfully converted XMind attachment generates a golden candidate. Page-only, QA-summary-only, Markdown-only, document-only, and unresolved-XMind sources are explicitly indexed as `skipped`, never silently omitted and never admitted as candidates.
- One feature page produces one golden candidate bundle, even when it has multiple XMind attachments. The bundle preserves each attachment as a named root in one source forest and prevents the same generated QA plan from being scored as multiple independent feature cases.
- Full XMind hierarchy is canonical human-review evidence. Terminal leaves remain a deterministic derived projection for backtest coverage; internal nodes are never silently promoted to test obligations.
- Glossary expansion is case-insensitive, exact-token, one-pass, and longest-match-first. Raw source text remains immutable; expanded text is stored beside it with the glossary snapshot digest.
- Dashboard review decisions are immutable, reviewer-attributed, full-digest-bound, hash-chained, and non-publishing. A changed artifact digest makes the prior decision stale.
- Cross-functional application remains owned by `qa-plan-gap-miner`; golden admission remains atomic and adjudication-gated.
- The dashboard binds to `127.0.0.1` and retains origin, content-type, schema, path-confinement, preview-size, escaped-rendering, and CSP guards.
- Each implementation stage uses a dedicated `codex/` branch, opens a PR to `main`, captures automated and eyeball evidence, closes through `stage-done`, and merges before the next stage begins.

---

## Context

- `lib/env.mjs` already exports `resolveMainWorktreeRoot()` using Git's absolute common directory, but it currently falls back to the current top level/CWD. Authoritative output needs a strict, no-fallback mode without breaking existing callers.
- `tools/knowledge-dashboard/server.mjs` and its readers currently treat the executing checkout as `repoRoot`, so a linked-worktree launch can accidentally consume that worktree's data and output.
- `tools/knowledge-dashboard/lib/evalReader.mjs` currently scans implementation evidence under `output/verification/confluence-corpus/s6` and fails on `ENOENT`. Runtime evaluation should instead be optional under `<mainRoot>/output/knowledge-corpus`.
- `skills/strategy-knowledge/scripts/lib/confluence-sync/syncLifecycle.mjs` already generates timestamp run IDs and persists run state, while the dashboard registry independently generates UUIDs. The two identities need one shared contract.
- The current sync already performs discovery, mirroring, XMind ingestion, corpus generation, classification, staging, and indexing, but the dashboard does not explain the exact stop boundary or show a durable run-by-run journey.
- The current dashboard can preview generated artifacts and append approval/feedback events, but it does not model complete review bundles, explicit rejection for every promotion type, readiness blockers, or one unified run/artifact journal.
- The active golden pilot currently accepts three source kinds (`xmindmark`, `qa-plan-markdown`, and `confluence-page`), and only one of its five approved cases is XMind-backed. That contract conflicts with the new XMind-only rule and must be migrated without deleting its historical evidence.
- The current XMind adapter reduces a hierarchy to terminal leaves. It preserves each leaf's full ancestor path, so the evaluator is not flat-text-only, but it does not retain explicit internal-node identity, sibling order, or a human-browsable tree artifact.
- The current `26.08` inventory contains eight XMind-backed feature pages and nine pages without XMind. The eight eligible pages contain 30 converted XMind attachments. The regenerated pilot must create eight feature-level candidates and mark the other nine pages `skipped:no-xmind-source`.
- No company glossary currently governs corpus normalization. The initial reviewed candidate set is `DDA`, `DA`, `NDE`, `ICS`, `NA`, and `PS`; exact expansions and lifecycle rules are defined below.
- The historical linked worktree contains evaluation evidence under `output/verification/confluence-corpus/s6`; the main worktree currently has no `output/knowledge-corpus`. Verification must first prove this empty state works, then copy the historical runs into the canonical main output without overwriting or making them a runtime prerequisite.

## Design

### 1. Canonical roots and repeated-run identity

`resolveMainWorktreeRoot({ allowFallback: false })` returns the authoritative `mainRoot`; `<mainRoot>/output` is the sole mutable production root. `codeRoot` may be a linked worktree, but it supplies executable/static code only.

Every new sync run uses:

```text
<source-id>-<release>-<UTC compact timestamp>-<8 lowercase hex chars>
```

Example: `cqt-feature-qa-26.08-20260804T101530123Z-7f3a12c4`.

The suffix is random, so two starts in the same millisecond do not collide. Server and CLI call the same pure `createRunId()` helper. Run IDs are safe path segments and are never accepted from a browser when starting a new job.

Canonical run layout:

```text
<mainRoot>/output/strategy-knowledge/confluence-sync/
  runs/<run-id>/
    run.json
    discovery.json
    queue.json
    events.jsonl
    summary.json
    report.json
    scratch/
  index.json
  latest-by-source-release.json

<mainRoot>/output/knowledge-corpus/<eval-run-id>/
  result.json
  eval-report.md
  eval-report.html
  result-digest.txt
  traces/

<mainRoot>/output/knowledge-dashboard/
  eval-jobs/<eval-run-id>.json
  feedback/events.jsonl
  journal/events.jsonl
```

`index.json` lists every run; `latest-by-source-release.json` is a derived pointer, not an overwrite of history. Two unchanged syncs have different run IDs but may share the same immutable `snapshot_id`; the later run records zero writes/downloads and links to the same snapshot. `--resume` and `--retry-failed` reuse the original run directory and add an `attempt_id` plus events.

### 2. One sync command, five bounded phases

The default configured-release sync advances through all five phases. These are runtime phases, not implementation stages:

| Phase | Name | Work | Durable exit evidence |
|---|---|---|---|
| S1 | Freeze scope | Resolve config-owned source/release, discover all child QA-plan pages, freeze IDs/versions, compute previous snapshot | `discovery.json`, frozen count, source/release identity |
| S2 | Mirror evidence | Bounded page and attachment download, immutable version/blob writes, retry/rate-limit accounting | page/attachment manifests, source digests, queue transitions |
| S3 | Convert and diagnose | Validate XMind bytes, convert supported formats with two workers, record explicit failures and repair/waiver lineage | XMindMark or diagnostic artifact for every XMind |
| S4 | Derive candidates | Classify pages, derive facets/tags, generate domain/operational proposals, delegate XF candidates, expand XMind node labels through the pinned glossary, preserve feature-level source forests, and derive terminal-leaf obligations/current-template QA-plan candidates only for XMind-backed pages | staged artifacts with stable IDs, raw/expanded hierarchy, leaf projection, glossary digest, lineage, eligibility/skip reason, readiness blockers |
| S5 | Index and finalize | Reconcile discovered/accounted/artifact counts, write one golden disposition for every page, build the XMind-only pilot candidate/skip manifests, rebuild release/artifact/review/glossary indexes, and write summary/final journal events | `summary.json`, eight XMind candidate bundles, nine explicit skips for the current pilot snapshot, index digests, status `awaiting-review`, `partial`, or `failed` |

S1 must complete before page work begins. S2 and S3 use bounded worker pools. S4 can process unaffected pages even when one XMind is blocked. S5 is a serialized reconciliation barrier and runs whenever S1 froze a valid scope, even if the result is `partial`.

The normal successful terminal state is `awaiting-review`, not `published`. A sync stops after S5. Evaluation and promotion are separate operator actions.

```mermaid
flowchart LR
  A["Configured source and release"] --> S1["S1 Freeze scope"]
  S1 --> S2["S2 Mirror evidence"]
  S2 --> S3["S3 Convert and diagnose"]
  S3 --> S4["S4 Derive candidates"]
  S4 --> S5["S5 Index and finalize"]
  S5 --> R["Awaiting dashboard review"]
  R --> D["Approve, reject, or feedback"]
  D --> P["Separate governed apply"]
  R --> E["Optional offline evaluation"]
  S2 -. "item failure" .-> X["Partial plus resume or retry"]
  S3 -. "XMind blocker" .-> X
  X --> S4
```

Failure behavior:

- A fatal configuration/auth/discovery error before scope freeze ends the run as `failed`; no source or review index is changed.
- A page/attachment transient failure ends as `partial` with retryable items; completed siblings remain durable.
- An XMind failure never disappears and never rolls back sibling pages. Page-body-derived knowledge proposals may be staged, but no golden candidate is generated until at least one XMind is usable and every XMind selected for the feature bundle is converted, repaired, or explicitly excluded by an approved source-corrupt waiver.
- Resume continues only incomplete queue items. Retry-failed reruns only eligible failures. Both preserve run ID, frozen scope, prior events, and successful bytes.

Only one sync runs globally in v1. This deliberately avoids cross-run races in shared source and inventory indexes. Parallelism is inside the release run, which is where the many QA plans are processed.

### 3. XMind-only golden eligibility and regenerated `26.08` pilot

Golden source eligibility is deliberately narrower than knowledge eligibility:

```text
eligible = page has >= 1 XMind attachment
           AND all XMind attachments selected for the feature bundle are converted or repaired
           AND source/version/digest lineage is complete
```

Everything else receives a persisted skip disposition. `skipped` is not `candidate`, not `rejected`, and not `failed`; it means the source shape is outside the golden policy. Required skip reasons are `no-xmind-source`, `xmind-unresolved`, `outside-pilot-release`, and `superseded-source-version`.

The active `26.08` pilot is regenerated from the synchronized release inventory, not from the former hand-written eight-case definition. It creates one feature-level candidate per page:

| Feature | Page | XMind roots | Current bullet-node count | Current terminal-leaf projection |
|---|---:|---:|---:|---:|
| BCVE-6124 | `6252429596` | 1 | 327 | 212 |
| BCED-1804 | `6458900620` | 2 | 612 | 325 |
| BCVE-5671 | `6480166913` | 3 | 803 | 350 |
| BCVE-8235 | `6493077686` | 2 | 461 | 236 |
| BCFR-4963 | `6505070715` | 1 | 202 | 118 |
| BCVE-6862 | `6527090811` | 1 | 53 | 29 |
| BCED-5432 | `6534529248` | 10 | 2,835 | 1,411 |
| BCDA-10101 | `6534594648` | 10 | 2,772 | 1,416 |

Counts above are a review snapshot, not hard-coded acceptance constants. They count XMindMark bullet nodes; the v2 forest adds one explicit wrapper/root node for each of the 30 attachments. Regeneration recomputes all counts from the pinned source snapshot and records the resulting digest. The remaining nine `26.08` pages are indexed as `skipped:no-xmind-source`.

The current scope, counts, glossary hits, skip list, migration behavior, and hierarchy recommendation are pre-rendered for operator review in [S5 XMind-only pilot rescope review](evidence/knowledge-dashboard-evaluation-workflow/xmind-pilot-rescope-review.md).

The former five approved and three candidate golden cases are removed from the active pilot manifest through a migration record, not deleted:

- Non-XMind cases move to the skip inventory with `skip_reason:no-xmind-source` and their previous status/digest.
- XMind-backed cases outside `26.08` remain legacy regression fixtures with `skip_reason:outside-pilot-release`; they do not count as active pilot candidates or approved goldens.
- The regenerated eight cases start as `candidate` and `unscored`. No generated mapping, reference plan, or glossary expansion is self-approved.

Each candidate bundle contains:

```text
case.json
source-manifest.json
source-hierarchy.json
coverage-obligations.json
reference-plan.md
glossary-expansions.json
adjudication.json
```

### 4. Canonical hierarchy plus derived leaf projection

Keep both representations; do not choose one and discard the other.

`source-hierarchy.json` is the canonical human-review artifact. It represents a feature-level forest with one root per XMind attachment and stable nodes containing `node_id`, `parent_id`, sibling `order`, `depth`, `raw_text`, `expanded_text`, raw/expanded paths, attachment/version identity, and node role. The dashboard renders this as an expandable tree and can compare raw versus glossary-expanded labels.

`coverage-obligations.json` remains the machine-scoring projection. Every terminal node has a stable leaf ID, full ancestor path, `source_node_id`, obligation, and digest-bound disposition. Multiple leaf obligations may map to one normalized scenario; the evaluator groups by scenario ID and scores its complete `obligation_ids[]` set rather than pretending one leaf always equals one scenario.

Internal nodes are dispositioned as one of:

- `group` — organization/context only; descendants carry test obligations.
- `mapped` — the internal node itself states independently testable behavior.
- `excluded` — non-test content such as ownership notes, with a reviewer reason.

Admission requires 100% terminal-leaf disposition and 100% internal-node role disposition. Only terminal obligations contribute to existing recall/unsupported/duplicate metrics. New hierarchy checks measure branch preservation, sibling ordering, and section placement without changing the established leaf denominators.

Compatibility assessment with `qa-plan-orchestrator` backtests:

- **Compatible as an additive dual representation.** The existing loader and golden metrics consume `coverage-obligations.json` and `reference-plan.md`; keeping those files and IDs preserves the executable scoring seam.
- The current XMind parser already embeds ancestor paths in leaf records, so adding explicit node/parent/order data does not redefine current leaf identity when raw labels are unchanged.
- The evaluator must be fixed to group multiple dispositions by scenario ID and emit all covered obligation IDs. This enables human-sized hierarchical plans instead of one scenario per leaf while preserving exact leaf coverage.
- Replacing leaf obligations with hierarchy-only scoring is **not compatible**: it would remove the omission detector used by admission, change recall denominators, and make historical baseline comparisons ambiguous.
- Existing result readers tolerate additional files. Schema v2 adds hierarchy/glossary fields while a migration adapter can read legacy v1 cases for historical display only; active pilot admission requires v2 and `source_kind:xmindmark`.

### 5. Company abbreviation glossary

The canonical glossary is a versioned committed artifact at `knowledge/glossary/company-abbreviations.json`; every mutation creates a new digest-addressed snapshot and a journal event. Initial active entries are:

| Abbreviation | Expansion |
|---|---|
| DDA | Direct Data Access |
| DA | Derived Attribute |
| NDE | New derived element |
| ICS | In canvas selector |
| NA | normal attribute |
| PS | Panel Stack |

Matching and expansion rules:

- Match case-insensitively on complete alphanumeric tokens only. `DA` matches `DA`, `da`, or `Da`, but not the `DA` inside `DDA`, `data`, or another token.
- Match longest abbreviations first, then perform one non-recursive pass. This prevents `DDA` from being expanded again as `DA`.
- Expanded display form is `<original token> (<canonical expansion>)`, for example `dda (Direct Data Access)`. Preserve original case and punctuation in `raw_text`.
- Apply expansion to every XMind node label before expanded paths, obligation statements, and reference-plan text are built. Stable source node/leaf IDs derive from attachment/version plus raw node position/path, never from expanded text, so a glossary wording change produces a reviewable content delta instead of reminting every source identity. Source XMindMark bytes and raw hierarchy never change.
- Stamp `glossary_snapshot_id` and the exact matched entry/version into every generated candidate. An approved golden remains pinned to its prior snapshot; a glossary update marks affected candidates stale and requires regeneration/review rather than rewriting an approved baseline in place.

The dashboard adds a Glossary view with search, active/archived filters, raw/expanded preview, match counts, impacted candidate bundles, and history. A reviewer may insert, update, or archive an entry; hard delete is unsupported. Mutations require reviewer identity and a reason, reject case-insensitive duplicate abbreviations/empty expansions, append the journey event, atomically write the new canonical projection, and trigger only affected candidate regeneration. Archive disables future matching but preserves old snapshots and backtest reproducibility.

### 6. Dashboard review bundles and decisions

The dashboard exposes every generated artifact, but approval is scoped by governance unit:

| Artifact/review unit | Dashboard actions | Apply owner and promotion gate |
|---|---|---|
| Source page, attachment, XMindMark | Preview and feedback; immutable evidence is not approved as knowledge | Never published as knowledge directly |
| Prepared XMind source-corrupt waiver | Approve, reject, feedback | `strategy-knowledge`; exact source digest and reason required |
| Domain or operational proposal | Approve, reject, feedback | `strategy-knowledge apply-feedback`; shadow evaluation must pass |
| Cross-functional proposal | Approve, reject, feedback | `qa-plan-gap-miner`; dashboard cannot bypass namespace owner |
| Golden candidate bundle | Preview source forest, raw/expanded hierarchy, glossary matches, leaf projection, plan and adjudication; approve bundle, reject bundle, feedback | Golden admission; source must be XMind-backed and all hierarchy nodes/leaves, obligations, normalized QA plan, exclusions, source/glossary snapshots, and offline double-run must pass atomically |
| Evaluation result/trace | Preview and feedback | Never a direct promotion target |

A golden candidate is one feature-level review bundle containing all XMind roots, raw/expanded hierarchy, node-role and leaf maps, normalized obligations, current `qa-plan-orchestrator` template plan, glossary snapshot/matches, approved exclusions, adjudication, source snapshot, and comparison metrics. The dashboard shows a readiness checklist and prevents approval while a required component is missing. Rejection requires a reason. Approval/rejection can be completed entirely in the dashboard; application remains an explicit governed command so a browser request cannot silently publish or alter a baseline.

### 7. Append-only journey journal

Every significant action appends a hash-chained journal event under the main output root. Minimum event types:

```text
sync.started
sync.phase.started
sync.phase.completed
sync.item.failed
sync.resumed
sync.retried
sync.completed
artifact.generated
artifact.previewed
review.approved
review.rejected
review.feedback
review.stale
application.started
application.completed
application.failed
evaluation.started
evaluation.completed
evaluation.failed
glossary.inserted
glossary.updated
glossary.archived
golden.skipped
golden.regenerated
verification.imported
```

Each event records `event_id`, `previous_hash`, `event_hash`, `created_at`, `actor`, `run_id`, optional `attempt_id`, optional `artifact_id`, `artifact_digest`, event type, safe summary, and relative evidence references. The server validates the chain when reading it and refuses mutation if the tail is corrupt.

The dashboard displays:

- A global Journey view filtered by source, release, run, event type, actor, and status.
- A run timeline showing S1–S5, attempts, failures, generated artifacts, reviews, application, and evaluation.
- An artifact timeline showing generation, previews, feedback, decisions, stale decisions, application, and linked evaluation delta.
- Review queue state: `not-ready`, `ready`, `pending`, `approved`, `rejected`, `applied`, or `stale`.

### 8. Optional evaluation and two-phase verification

The Evaluation page always explains `all`, `phase0`, `phase45`, and `golden`, lists produced files, links to Usage & Introduction, and exposes `Run evaluation` plus `Refresh results`. Missing or empty evaluation output renders a neutral `Not run` state and never blocks inventory, sync, artifact review, or journal browsing.

Verification is deliberately ordered:

1. Confirm the real main worktree lacks `<mainRoot>/output/knowledge-corpus`; do not delete or move data to manufacture emptiness.
2. Launch dashboard code from the linked worktree and use Playwright to verify empty Evaluation, inventory, Usage, and root provenance. Capture screenshots under main output.
3. Run a dedicated verification-only importer. It reads valid historical runs from `<codeRoot>/output/verification/confluence-corpus/s6`, copies each into a new digest-named child of `<mainRoot>/output/knowledge-corpus`, refuses overwrite, preserves source files, and writes `verification-import-manifest.json` containing source/destination/digests/counts.
4. Refresh the same dashboard and use Playwright to verify imported run/case/artifact drill-down.
5. Start a new offline `all` evaluation from the dashboard, verify live progress/reload, and compare the new result with the imported historical digest.
6. Use Playwright for the full manual journey: sync history → S1–S5 details → generated artifact preview → approve/reject/feedback fixture → journal → evaluation → retrieval replay.

The importer is not reachable from the dashboard or public skill CLI and is never used by production readers. It is a migration/verification seam only.

## Decisions likely to change

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| Main-root resolver | Extend existing `resolveMainWorktreeRoot()` with strict no-fallback mode | Hard-code or use current checkout/CWD | High: every authority boundary depends on it |
| Repeated sync identity | Unique source/release/time/random run ID; resume/retry reuse it | Overwrite `latest` or create new run per retry | High: audit and recovery semantics change |
| Sync concurrency | One global sync; bounded parallel pages/attachments/XMind inside it | Multiple concurrent release runs | Medium: requires transactional shared-index commits |
| Sync stop boundary | S1–S5 through candidate staging, then `awaiting-review` | Publish or evaluate automatically | High: changes governance and rollback safety |
| Golden source eligibility | Converted/repaired XMind only; every other source is explicit `skipped` | Admit Markdown/page summaries | High: changes benchmark truth and pilot composition |
| Multi-XMind identity | One feature/page candidate containing a forest of all selected attachments | One golden case per attachment | High: otherwise one generated plan is multiply scored |
| XMind representation | Canonical full hierarchy plus derived terminal-leaf scoring projection | Hierarchy-only or leaf-only | Medium: dual form preserves human review and current metrics |
| Glossary lifecycle | Versioned committed glossary, dashboard insert/update/archive, snapshot-pinned expansion | Hard-coded replacements or destructive edits | High: candidate identity and historical reproducibility depend on it |
| Review granularity | Individual knowledge/XF proposals; atomic golden bundle | One release-wide approval or per-file golden approval | High: changes lineage and admission safety |
| Dashboard authority | Complete approve/reject/feedback decisions; separate governed apply | Direct browser publication | High: security and ownership boundaries change |
| Journal | One hash-chained global ledger with run/artifact projections | Separate mutable logs per page | Medium: migrations and chain validation change |
| Evaluation location | Fixed `<mainRoot>/output/knowledge-corpus` | User-selected folder | Low now, medium after API/UI contracts ship |
| Missing evaluation | Valid zero-run state | Startup prerequisite | Low |
| Historical verification | Non-overwriting, manifest-recorded import into main output after empty proof | Dashboard reads worktree evidence directly | Medium: production root invariant would be weakened |

## Assumptions and open questions

- The default configured release is sufficient for a single Sync action; no root page ID is exposed.
- A new sync started after an unchanged prior run still gets a new run ID so the operator action and no-op result remain auditable.
- `artifact.previewed` is recorded once per reviewer/session/artifact digest within a bounded time window to avoid journal spam; decisions and mutations are never deduplicated away.
- Existing historical worktree evaluation evidence remains read-only. The Stage 4 importer copies only validated evaluator artifacts and never deletes either source or destination.
- Approval means the reviewer decision is complete. It does not mean the proposal is already applied to live retrieval.
- The current `26.08` source snapshot is the pilot scope: eight XMind-backed pages form eight candidate bundles from 30 roots; nine non-XMind pages are explicit skips. Counts are regenerated from inventory, not encoded as fixed production constants.
- Initial glossary expansions preserve the operator-provided capitalization exactly. A later dashboard update may change canonical display text through a new glossary snapshot.
- A feature with multiple XMind attachments is reviewed and evaluated as one feature-level forest. Attachments retain individual lineage and can be excluded only through explicit digest-bound adjudication.
- The active pilot has no automatically approved cases after regeneration. Each of the eight candidates remains unscored until dashboard review and golden admission complete.
- No unresolved product decision blocks implementation; these choices are the proposed review baseline.

## Out of scope

- Concurrent syncs that mutate shared source/inventory indexes.
- Remote or multi-user hosting.
- Browser-selected folders, arbitrary shell execution, custom evaluator scripts, or network-enabled evaluation.
- Direct dashboard editing of generated Markdown, direct publication, or baseline accept-all.
- Non-XMind golden candidates. Page/summary/Markdown evidence may still generate knowledge proposals, but only an explicit skip record in the golden inventory.
- Hard deletion of glossary entries or historical snapshots; archive is the terminal user action.
- Regex/free-form glossary match rules, recursive expansion, stemming, or substring matches.
- Browser upload of XMind repair files in the first release; prepared waiver decisions are reviewable, while derived repair remains the existing controlled CLI flow.
- Automatic retention/deletion of old run directories.
- Treating implementation verification evidence as a permanent runtime dependency.

## Target file structure and interfaces

| File | Responsibility |
|---|---|
| `lib/env.mjs` | Strict main-worktree resolution while preserving legacy fallback by default |
| `lib/output.mjs` | Authoritative main output construction and confinement |
| `skills/strategy-knowledge/scripts/lib/runIdentity.mjs` | Pure shared sync/evaluation run-ID generation and validation |
| `skills/strategy-knowledge/scripts/lib/confluence-sync/syncLifecycle.mjs` | Main-root run layout, attempts, resume/retry identity, S1–S5 state |
| `skills/strategy-knowledge/scripts/lib/confluence-sync/syncCommand.mjs` | Named S1–S5 progress and stop-at-review boundary |
| `knowledge/glossary/company-abbreviations.json` | Canonical active/archived company abbreviation entries and versions |
| `skills/strategy-knowledge/scripts/lib/corpus/glossary.mjs` | Validate, snapshot, exact-token expand, and report glossary matches |
| `skills/strategy-knowledge/scripts/lib/corpus/xmindHierarchy.mjs` | Preserve multi-root hierarchy and derive stable node/leaf projections |
| `skills/strategy-knowledge/scripts/lib/corpus/goldenEligibility.mjs` | Produce one candidate/skip disposition for every release page |
| `skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/scripts/build-pilot-corpus.mjs` | Regenerate the active pilot from XMind-backed release inventory |
| `skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/lib/sourceAdapter.mjs` | Load hierarchy v2 and legacy leaf projections |
| `skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/lib/goldenSuite.mjs` | Group many leaf obligations per normalized scenario and add hierarchy metrics |
| `skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/schema/source-hierarchy.schema.json` | Stable forest/node/ordering/raw-expanded contract |
| `tools/knowledge-dashboard/lib/dashboardRoots.mjs` | Explicit immutable code/main/output/knowledge/evaluation/state roots |
| `tools/knowledge-dashboard/lib/syncRunRegistry.mjs` | Canonical run history, one-sync lock, reconnect/resume/retry |
| `tools/knowledge-dashboard/lib/reviewBundles.mjs` | Pure required-component/readiness derivation for each governance unit |
| `tools/knowledge-dashboard/lib/journeyJournal.mjs` | Append/validate/query hash-chained events |
| `tools/knowledge-dashboard/lib/glossaryStore.mjs` | Versioned insert/update/archive mutations and affected-bundle calculation |
| `tools/knowledge-dashboard/lib/evalReader.mjs` | Optional main-output evaluation reader and explicit invalid-run errors |
| `tools/knowledge-dashboard/lib/evalRunRegistry.mjs` | Governed offline evaluation jobs and reconnect |
| `tools/knowledge-dashboard/static/syncRuns.js` | Run history and S1–S5 timeline |
| `tools/knowledge-dashboard/static/reviews.js` | Bundle preview, readiness, approve/reject/feedback |
| `tools/knowledge-dashboard/static/journey.js` | Global/run/artifact journal views |
| `tools/knowledge-dashboard/static/glossary.js` | Glossary browse, diff, preview, insert, update, archive, impact, and history UI |
| `tools/knowledge-dashboard/static/evaluation.js` | Evaluation guidance, empty/results/run/progress UI |
| `tools/knowledge-dashboard/static/usage.js` | Concise workflow and canonical-root introduction |
| `tools/knowledge-dashboard/test/importHistoricalEvaluation.mjs` | Verification-only, validated, non-overwriting worktree-to-main copy |
| `tools/knowledge-dashboard/README.md` | Canonical operator guide, output map, recovery and verification instructions |

Required interfaces:

```text
resolveMainWorktreeRoot({ run, allowFallback: false }) -> absolute mainRoot or MAIN_WORKTREE_ROOT_UNRESOLVED
resolveAuthoritativeOutputPath({ mainRoot, requested }) -> confined absolute path or OUTPUT_OUTSIDE_MAIN_ROOT
createRunId({ sourceId, release, now, randomBytes }) -> safe unique string
buildDashboardRoots({ codeRoot, mainRoot }) -> immutable DashboardRoots
createSyncRunRegistry({ roots, configured, adapter, operationLock, journal }) -> SyncRunRegistry
SyncRunRegistry.start({ source_id, release }) -> SyncRun
SyncRunRegistry.resume(runId) -> SyncRun
SyncRunRegistry.retryFailed(runId) -> SyncRun
buildReviewBundle({ artifactIndex, proposalId }) -> ReviewBundle
classifyGoldenEligibility({ page, ingestRecords }) -> CandidateEligibility | SkipDisposition
buildXmindForest({ page, attachments, glossarySnapshot }) -> SourceHierarchy
deriveLeafProjection(sourceHierarchy) -> LeafRecord[]
expandGlossaryTokens({ text, glossarySnapshot }) -> { expandedText, matches }
mutateGlossary({ action, entry, reviewer, reason, expectedDigest }) -> GlossarySnapshot
appendJourneyEvent({ journalRoot, event }) -> persisted hash-chained event
queryJourney({ journalRoot, filters }) -> JourneyEvent[]
listEvalRuns({ mainRoot }) -> EvalRunSummary[]
createEvalRunRegistry({ roots, adapter, operationLock, journal }) -> EvalRunRegistry
importHistoricalEvaluation({ codeRoot, mainRoot }) -> VerificationImportManifest
```

API additions:

| Endpoint | Behavior |
|---|---|
| `GET /api/summary` | Main/output provenance plus corpus, review, sync, journal, and optional-evaluation counts |
| `GET /api/sync-runs` | All canonical runs, attempts, snapshots, terminal states, and latest markers |
| `GET /api/sync-runs/:runId` | S1–S5 phase/item detail, artifacts, blockers, attempts, and journey projection |
| `POST /api/sync-runs` | Start only one configured source/release; server generates run ID |
| `POST /api/sync-runs/:runId/resume` | Resume incomplete items under the same run ID |
| `POST /api/sync-runs/:runId/retry-failed` | Retry eligible failures under the same run ID |
| `GET /api/reviews` | Review bundles, required artifacts, readiness, decision, application, and stale state |
| `POST /api/reviews/:bundleId/decisions` | Append digest-bound `approve` or reason-required `reject` only |
| `POST /api/reviews/:bundleId/feedback` | Append digest-bound reviewer feedback |
| `GET /api/journey` | Filtered global hash-chain-valid event list |
| `GET /api/glossary` | Active/archived entries, current snapshot, match counts, affected candidate bundles, and history |
| `POST /api/glossary/entries` | Insert one case-insensitively unique abbreviation with reviewer/reason and expected snapshot digest |
| `PUT /api/glossary/entries/:entryId` | Update expansion through a new version; raw sources and prior snapshots remain unchanged |
| `POST /api/glossary/entries/:entryId/archive` | Archive one entry with reviewer/reason; hard delete is unavailable |
| `GET /api/eval-runs` | Return `[]` for missing/empty root; list valid completed runs otherwise |
| `POST /api/eval-jobs` | Start one enumerated offline suite in a server-generated main-output directory |
| `GET /api/eval-jobs/:runId` | Durable evaluation progress and result linkage |

## Stages

**Integration branch:** none. Each verified stage PR targets `main` and merges before the next stage branch is created.

### Stage 1 — Main-root authority and genuine empty-evaluation dashboard

**Milestone:** Dashboard code launched from the linked worktree resolves the Git main worktree dynamically, reads/writes only main-owned data/output, and loads every non-evaluation view plus clear Evaluation/Usage guidance while the real main `output/knowledge-corpus` directory is absent.

**Exit gate:** `stage-done` records strict root resolution, proves the real main evaluation root was absent before launch, captures API and Playwright empty-state evidence without deleting data, proves no production read/write touched linked-worktree output, and merges the stage PR.

**Branch:** `codex/knowledge-dashboard-eval-s1`

**Files touched:** `lib/env.mjs`, `lib/output.mjs`, their tests, `tools/knowledge-dashboard/lib/dashboardRoots.mjs`, dashboard readers/server/static Evaluation and Usage modules, focused API/browser tests, and `docs/superpowers/plans/evidence/knowledge-dashboard-evaluation-workflow/stage-1.md`.

**Tasks:**

- [x] Add failing tests for strict `resolveMainWorktreeRoot({ allowFallback: false })`, legacy default fallback, main-output rebasing, and outside-main rejection.
- [x] Introduce immutable `DashboardRoots`; use `codeRoot` only for code/static assets and `mainRoot` for config, knowledge, inventory, state, feedback, and output.
- [x] Add failing eval-reader tests for missing, empty, no-valid-run, valid, malformed, digest-mismatched, unsupported-schema, and unreadable roots.
- [x] Return an empty run list only for missing/empty/no-valid-run; keep invalid/unreadable diagnostics visible.
- [x] Remove the Stage 6 runtime path and hard-coded browser run selection.
- [x] Add suite explanations, exact output files, `Run evaluation`, `Refresh results`, and `Open Usage & Introduction`; the run control remains implemented in Stage 4.
- [x] Capture the real precondition with a read-only probe: main `output/knowledge-corpus` is absent. If it is unexpectedly non-empty, stop with `AUTONOMY-STOP` instead of deleting or moving it.
- [x] Launch from the linked worktree and capture Playwright empty-state, Usage, Overview, Inventory, and root-provenance evidence under main output.
- [x] Open, review, merge the stage PR, and record PR/merge commit plus all evidence in the stage document.

**Verification — automated (blocking):**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Strict main-root/output authority | `npx vitest run lib/tests/env.test.mjs lib/tests/output.authoritativeRoot.test.mjs tools/knowledge-dashboard/test/dashboardRoots.test.mjs tools/knowledge-dashboard/test/mainOutputBoundary.test.mjs` | Exit 0; linked code resolves main data/output and outside-main paths reject |
| A2 | Optional evaluation reader | `npx vitest run tools/knowledge-dashboard/test/evalOptional.test.mjs tools/knowledge-dashboard/test/readers.test.mjs` | Exit 0; absent/empty returns zero runs and corrupt data remains an error |
| A3 | Real empty precondition | `node tools/knowledge-dashboard/test/verifyRealMainEvalState.mjs --expect absent --evidence knowledge-dashboard-evaluation-workflow/s1/empty-precondition.json` | Exit 0; evidence is under main output and reports zero entries without mutation |
| A4 | Dashboard/API empty behavior | `npx vitest run tools/knowledge-dashboard/test/server.test.mjs && npx playwright test tools/knowledge-dashboard/test/browser/dashboard.browser.test.mjs --grep "without evaluation"` | Exit 0; dashboard loads, guidance is present, replay is disabled, inventory remains usable |
| A5 | Worktree boundary | `node tools/knowledge-dashboard/test/assertNoProductionWorktreeOutputAccess.mjs` | Exit 0; traced production reads/writes contain no linked-worktree output path |

**Verification — eyeball (human, evidence pre-captured):**

| # | What to look at | How to get there | What good looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Empty Evaluation page | Use `playwright-cli` against `http://127.0.0.1:4319`, open Evaluation, and capture at 1440 px | Neutral `Not run`; four suite explanations, output map, Run/Refresh/Usage actions; no error banner | `<mainRoot>/output/verification/knowledge-dashboard-evaluation-workflow/s1/empty-evaluation.png` |
| E2 | Inventory without evaluation | Open Knowledge artifacts in the same Playwright session | Artifacts remain selectable/previewable and evaluation absence is informational only | `<mainRoot>/output/verification/knowledge-dashboard-evaluation-workflow/s1/inventory-without-eval.png` |
| E3 | Root provenance | Open Usage & Introduction | Code root may be linked; main, knowledge, and output roots all resolve to the Git main worktree | `<mainRoot>/output/verification/knowledge-dashboard-evaluation-workflow/s1/main-root-provenance.png` |

**Coverage map:**

| Milestone claim | Proven by |
|---|---|
| Dynamic main-root-only authority | A1, A5, E3 |
| Real absent evaluation root is supported | A2, A3, A4, E1 |
| Non-evaluation dashboard remains useful | A4, E2 |
| Evaluation and Usage guidance is clear | A4, E1, E3 |

### Stage 2 — Canonical sync runs and explicit S1–S5 journey

**Milestone:** Each configured-release Sync creates a unique canonical run, processes all discovered QA plans with bounded intra-run parallelism through S1–S5, persists attempts/events/artifacts under main output, regenerates one hierarchical XMind-only golden candidate or explicit skip per page using a pinned glossary snapshot, stops at `awaiting-review` or an explicit partial/failed status, and shows complete run history and progress after reload.

**Exit gate:** `stage-done` captures two unchanged full-release runs with distinct run IDs and the same snapshot digest, zero writes/downloads on the second run, one resume/retry fixture reusing its run ID, S1–S5 browser progress/history, single-sync locking, inventory parity, eight regenerated feature-level XMind candidates from 30 roots, nine explicit non-XMind skips, archived former pilot lineage, hierarchy/leaf digest parity, initial glossary expansion evidence, and merged PR evidence.

**Branch:** `codex/knowledge-dashboard-eval-s2`

**Files touched:** shared run identity, sync lifecycle/command/reporting, sync dashboard registry/adapter/API/UI, schemas/tests, and `docs/superpowers/plans/evidence/knowledge-dashboard-evaluation-workflow/stage-2.md`.

**Tasks:**

- [x] Add failing tests for shared collision-safe run IDs, path safety, same-millisecond uniqueness, and CLI/dashboard parity.
- [x] Migrate new run state to `output/strategy-knowledge/confluence-sync/runs/<run-id>` and create deterministic history/latest indexes without deleting legacy directories.
- [x] Preserve one logical run ID across resume/retry and add immutable attempt IDs/events.
- [x] Name and persist S1–S5 transitions exactly as defined in this plan; expose per-phase totals, worker use, failures, output artifacts, and stop boundary.
- [x] Enforce one global sync operation lock. Allow configured pages within the run to use 4/2/2 bounded workers.
- [x] End a successful sync as `awaiting-review`; never call apply-feedback, XF promotion, golden admission, baseline mutation, or evaluation.
- [x] Implement the initial versioned glossary and exact-token expansion rules for DDA, DA, NDE, ICS, NA, and PS; stamp every derived artifact with the glossary snapshot digest and matched entry versions.
- [x] Preserve each XMind attachment as a root in `source-hierarchy.json`; derive stable leaf IDs/paths from the tree and require node-role plus terminal-leaf disposition for admission.
- [x] Generate one golden disposition per page. Bundle all usable XMind roots into one feature candidate; mark non-XMind pages `skipped:no-xmind-source`; never create page-summary or Markdown golden candidates.
- [x] Replace the active hand-written pilot manifest with regenerated candidates for the eight XMind-backed `26.08` pages. Archive former pilot cases through a migration manifest; do not delete historical case bytes.
- [x] Show all runs, latest markers, snapshot/no-op relationship, attempt history, S1–S5 timeline, blockers, and generated-artifact count in the dashboard.
- [x] Run one full configured release to S5 so at least one release is present in the knowledge inventory; run it unchanged again to prove independent run history and idempotent source snapshot.
- [x] Capture an XMind partial fixture showing unaffected items reach S4/S5 while the failed golden candidate remains blocked with recovery guidance.
- [x] Open, review, merge the stage PR, and record the evidence.

**Verification — automated (blocking):**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Run identity and persistence | `npx vitest run skills/strategy-knowledge/scripts/test/runIdentity.test.mjs skills/strategy-knowledge/scripts/test/confluence-sync/sync-lifecycle.test.mjs` | Exit 0; unique IDs and same-ID resume/retry pass |
| A2 | S1–S5 and bounded parallelism | `npx vitest run skills/strategy-knowledge/scripts/test/confluence-sync tools/knowledge-dashboard/test/syncRunRegistry.test.mjs` | Exit 0; all phase, 4/2/2 worker, lock, partial, resume, retry, and stop-boundary assertions pass |
| A3 | Dashboard sync API/browser | `npx vitest run tools/knowledge-dashboard/test/server.test.mjs tools/knowledge-dashboard/test/syncFeedback.test.mjs && npx playwright test tools/knowledge-dashboard/test/browser/dashboard.browser.test.mjs --grep "sync run history"` | Exit 0; unique run, reload, history, duplicate rejection, and S1–S5 UI pass |
| A4 | Full configured-release inventory | `node tools/knowledge-dashboard/test/verifyConfiguredReleaseSync.mjs --release 26.08 --repeat 2` | Exit 0; both unique run IDs recorded, discovered=accounted=indexed, second writes/downloads=0, same snapshot digest |
| A5 | No implicit promotion/evaluation | `node tools/knowledge-dashboard/test/assertSyncStopBoundary.mjs --release 26.08` | Exit 0; terminal state is awaiting-review and live/eval digests remain unchanged |
| A6 | XMind-only eligibility and pilot regeneration | `npx vitest run skills/strategy-knowledge/scripts/test/corpus/goldenEligibility.test.mjs skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/test/pilotScope.test.mjs && node skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/scripts/build-pilot-corpus.mjs --release 26.08 --verify` | Exit 0; eight feature candidates from 30 XMind roots, nine skips, zero non-XMind candidates, former cases migration-recorded |
| A7 | Hierarchy/leaf and glossary determinism | `npx vitest run skills/strategy-knowledge/scripts/test/corpus/xmindHierarchy.test.mjs skills/strategy-knowledge/scripts/test/corpus/glossary.test.mjs skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/test/sourceAdapter.test.mjs` | Exit 0; raw tree/order preserved, leaf projection stable, six abbreviations expand exact-token/case-insensitively, DDA is not re-expanded as DA |

**Verification — eyeball (human, evidence pre-captured):**

| # | What to look at | How to get there | What good looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Live S1–S5 progress | Start configured release Sync and watch via Playwright | Phase names, bounded workers, counts, run ID, main output path, and stop-at-review message remain visible | `<mainRoot>/output/verification/knowledge-dashboard-evaluation-workflow/s2/sync-s1-s5.png` |
| E2 | Repeated-run history | Open Sync history after two unchanged runs | Different run IDs, same snapshot, second no-op counts, and latest marker are unambiguous | `<mainRoot>/output/verification/knowledge-dashboard-evaluation-workflow/s2/repeated-sync-runs.png` |
| E3 | Partial XMind journey | Open the partial fixture run and failed artifact | Unaffected pages reached staging; failed XMind shows reason, blocker, doctor/repair/waiver path, and retry action | `<mainRoot>/output/verification/knowledge-dashboard-evaluation-workflow/s2/xmind-partial-run.png` |
| E4 | Regenerated pilot scope | Open Golden candidates for release `26.08` | Eight candidate rows name all 30 XMind roots; nine skipped rows show `no-xmind-source`; no old Markdown/page case remains active | `<mainRoot>/output/verification/knowledge-dashboard-evaluation-workflow/s2/xmind-pilot-scope.png` |
| E5 | Hierarchy and glossary preview | Open BCFR-4963 source hierarchy and toggle raw/expanded labels | Expandable tree retains roots/order; DDA, DA, NDE, ICS, and NA matches show requested expansions and glossary snapshot provenance | `<mainRoot>/output/verification/knowledge-dashboard-evaluation-workflow/s2/hierarchy-glossary-preview.png` |

**Coverage map:**

| Milestone claim | Proven by |
|---|---|
| Repeated runs are distinguishable and idempotent | A1, A4, E2 |
| One sync processes many QA plans in bounded parallel | A2, A4, E1 |
| Sync advances S1–S5 and stops before promotion/eval | A2, A5, E1 |
| Resume/retry preserves logical history | A1, A2, E3 |
| A complete configured release is inventoried | A4, E2 |
| XMind failures are visible and isolated | A2, E3 |
| Only XMind-backed pages generate golden candidates | A6, E4 |
| Full hierarchy is preserved while leaf scoring remains deterministic | A7, E5 |
| Glossary expansion is reproducible and snapshot-bound | A7, E5 |

### Stage 3 — Complete dashboard review bundles and journey journal

**Milestone:** Operators can preview every required promotion artifact and raw/expanded XMind hierarchy, maintain the company glossary through insert/update/archive, see readiness and lineage, approve or reason-reject knowledge/XF/XMind-golden bundles, submit feedback, and inspect hash-chain-valid global/run/artifact journeys; no dashboard decision directly changes live retrieval or a golden baseline.

**Exit gate:** `stage-done` captures all review-unit types, mandatory hierarchy/leaf/glossary golden components, glossary review/insert/update/archive and impacted-candidate staleness, approve/reject/feedback behavior, journal chain/timeline/filtering, namespace ownership, non-publication proof, accessible Playwright review journeys, and merged PR evidence.

**Branch:** `codex/knowledge-dashboard-eval-s3`

**Files touched:** review bundle builder/schema, journey journal/schema, feedback integration, server APIs, Reviews/Journey UI, artifact detail, tests, and `docs/superpowers/plans/evidence/knowledge-dashboard-evaluation-workflow/stage-3.md`.

**Tasks:**

- [x] Add failing pure tests for required review components and readiness of domain, operational, XF, waiver, and atomic golden bundles.
- [x] Build bundle views from the artifact index; every component has stable ID, full digest, preview, source version, lineage, and required/optional status.
- [x] Add the Glossary view and versioned store. Support reviewed insert/update/archive only; preview exact match counts and affected candidates before save; reject duplicates, stale expected digests, missing reviewer/reason, hard delete, and invalid tokens.
- [x] On glossary mutation, create a new snapshot, append the corresponding journal event, mark only matching candidate bundles stale, and offer regeneration. Never rewrite raw source or an approved golden in place.
- [x] Add digest-bound Approve, reason-required Reject, and Feedback for every promotable bundle; immutable source/evaluation artifacts remain preview-only.
- [x] Reject golden approval unless source kind is XMind, every attachment root is accounted, every internal node has a role, every terminal leaf has a mapping/exclusion, the glossary snapshot is current, and the normalized plan matches the current QA-plan template.
- [x] Preserve apply ownership: strategy-knowledge for domain/operational/waiver, qa-plan-gap-miner for XF, golden admission for golden bundle.
- [x] Add the hash-chained journal, tail validation, bounded preview deduplication, run/artifact projections, filters, and stale-decision events.
- [x] Display review readiness, decision versus application state, evaluation blocker, and next governed command.
- [x] Prove approve/reject/feedback adds journal events but does not alter live knowledge, XF reservoir, approved golden, or evaluator baseline bytes.
- [x] Capture Playwright journeys for one approval, one rejection, one stale digest, one incomplete golden, and journal drill-down.
- [x] Open, review, merge the stage PR, and record evidence.

**Verification — automated (blocking):**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Review readiness and governance | `npx vitest run tools/knowledge-dashboard/test/reviewBundles.test.mjs tools/knowledge-dashboard/test/reviewDecisions.test.mjs` | Exit 0; all bundle types, required components, owners, approve/reject, and stale rules pass |
| A2 | Journal integrity and projections | `npx vitest run tools/knowledge-dashboard/test/journeyJournal.test.mjs` | Exit 0; chain validation, concurrent append, filters, deduplication, corruption refusal, and projections pass |
| A3 | API security and non-publication | `npx vitest run tools/knowledge-dashboard/test/server.test.mjs tools/knowledge-dashboard/test/syncFeedback.test.mjs tools/knowledge-dashboard/test/pathPolicy.test.mjs` | Exit 0; schemas/origin/CSP/confinement pass and review events do not publish |
| A4 | Browser review journeys | `npx playwright test tools/knowledge-dashboard/test/browser/dashboard.browser.test.mjs --grep "review bundle|journey"` | Exit 0; preview, readiness, approve, reject, feedback, stale, and journal cases pass |
| A5 | QA-plan template gate | `npx vitest run skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/test/referencePlanValidator.test.mjs skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/test/admissionGate.test.mjs tools/knowledge-dashboard/test/reviewBundles.test.mjs` | Exit 0; incomplete or non-template normalized plans cannot approve |
| A6 | Glossary lifecycle and candidate invalidation | `npx vitest run tools/knowledge-dashboard/test/glossaryStore.test.mjs tools/knowledge-dashboard/test/glossaryApi.test.mjs` | Exit 0; insert/update/archive versioning, duplicate/stale rejection, journal events, snapshots, and affected-only candidate staleness pass |

**Verification — eyeball (human, evidence pre-captured):**

| # | What to look at | How to get there | What good looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Knowledge/XF review | Open representative domain and XF bundles through Playwright | Exact artifact, digest, owner, preview, lineage, readiness, approve/reject/feedback, and non-publishing notice are clear | `<mainRoot>/output/verification/knowledge-dashboard-evaluation-workflow/s3/knowledge-xf-review.png` |
| E2 | Golden bundle | Open a complete and incomplete golden candidate | Components and leaf coverage are visible; incomplete approval is disabled with exact blockers; complete bundle has one atomic decision | `<mainRoot>/output/verification/knowledge-dashboard-evaluation-workflow/s3/golden-review.png` |
| E3 | Journey | Open global journey, then filter to one run and artifact | S1–S5, generation, previews, decisions, stale/application/eval status form a readable ordered history | `<mainRoot>/output/verification/knowledge-dashboard-evaluation-workflow/s3/journey-timeline.png` |
| E4 | Glossary maintenance | Open Glossary, preview a candidate change, then exercise insert/update/archive fixtures | Active/archived state, raw/expanded preview, match counts, impacted candidates, reviewer/reason, version history, and rollback-safe snapshot are clear | `<mainRoot>/output/verification/knowledge-dashboard-evaluation-workflow/s3/glossary-lifecycle.png` |

**Coverage map:**

| Milestone claim | Proven by |
|---|---|
| Every required promotion artifact is previewable and decidable | A1, A4, E1, E2 |
| Golden approval is complete and atomic | A1, A5, E2 |
| Journal is durable, valid, and displayed | A2, A4, E3 |
| Dashboard decisions never bypass apply ownership | A1, A3, E1 |
| Company abbreviations are user-maintainable and historically reproducible | A6, E4 |

### Stage 4 — Seeded evaluation, dashboard runner, Playwright walkthrough, and operator guide

**Milestone:** After the recorded empty-state proof, historical worktree evaluation runs are copied non-destructively into canonical main output with a digest manifest, imported and newly launched offline runs are fully drillable, the complete dashboard journey passes automated and manual Playwright verification, and one tested README plus final report explains every command and output.

**Exit gate:** `stage-done` verifies the ordered empty→imported→new-run sequence, historical copy manifest/digest parity, XMind-only active pilot compatibility, hierarchy and leaf metric parity, many-leaves-to-one-scenario scoring, glossary snapshot reproducibility, 33-case real `all` run, 11 detected mutations, zero network attempts, reload-safe progress, sync/eval mutual exclusion, complete manual Playwright evidence, full repository gates, README contracts, final four-stage evidence report, and merged PR evidence.

**Branch:** `codex/knowledge-dashboard-eval-s4`

**Files touched:** evaluation adapter/registry/schema/API/UI, evaluator progress events, verification importer, manual walkthrough tooling, README/help/SKILL/doc-sync/report tests, and Stage 4/final evidence documents.

**Tasks:**

- [x] Assert Stage 1 empty-precondition evidence exists and reports `absent`; never delete main evaluation data to repeat that proof.
- [x] Add the verification-only importer with strict code-root source, main-output destination, evaluator-schema/digest validation, non-overwrite semantics, deterministic imported run IDs, and a copy manifest.
- [x] Import every valid historical run from linked-worktree `output/verification/confluence-corpus/s6` into main `output/knowledge-corpus`; preserve the source tree byte-for-byte.
- [x] Label imported Stage 6 results `legacy-v1/non-xmind-policy` in dashboard metadata. They remain reviewable comparison evidence but cannot satisfy the current XMind-only pilot or baseline gate.
- [x] Add failing evaluation adapter/registry tests for suite allowlist, server-generated run ID, forced offline environment, main-output confinement, bounded logs, durable progress, reload reconnect, failure, duplicate start, and sync/eval lock.
- [x] Add `Run evaluation`, suite selection, progress, reload reconnect, failure detail, automatic result refresh, and case/artifact/retrieval drill-down.
- [x] Extend golden schema/loader/evaluator additively: require hierarchy/glossary v2 for active cases, retain legacy v1 read-only display, group multiple leaf obligations by scenario ID, and report branch preservation/sibling order/section placement without altering terminal-leaf recall denominators.
- [x] Add adversarial compatibility cases proving a dropped leaf still fails, reordered hierarchy is reported, grouped scenarios cover all mapped obligation IDs, an internal `group` node is not scored as a leaf, and a changed glossary snapshot makes a candidate stale rather than changing a baseline.
- [x] Run a real `all` evaluation through the dashboard and verify 14 Phase 0, 11 Phase 4.5, eight golden/candidate cases, 11 detected leak mutations, zero network attempts, output artifacts, and stable digest.
- [x] Perform the manual Playwright walkthrough in the required order and save screenshots/snapshots/traces only under main verification output.
- [x] Write one canonical `tools/knowledge-dashboard/README.md`: prerequisites, main-root rule, startup, sync S1–S5/parallelism/repeated runs, XMind-only golden policy, full-hierarchy/leaf-projection model, glossary lifecycle/expansion, XMind recovery, artifact reviews, apply boundary, journal, evaluation, output map, verification order, and troubleshooting.
- [x] Align `strategy-knowledge` help/SKILL, Usage, and Evaluation with the README through doc-contract tests.
- [x] Run focused, accessibility, changed-module functional-size, whitespace, and full repository gates; add the final-report generator for post-merge four-PR evidence.
- [ ] Open, review, merge the stage PR and verify behavior from merged `main` in a fresh process.

**Verification — automated (blocking):**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Ordered historical import | `node tools/knowledge-dashboard/test/importHistoricalEvaluation.mjs --require-empty-evidence knowledge-dashboard-evaluation-workflow/s1/empty-precondition.json` | Exit 0; main destination only, no overwrite, source unchanged, all copied digests/counts recorded |
| A2 | Imported result compatibility | `npx vitest run tools/knowledge-dashboard/test/evalImportedRuns.test.mjs tools/knowledge-dashboard/test/readers.test.mjs` | Exit 0; imported runs/cases/artifacts/digests are discoverable and drillable |
| A3 | Governed evaluation job | `npx vitest run tools/knowledge-dashboard/test/evalRunAdapter.test.mjs tools/knowledge-dashboard/test/evalRunRegistry.test.mjs tools/knowledge-dashboard/test/server.test.mjs` | Exit 0; offline/main-only/allowlist/progress/reconnect/locks pass |
| A4 | Real dashboard `all` evaluation | `node tools/knowledge-dashboard/test/run-real-evaluation.mjs` | Exit 0; 33 cases, 11 mutations, zero network attempts, digest and five output groups recorded under main output |
| A4b | Orchestrator backtest compatibility | `npx vitest run skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/test/sourceHierarchy.test.mjs skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/test/goldenSuite.test.mjs skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/test/admissionGate.test.mjs` | Exit 0; hierarchy v2 loads, leaf denominator parity holds, grouped scenarios cover all obligations, hierarchy drift reports, non-XMind active admission rejects |
| A5 | Complete browser automation | `npx playwright test tools/knowledge-dashboard/test/browser` | Exit 0; empty-evidence reference, imported results, new eval, sync/review/journal/retrieval and responsive flows pass |
| A6 | README and documentation sync | `npx vitest run tools/knowledge-dashboard/test/readmeCommands.test.mjs test-support/tests/knowledge-corpus-doc-sync.test.mjs && node test-support/knowledge-corpus-doc-sync.mjs --report-main-output knowledge-dashboard-evaluation-workflow/s4/documentation-sync.json` | Exit 0; commands/links/path contracts pass and report is valid |
| A7 | Accessibility, size, and repository gate | `node tools/knowledge-dashboard/test/run-a11y.mjs --main-evidence knowledge-dashboard-evaluation-workflow/s4/a11y.json && node test-support/functional-size-gate.mjs <Stage-4 changed production modules> && git diff --check && npm test` | Exit 0; no serious/critical accessibility findings, changed-module size/whitespace clean, zero failed tests; unrelated legacy size debt is not relabeled as a Stage 4 regression |
| A8 | Final evidence integrity | `node tools/knowledge-dashboard/test/writeWorkflowVerificationReport.mjs` | Exit 0; final report includes four stages, PRs/commits, empty/import/new-run sequence, run IDs, snapshot/digests/counts, Playwright artifacts, main-root proof, and limitations |

**Verification — eyeball (human, evidence pre-captured):**

| # | What to look at | How to get there | What good looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Imported historical results | After A1, use `playwright-cli -s=knowledge-dashboard-verification open http://127.0.0.1:4319`, open Evaluation and an imported run | Imported label, source manifest, cases, metrics, reports, digest, and artifact previews are visible; no worktree path is used as a live reader | `<mainRoot>/output/verification/knowledge-dashboard-evaluation-workflow/s4/imported-evaluation.png` |
| E2 | New evaluation progress and result | In the same session start `all`, reload during execution, and inspect completion | Offline notice, main destination, progress/reconnect, 33 cases, 11 mutations, zero network, digest, and outputs are clear | `<mainRoot>/output/verification/knowledge-dashboard-evaluation-workflow/s4/new-evaluation.png` |
| E2b | Hierarchical backtest case | Open one regenerated golden case and compare Source tree, Obligations, and Reference plan | Full tree is readable; every leaf maps/excludes; grouped scenarios link all obligations; hierarchy metrics and glossary snapshot are visible without inflating scenario count | `<mainRoot>/output/verification/knowledge-dashboard-evaluation-workflow/s4/hierarchical-backtest.png` |
| E3 | Complete manual journey | Use Playwright to traverse Sync history → S1–S5 → artifact review fixture → journal → Evaluation → Retrieval | Every state has provenance, status, next action, and evidence; approval is visibly distinct from application | `<mainRoot>/output/verification/knowledge-dashboard-evaluation-workflow/s4/manual-playwright-walkthrough/` |
| E4 | README usability | Follow only the README from a linked worktree in a fresh terminal | Dashboard starts before eval exists, paths resolve dynamically, repeated runs/review/eval/output locations are unambiguous | `<mainRoot>/output/verification/knowledge-dashboard-evaluation-workflow/s4/readme-walkthrough.md` |
| E5 | Final report | Open the tracked final verification report | All four milestones/gates, commands/results, PRs/commits, run IDs, screenshots, digests, paths, and limitations are linked | `docs/superpowers/plans/evidence/knowledge-dashboard-evaluation-workflow/final-verification.md` |

**Coverage map:**

| Milestone claim | Proven by |
|---|---|
| Verification follows empty then non-destructive historical import | A1, A2, E1 |
| Imported and new evaluations are fully usable | A2, A3, A4, A5, E1, E2 |
| Dual hierarchy/leaf representation remains backtest-compatible | A4b, E2b |
| Manual Playwright covers the complete dashboard journey | A5, E3 |
| One tested README explains the system | A6, E4 |
| Repository and permanent evidence gates pass | A7, A8, E5 |

## Final acceptance criteria

The program is complete only when merged `main` proves all of the following:

- Main-root resolution is dynamic and strict; no production path hard-codes a home or checkout.
- Every mutable production artifact is under `<mainRoot>/output`, and linked-worktree output is never a production input.
- Multiple sync invocations are distinct canonical runs; unchanged runs retain history while sharing snapshot identity.
- One release sync processes its many QA plans with bounded 4/2/2 parallelism through S1–S5 and stops at review.
- Resume/retry reuse a run ID and preserve attempt/event history.
- At least one complete configured release is present in the knowledge inventory.
- XMind failures are visible, recoverable, isolated from siblings, and golden-blocking until resolved or waived.
- Only XMind-backed feature pages generate active golden candidates; every other page has an explicit skip reason.
- The `26.08` pilot is regenerated as eight feature-level candidates from 30 XMind roots and nine non-XMind skips, with former pilot lineage preserved outside the active manifest.
- Every candidate preserves the complete ordered XMind forest and derives deterministic terminal-leaf obligations; human-friendly hierarchy never replaces omission-sensitive leaf scoring.
- Backtest comparison supports many leaf obligations per normalized scenario and reports hierarchy preservation without changing established leaf recall denominators.
- DDA, DA, NDE, ICS, NA, and PS expand case-insensitively as exact tokens through a pinned glossary snapshot.
- The dashboard lets reviewers inspect, insert, update, and archive glossary entries; changes are versioned, journaled, impact-previewed, and never rewrite raw source or approved baselines.
- Every required knowledge, XF, waiver, and golden promotion bundle is previewable and can be approved or reason-rejected in the dashboard.
- Approval is not confused with application; ownership and non-publication boundaries are enforced.
- Global, run, and artifact journeys are hash-chain-valid, filterable, and displayed.
- Dashboard starts with an absent/empty evaluation root and explains how evaluation works.
- Historical worktree evidence is copied only after empty proof, without overwrite, with a main-output import manifest and unchanged source.
- Dashboard can launch one offline evaluation, reconnect after reload, and drill into cases, traces, reports, digest, and retrieval explanations.
- A real `all` run records 33 cases, 11 detected mutations, and zero network attempts.
- Automated and manual Playwright evidence covers empty, imported, new-evaluation, sync, review, journal, retrieval, desktop, and narrow layouts.
- Four stage evidence documents plus the final report link every PR, merge commit, command, result, run ID, digest, screenshot/trace, root proof, and unresolved limitation.

## Implementation gate

This revision is ready for the operator's second-round review. No Stage 1 implementation begins until this run/review/verification design is approved.
