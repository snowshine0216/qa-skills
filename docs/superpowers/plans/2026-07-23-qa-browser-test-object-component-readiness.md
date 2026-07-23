# qa-browser-test Verified Component-Level Object Readiness (A4) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. Checklist 2 of 4 — execute after `2026-07-23-qa-browser-test-manifest-progress-correctness.md`.

**Goal:** Replace boolean-style object trust with structured per-component live-verification evidence; make component statuses authoritative (top-level `created|partial|failed` derived); unblock consumers of ready components while failed siblings stay retryable; demote cached IDs/row-counts/column-IDs without live evidence to advisory.

**Architecture:** A pure `componentReadiness` module owns the verification-record schema, status derivation, and advisory classification. The creator result contract gains a `components[]` section validated at `atomicUnitCommit` before canonical commit; `updateEntryStatus` stores components and derives top-level status. Eligibility (checklist-1 `eligibility.mjs`) gains an object-component gate with reason `OBJECT_COMPONENT_NOT_READY`. A legacy advisory adapter keeps every existing result/manifest readable without reinterpretation.

**Tech Stack:** Node.js 22+ ESM, Vitest, existing object-provisioning modules, `lib/redaction.mjs`, sub-object-v1 + legacy fixtures (`test/fixtures/subObjectV1/{matrix,legacy}.json`).

## Global Constraints

- All roadmap constraints apply. Never mutate the committed fixtures — add new ones for component-aware shapes.
- Component statuses are authoritative; top-level status is ALWAYS derived — no independent writes of `created|partial|failed`.
- Claims without structured live evidence (cached `location`, `object_id`, `grid_col_ids`, row counts, presence-only standalone files) are advisory ONLY — they never satisfy a readiness gate.
- Legacy results/manifests stay readable through the explicit advisory adapter; ordinary reads never fail on legacy shapes.

## Current Seams (verified 2026-07-23; paths under `skills/qa-browser-test/scripts`)

- Status enum + terminality: `STATUSES = ['pending','in_progress','created','partial','failed']`, `HANDOFF_TERMINAL = {created,partial,failed}` (`lib/object-provisioning/objectsManifest.mjs:10-14`); `updateEntryStatus` (:75-93) is the single mutation choke-point (id for sub-object-v1, name for legacy); `summarizeStatus` (:95-114); `incompleteObjectsAtHandoff` (:123-132).
- Legacy entry shape (real fixture `test/fixtures/subObjectV1/legacy.json:75-112`): `created: true` + `status` + cached `location` + free-text `partial_reason`; errors `[{component, code, detail, message, screenshot, captured_at}]` — `component` is a free string.
- sub-object-v1: dual `created` boolean + off-enum authoring `status` values (`planned`, `insert_verified`, …); `updateObjectCreated` raw merge (`lib/test-plan/subObjectV1.mjs:197-203`); `statusRollup` counts `created === true` (:205-227); "sub-objects" are top-level `objects[]` linked by `parent`.
- Commit validation is status-enum-only (`lib/unit-commit/atomicUnitCommit.mjs:77-81`); manifest update at :128-141; inventory sync only on `status === 'created'` (`inventorySyncHook.mjs:30-48`); no `verify_live`/`verified_at` exists anywhere.
- Reconciler: matrix invalid status defaults to **created** (`lib/unit-commit/reconciler.mjs:70-90` — a trust bug); legacy invalid → `partial` (:117-161); standalone file presence alone → `created` (:141-152).
- Eligibility never reads object status (`runStage.mjs:2183-2187`); object readiness surfaces only as the advisory progress-header `ready:` flag (:2263-2273); `KNOWN_VERIFIED_KINDS` static set gates matrix prerequisites (`subObjectV1.mjs:140-150`).
- Retry: legacy `failed`/`partial` are TERMINAL (`isPending` excludes them, `runStage.mjs:1680-1683` + SKILL.md:397-398 — no retry); matrix retries whole pages.
- Stale-evidence problem class documented at `skills/strategy-test/domain-skills/library/report-authoring.md:59` (86-vs-10000 rows; ASCII col-ids dead in zh-CN sessions).
- Agent contract: `.github/agents/qa-object-creator.agent.md` (+ `.claude` mirror) result `{object_name, status, location, started_at, completed_at, errors[]}`; verification is one unstructured step.

---

## Task 1: Pure component-readiness schema and derivation

**Files:**
- Create: `skills/qa-browser-test/scripts/lib/object-provisioning/componentReadiness.mjs`
- Create: `skills/qa-browser-test/scripts/test/object-provisioning/componentReadiness.test.mjs`

**Interfaces:**
- Verification record: `{ component_id, verified_field, observed_value, verified_at (ISO), status: 'ready'|'failed'|'unverified', evidence_ref }` — `evidence_ref` is a run-relative path (screenshot or journal entry); `validateComponentRecord(record)` rejects missing/blank fields, non-ISO timestamps, unknown status, absent evidence_ref for `ready`/`failed`.
- `deriveObjectStatus(components)` → `'created'` (every component ready) | `'failed'` (none ready) | `'partial'` (mixed); empty array → `'failed'` with reason (a component-aware result must verify at least one component).
- `componentReady(entry, componentId)` → boolean over authoritative component records only.
- `classifyAdvisoryClaims(entry)` → `[{ field, value, reason: 'no_live_evidence' }]` for cached `location`, `object_id`, `grid_col_ids`, row/column-count claims, presence-only files — pure classification for reporting.

- [ ] **Step 1: Failing tests** — record validation matrix (each rejected field); derivation truth table incl. empty; `componentReady` on ready/failed/absent component; advisory classification over the real `legacy.json` entry shape (its `location` classifies advisory).
- [ ] **Step 2: Red → Step 3: Implement (pure, < 200-line module) → Step 4: Green.**
- [ ] **Step 5: Commit** — `git commit -m "feat(qa-browser-test): add component readiness schema and derivation"`.

## Task 2: Component-aware creator result contract, validated before commit

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/object-provisioning/objectCreatorBuilder.mjs`
- Modify: `skills/qa-browser-test/scripts/lib/unit-commit/atomicUnitCommit.mjs`
- Modify: `.github/agents/qa-object-creator.agent.md` + `.claude/agents/qa-object-creator.agent.md` (byte-identical mirrors)
- Tests: `test/object-provisioning/objectCreatorBuilder.test.mjs`, `test/unit-commit/atomicUnitCommit.test.mjs`

**Interfaces:**
- Result schema (component-aware, additive): `{ object_name, status?, components: [{ component_id, status: 'ready'|'failed', verification: <Task-1 record> }], started_at, completed_at, errors[] }`. Top-level `status` in the result is IGNORED when `components[]` present — commit derives it; a result carrying both with a mismatch is rejected (`OBJECT_RESULT_STATUS_CONFLICT`).
- `atomicUnitCommit` object path: when `components[]` present, validate every record via `validateComponentRecord` BEFORE canonical commit (`OBJECT_COMPONENT_EVIDENCE_INVALID` → exit 3, result preserved for diagnosis); derive top-level status; legacy no-components results flow through the Task 3 adapter unchanged.
- Prompt/agent contract: creator must live-verify each component after creation (re-read the created artifact: open it, read the field, record observed value + screenshot ref + timestamp) and emit the structured record; cached IDs alone are explicitly labeled advisory.

- [ ] **Step 1: Failing tests** — commit accepts a valid component-aware result and derives `partial` from mixed components; rejects bad evidence records atomically (no manifest/meta/event writes — assert byte-stable run dir); status-conflict rejection; prompt text includes the verification contract (builder test).
- [ ] **Step 2: Red → Step 3: Implement → Step 4: Green.**
- [ ] **Step 5: Commit** — `git commit -m "feat(qa-browser-test): validate component evidence before object commit"`.

## Task 3: Explicit legacy advisory adapter

**Files:**
- Create: `skills/qa-browser-test/scripts/lib/object-provisioning/legacyObjectAdapter.mjs`
- Create: `skills/qa-browser-test/scripts/test/object-provisioning/legacyObjectAdapter.test.mjs`

**Interfaces:**
- `adaptLegacyResult(result)` → component-aware view: one synthetic component `{ component_id: '<object>', status: mapped from legacy status, verification: null }` + `advisory: classifyAdvisoryClaims(result)`; NEVER throws on legacy shapes; marks `provenance: 'legacy_advisory'`.
- `adaptLegacyEntry(entry)` — same for manifest entries (legacy and sub-object-v1 `created` boolean duality: `created: true` maps to an unverified-advisory ready claim, NOT an authoritative ready component).
- All read paths that need component views for old runs go through this adapter explicitly — no silent reinterpretation inside repositories.

- [ ] **Step 1: Failing tests** — real `legacy.json` entries adapt losslessly; sub-object-v1 `created`/off-enum statuses adapt with `provenance: 'legacy_advisory'`; adapter output never satisfies `componentReady` (advisory ≠ authoritative); round-trip preserves original fields.
- [ ] **Step 2: Red → Step 3: Implement → Step 4: Green → Step 5: Commit** — `git commit -m "feat(qa-browser-test): adapt legacy object records as advisory"`.

## Task 4: Manifest storage, derivation, and reconciliation

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/object-provisioning/objectsManifest.mjs`
- Modify: `skills/qa-browser-test/scripts/lib/unit-commit/reconciler.mjs`
- Tests: `test/object-provisioning/objectsManifest.test.mjs`, `test/unit-commit/reconciler.test.mjs`

**Interfaces:**
- `updateEntryStatus` stores `components[]` on entries and ALWAYS derives top-level `status` via `deriveObjectStatus` when components present; direct status writes remain only for legacy/no-component flows.
- Reconciler transforms become component-aware; fix the matrix trust bug: an invalid per-object status reconciles to `'failed'`-side (never defaults to `created` — pin `reconciler.mjs:70-90` change with a named regression test); presence-only standalone files reconcile as advisory-created (component `unverified`), still terminal for dispatch but labeled in reports.
- `summarizeStatus`/`incompleteObjectsAtHandoff` unchanged in shape; handoff warning lists failed components per partial object.

- [ ] **Step 1: Failing tests** — component storage + derivation through the choke-point; matrix invalid-status regression (now fails closed); standalone presence → advisory annotation; summaries stable for legacy manifests.
- [ ] **Step 2: Red → Step 3: Implement → Step 4: Green → Step 5: Commit** — `git commit -m "feat(qa-browser-test): derive object status from authoritative components"`.

## Task 5: Component-scoped eligibility and requirements

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/coverage-contract/eligibility.mjs` (from checklist 1)
- Modify: `skills/qa-browser-test/scripts/lib/pipeline/runStage.mjs` (execution wiring; progress-header `ready:` flag reads derived status)
- Tests: `test/coverage-contract/eligibility.test.mjs`, `test/runStageExecutionUsesTestProgress.test.mjs`

**Interfaces:**
- Requirements: scenario/unit may declare `requires_object_components: [{ object, component_id?, capability? }]` (sourced from objects' `scenarios[]` links + explicit classifier output; absent = no object gate, current behavior).
- `evaluateUnitEligibility` gains the gate: unmet → `{ code: 'OBJECT_COMPONENT_NOT_READY', detail: { object, component_id, component_status } }`; a PARTIAL object with the named component ready UNBLOCKS its consumers (test the exact contract sentence) while failed siblings stay retryable.
- Advisory adapter output never satisfies the gate (legacy runs: gate only activates when authoritative components exist — legacy runs keep current behavior).

- [ ] **Step 1: Failing tests** — partial object, consumer of ready component eligible; consumer of failed sibling blocked with exact reason; legacy manifest → gate inert; blocked reason persisted via checklist-1 Task 5 machinery.
- [ ] **Step 2: Red → Step 3: Implement → Step 4: Green → Step 5: Commit** — `git commit -m "feat(qa-browser-test): gate eligibility on verified components"`.

## Task 6: Component-scoped retry

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/pipeline/runStage.mjs` (`runObjectCreation` pending predicates `:1606`, `:1680-1683`)
- Modify: `skills/qa-browser-test/scripts/lib/object-provisioning/objectCreatorBuilder.mjs` (retry prompt scopes to failed components)
- Tests: `test/runStageObjectCreationManifest.test.mjs`, `test/object-provisioning/objectCreatorBuilder.test.mjs`

**Interfaces:**
- Legacy path: an object with failed components becomes RETRYABLE (today `failed`/`partial` are terminal) up to the existing per-object attempt bookkeeping (`object_start` count < 3); retry dispatch enumerates only failed components ("Components already ready — skip; re-create and re-verify only: …"); ready components' records are preserved verbatim across retries.
- Matrix path: page re-dispatch prompt likewise scopes to non-ready objects/components (page granularity retained).
- Exhausted retries leave `partial` with failed components documented — still terminal for handoff.

- [ ] **Step 1: Failing tests** — partial object selected for retry with component-scoped prompt; ready components' verification untouched after retry commit; third failure terminal; attempts counted via events.
- [ ] **Step 2: Red → Step 3: Implement → Step 4: Green → Step 5: Commit** — `git commit -m "feat(qa-browser-test): retry failed components without discarding verified ones"`.

## Task 7: Reporting + release

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/object-provisioning/auditReportBuilder.mjs`, `lib/run-reporting/finalReportBuilder.mjs`, `lib/run-reporting/reproReportBuilder.mjs`, `lib/object-provisioning/inventorySyncHook.mjs`
- Modify: `skills/qa-browser-test/SKILL.md`, `CHANGELOG.md`, `VERSION`
- Tests: corresponding report suites + `test/skillMdContent.test.mjs`

**Interfaces:**
- Final/audit reports: per-object component table (status, verified field, observed value, verified_at, evidence ref); advisory claims labeled `advisory — no live evidence`; repro reports resolve `uses` through component records when present, adapter otherwise.
- Inventory sync: sync on derived `created` AND per-ready-component for partial objects (component capability recorded); advisory-only records marked `deep: false`.
- BCIN-8194 temp-copy compatibility suite re-run (objects untouched by resume; totals stable); full gate; VERSION/CHANGELOG bump; commit `feat(qa-browser-test): release verified component-level object readiness`.

## Acceptance Checklist

- [ ] Structured verification records (identity, field, observed value, timestamp, status, evidence ref) required for authoritative readiness; validated before canonical commit.
- [ ] Component statuses authoritative; top-level derived everywhere; matrix invalid-status default-created bug fixed.
- [ ] Partial object with ready component unblocks that component's consumers; failed siblings retryable component-scoped; ready evidence preserved across retries.
- [ ] Cached IDs/row-counts/col-ids/presence claims advisory-only; legacy readable via explicit adapter; adapter output never authoritative.
- [ ] Reconciliation, eligibility, repro/final/audit reporting, inventory sync updated; BCIN-8194 temp-copy suite green; `npm test` + `git diff --check` green.
