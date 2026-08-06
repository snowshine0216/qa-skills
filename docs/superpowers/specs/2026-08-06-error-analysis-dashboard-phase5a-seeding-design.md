# Error-Analysis Dashboard and Phase 5a Seed/Hydration Design

**Date:** 2026-08-06  
**Status:** Approved design, pending implementation plan  
**Driving feature:** BCIN-8194  
**Driving runs:** `20260804T121337Z-20db7926` and `20260804T150842Z-d00df121`

## 1. Purpose

This design addresses four related sources of friction in the run-trace error-analysis
workflow:

1. The L0 feature table lets long values determine column width, pushing later columns
   outside the useful viewport.
2. The artifact route refuses credential-bearing text artifacts, preventing the operator
   from opening `coverage_spine.json`.
3. Relocated phase 5a artifacts are represented twice: the canonical artifact is marked
   `relocated/rejected`, while only its timestamped `.rejected-*` destination opens.
4. Phase 5a asks agents to recreate deterministic review-table structure. Omissions then
   fail post-validation even when the missing rows could have been generated mechanically.

The dashboard changes make evidence readable. The phase 5a change pre-seeds deterministic
worklists and leaves semantic judgments to the reviewer and refactor agents. Existing
quality validators remain authoritative.

## 2. Current State and Evidence

### 2.1 L0 table width

`tools/run-dashboard/static/views/feature-board.mjs` renders the L0 table without a
`colgroup` or `bounded-table` class. Only the leading status-dot column has a width.
`tools/run-dashboard/static/styles/shell.css` also gives `.skill-badge`
`white-space: nowrap`. At desktop width, the five BCIN-8194 skill badges consume the
remaining table width and hide Runs, Population, Status, Notes, and Gate.

Run-detail tables already establish the desired pattern in
`tools/run-dashboard/static/styles/tables.css`: fixed layout, bounded cells, and
`overflow-wrap: anywhere`.

### 2.2 Artifact refusal

`tools/run-dashboard/server.mjs` currently:

1. confines the requested path to the selected run,
2. enforces an 8 MiB limit,
3. scans textual bytes with `credentialFindingsInText`, and
4. returns `403 SENSITIVE_ARTIFACT` when any finding exists.

Playwright reproduced the 403 for:

`output/qa-plan-orchestrator/BCIN-8194/runs/20260804T121337Z-20db7926/coverage_spine.json`

The approved product decision is to remove this credential refusal and serve the raw
artifact. The remaining controls are loopback socket binding, loopback Host validation,
run-directory confinement, the size cap, `nosniff`, and `no-store`.

This intentionally weakens local secret protection. A browser extension, local browser
process, screenshot, or screen-sharing session may observe persisted credentials. The
implementation must not describe raw serving as redaction or as a security improvement.

### 2.3 Rejected artifacts

The reducer correctly keeps the canonical artifact in the ledger and marks it
`relocated/rejected`. The disk scan also discovers the physical `.rejected-*` destination.
The physical destination opens with HTTP 200 today.

The canonical row still passes `artifact.path` to the viewer. After archival, that path no
longer exists. The UI therefore needs a distinct open path:

- display path: canonical artifact path,
- open path: confined `relocated_to` path when relocation is valid,
- provenance: both paths and the relocation state remain visible.

### 2.4 Phase 5a failures and cost

Both driving runs failed their first phase 5a post-validation:

- `20260804T121337Z-20db7926`: the reviewer emitted only section-level coverage
  preservation rows, omitting prior scenario paths; risk rows were also incomplete.
- `20260804T150842Z-d00df121`: the reviewer emitted per-scenario rows, but six rows claimed
  clarification while the refactored draft did not preserve the underlying behavior.

The first failure is mechanical and seedable. The second is semantic and must remain a
validator concern.

Observed phase 5a baselines:

| Run | Attempts | LLM calls | Wall time | Tokens |
|---|---:|---:|---:|---:|
| `20260804T121337Z-20db7926` | 4 | 8 | 5,625,081 ms | 16,849 |
| `20260804T150842Z-d00df121` | 3 | 6 | 2,984,292 ms | 7,943 |
| Aggregate | 7 | 14 | 8,609,373 ms | 24,792 |

The orchestrator already seeds the output draft by copying the input draft before
`qa-refactor` runs. It does not seed the review-note structures that validators later
require.

## 3. Design Decisions

### 3.1 Bounded L0 columns with natural wrapping

The L0 table will adopt the existing bounded-table contract:

- `table-layout: fixed`,
- one explicit track per column through a `colgroup`,
- `max-width: 100%`,
- normal white-space and `overflow-wrap: anywhere` in cells and tags,
- natural row growth with no line clamp or hidden content.

The status-dot track remains fixed in pixels. Remaining tracks use percentages weighted
toward Feature and Skills. The percentages are a presentation detail covered by browser
verification; the contract is that every declared column owns a bounded track and content
is not clipped.

The `.tbl-wrap` container remains as a defensive narrow-viewport fallback. Desktop
verification must show all columns without horizontal document scrolling.

The browser contract uses the real BCIN-8194 L0 row from the driving data at these
viewports:

- desktop: 1440 × 900,
- mobile: 390 × 844.

At desktop width, `document.documentElement.scrollWidth` must equal
`document.documentElement.clientWidth`; the L0 table bounding box must be contained by
`.tbl-wrap`; all eight header cells must have positive, non-overlapping bounding boxes;
the right edge of Gate must not exceed the wrapper's right edge; and the BCIN-8194 Skills
cell must be taller than one computed line while every skill badge remains fully visible
(`scrollWidth <= clientWidth` and `scrollHeight <= clientHeight`). At mobile width,
horizontal overflow is allowed only inside `.tbl-wrap`: the document itself must not
scroll horizontally, every column must keep a positive bounded track, and cell content
must remain unclipped while the wrapper scrolls.

### 3.2 Raw textual artifact serving

The credential scan and `SENSITIVE_ARTIFACT` response will be removed from
`routeArtifact`. Tests that expected 403 will become positive raw-serving tests.

The route will retain:

- safe skill/feature/run segments,
- canonical path confinement,
- file-only checks,
- the 8 MiB cap,
- accurate content type,
- SHA-256 response metadata,
- `x-content-type-options: nosniff`,
- `cache-control: no-store`,
- loopback-only server and Host-header protection.

Rendered Markdown and raw textual paths must both use `no-store`.

### 3.3 Canonical relocated-artifact alias

Artifact identity and served-byte provenance are separate fields:

- `identity_path`: canonical ledger path; stable annotation and provenance key,
- `identity_sha256`: canonical digest from the ledger when present,
- `open_path`: server-confined current file target,
- `served_path`: the path whose bytes the artifact route actually returned,
- `served_sha256`: digest of the returned bytes.

The pure artifact model retains canonical identity and proposes the relocation candidate.
After the view model is built, the server I/O edge resolves and confines that candidate
against the run directory before adding `open_path` to the response. A pure selector then
chooses the proposed target:

1. use `relocated_to` when the artifact state is `relocated` and the destination is present
   on disk;
2. otherwise use the canonical path when present;
3. otherwise render non-openable missing state.

The server remains the final confinement boundary both while decorating run detail and
again when `/api/artifact` serves bytes. The UI must not infer safety from a string
prefix. An outside-run or dangling candidate produces no `open_path`.

The canonical row remains labeled with the canonical name and `relocated/rejected`.
Opening it displays the relocated bytes and both canonical and physical paths. The
physical `.rejected-*` scan row may remain visible because it is real disk evidence; no
deduplication is required for this change.

Annotations remain keyed to `identity_path`, never `open_path`. L3 compares
`served_sha256` only with the digest recorded for `served_path` when the physical target
has its own scan/ledger record. It displays `identity_sha256` separately and does not
report a canonical hash mismatch merely because the canonical path was relocated.

### 3.4 Deterministic phase 5a review seed

A new pure seed builder will derive row identities from pre-phase-5a artifacts. It must
not decide whether coverage is good, whether a risk is direct, or which scenario should
survive a merge.

The seed includes:

1. **Artifact Inventory**
   - one entry per reviewable context artifact,
   - one child entry per Markdown `##` section,
   - `(document)` for files without such headings.
2. **Context Artifact Coverage Audit**
   - one row per artifact/section identity,
   - prefilled identity and source fields,
   - explicit unresolved fields for reviewer judgment.
3. **Coverage Preservation Audit**
   - one row per prior-draft scenario path,
   - `prior_round_status = present`,
   - unresolved current status, disposition, evidence, and reason.
4. **Section Review Checklist**
   - one row per canonical checkpoint required by the current rubric.
5. **Acceptance Criteria Coverage Audit**
   - one identity row per AC from the coverage ledger.
6. **Coverage Completeness Lens Audit**
   - all nine fixed lens identities.
7. **Risk Traceability Audit**
   - one identity row per ledger risk vector with its fixed id and priority.

Unresolved fields use one reserved sentinel owned by the seed module. The sentinel must
not be a valid business value.

Each seeded table has a strict hydration schema. Implementations reuse existing exported
contract enums where available instead of maintaining divergent copies:

- Context coverage disposition is `consumed`, `referenced`, `excluded`, or
  `out_of_scope`; consumed and referenced rows require a valid mapped plan section and
  concrete notes, while excluded and out-of-scope rows require a concrete reason.
- Coverage preservation uses `prior_round_status = present`,
  `current_round_status ∈ {preserved, clarified, split, removed, deferred, out_of_scope}`,
  and `disposition ∈ {pass, rewrite_required}`. Evidence and reason are mandatory.
- Section checklist contains exactly one identity for each of the ten values exported by
  `CANONICAL_TOP_LAYERS`: EndToEnd, Core Functional Flows, Error Handling / Recovery,
  Regression / Known Risks, Compatibility, Security, i18n, Accessibility, Performance /
  Resilience, and Out of Scope / Assumptions. Status is `pass`, `fail`, or `n/a`;
  evidence is mandatory, and fail requires a non-`none` action.
- AC disposition is `mapped`, `unmapped`, or `out_of_scope`; mapped rows name at least one
  scenario and out-of-scope rows cite evidence.
- Lens applicability is `yes` or `no`; status is `pass`, `fail`, or `n/a`.
  Applicable rows require evidence, and failed rows require a concrete gap summary.
- Risk coverage is `direct`, `partial`, `deferred`, or `none`; route and disposition are
  mandatory. Risk disposition is exactly `pass`, `rewrite_required`, `deferred`, or
  `out_of_scope`; any deferral or out-of-scope disposition must satisfy the existing
  approved-deferral/evidence contract.

Unknown values, empty substantive fields, sentinel aliases, and values consisting only
of punctuation are hydration failures. These checks make the seed stricter than the
currently permissive table parsers without granting semantic credit.

### 3.5 Seed lifecycle

Each round has two orchestrator-owned immutable artifacts outside `context/` so they do
not become recursive inputs to `listContextAuditRequirements`:

- `seeds/phase5a_review_r<N>.md`: the Markdown template,
- `seeds/phase5a_review_r<N>.json`: schema version, ordered identities, normalized
  input hashes, generation code identity, and `seed_digest`.

The digest is SHA-256 over canonical JSON containing the schema version, ordered identity
records, and SHA-256 values for every normalized seed input. It is not derived from
timestamps, absolute checkout paths, or agent output.

The seed is created after every artifact-producing phase 5a prepass—including collapse
advisories and duplicate-candidate overflow emission—and before the reviewer prompt is
finalized. The reviewer reads the immutable seed and writes the ordinary round-specific
review-notes artifact; it never modifies the seed. This keeps ownership explicit:
orchestrator-owned template/manifest versus agent-owned hydrated notes.

Before reviewer dispatch:

1. Resolve round paths and complete all artifact-producing prepasses.
2. Hash the final input set and build the deterministic seed pair atomically.
3. If an identical immutable seed pair already exists, reuse it.
4. If a non-identical pair exists for the same round, stop with `SEED_INPUT_DRIFT`;
   never overwrite it.
5. Trace both seed artifacts as orchestrator outputs and reviewer inputs.
6. Add their paths and digest to the reviewer prompt.

After reviewer completion and before `qa-refactor` dispatch, validate hydration against
the immutable manifest. Persist the SHA-256 of the complete hydrated review notes into the
round state before dispatching `qa-refactor`. A hydration failure archives the reviewer
output and seed pair without spending a refactor call. Only a schema-complete review
dispatches `qa-refactor`.

On any rejected round, existing round archival is extended to relocate the hydrated
notes, seed Markdown, and seed manifest together and record every relocation. The next
round gets a fresh pair derived from that round's actual input draft and completed
prepasses.

Resume uses this explicit recovery matrix:

| Seed pair | Review summary + notes + delta | Action |
|---|---|---|
| absent | all absent | generate seed pair; dispatch reviewer |
| complete and digest-valid | all absent | reuse seed pair; dispatch reviewer |
| complete and digest-valid | all complete and hydration-valid | do not redispatch reviewer; continue to refactor |
| absent | any review artifact present | archive all occupied review artifacts; regenerate seed; redispatch |
| partial or digest-invalid | any state | archive the seed fragment and all occupied review artifacts; regenerate and redispatch |
| complete | strict subset of review artifacts | archive the seed pair and occupied subset; regenerate and redispatch |
| complete | all complete but hydration-invalid | archive the seed pair and review artifacts; regenerate and redispatch |

“All complete” means the cache-key review summary plus round-specific review notes and
review delta are all non-empty. Archival records every relocation before any path is
reused. No reviewer dispatch occurs into an occupied agent-output path.

### 3.6 Hydration validation

A new validator runs before the existing semantic validators and checks:

- the seed identity manifest is structurally valid,
- the seed digest recomputes from the declared normalized inputs,
- every seeded identity appears exactly once in hydrated review notes,
- no reserved sentinel remains,
- no unknown duplicate identity was introduced,
- the hydrated artifact identifies the seed digest it consumed,
- every table satisfies the strict field enums and conditional requirements in §3.4.

Hydration validation runs twice: once before `qa-refactor` to avoid a wasted refactor
call, and once inside post-validation. The second pass requires the review-notes bytes to
match the persisted pre-refactor SHA-256 exactly; structural equivalence is insufficient.
This proves `qa-refactor` did not modify reviewer evidence. Hydration checks structure and
substantive field shape only. Existing validators continue to decide semantic correctness.
In particular, a fully hydrated row that claims `clarified` still fails when the target
draft does not preserve the scenario behavior, as happened in the second driving run.

### 3.7 Experiment flag and rollout

The switch is `FQPO_PHASE5A_REVIEW_SEED=0|1`. Its resolved boolean is stamped onto
`task.json` as `phase5a_review_seed_enabled` before the first phase 5a dispatch and is
sticky for that run. A later environment change cannot alter an in-progress run.

During the experiment, both values are explicit and unset is an error in the benchmark
runner. Production initially defaults unset to `0`. After the exit gate passes, a
separate rollout change flips the production default to `1`; explicit `0` remains the
rollback seam.

The flag selects only whether deterministic review-note seeding runs. It does not select
an agent runtime, bypass validators, or change the spawn manifest protocol.

## 4. Data Flow

### Dashboard

```text
run report + disk scan
  -> canonical artifact model
  -> select display path and confined open path
  -> artifact link
  -> /api/artifact
  -> raw or rendered bytes + sha256
```

### Phase 5a

```text
prior draft + context inventory + coverage ledger + rubric identities
  -> pure seed model
  -> immutable Markdown seed + identity manifest
  -> qa-reviewer hydrated review notes
  -> pre-refactor hydration validation
  -> qa-refactor draft/sidecar update
  -> post-refactor hydration revalidation
  -> existing semantic validators
  -> pass or ordinary archived rejected round
```

## 5. Error Handling

- Seed input parsing failures stop before dispatch with a typed message naming the
  unreadable input; the system must not dispatch against a partial seed.
- Atomic seed writes prevent a process interruption from leaving a valid-looking partial
  review artifact.
- Occupied partial review states follow the recovery matrix and are archived before
  redispatch.
- A missing or outside-run relocation destination remains non-openable and is reported as
  missing; it is never silently redirected.
- Artifact path traversal and symlink escape continue to return `403 OUTSIDE_RUN_DIR`.
- Oversized artifacts continue to return `413 ARTIFACT_TOO_LARGE`.
- Hydration omissions produce a focused list of missing identities and unresolved
  sentinels. They do not auto-fill or auto-pass.

## 6. Test Strategy

All implementation follows red-green-refactor.

### Dashboard unit/integration tests

- L0 emits `bounded-table` and one `colgroup` track per header.
- L0 cell and badge styles permit natural wrapping.
- Desktop/mobile geometry satisfies the exact bounding and scroll assertions in §3.1.
- Credential-shaped JSON and text return HTTP 200 with exact bytes and SHA.
- Outside-run credential-shaped files remain blocked by confinement.
- Rendered Markdown responses include `no-store`.
- A canonical relocated artifact receives a confined `open_path` at the server edge.
- Dangling or outside-run relocation targets do not become links.
- Annotations remain keyed to `identity_path`.
- Canonical identity and served-target paths/digests remain distinct in L3.

### Phase 5a unit tests

- Seed output is deterministic and idempotent.
- Artifact/section, scenario, checkpoint, AC, lens, and risk identities are complete.
- Seed generation does not make semantic judgments.
- Seed generation runs after every artifact-producing reviewer prepass.
- Immutable seed drift fails closed instead of overwriting.
- Every partial-resume state follows the recovery matrix without overwriting evidence.
- A new round derives identities from its own input draft.
- Hydration rejects missing, duplicate, unresolved, invalid-enum, and substantively empty
  identities before refactor dispatch.
- Hydration accepts complete rows but does not suppress downstream semantic failures.
- Post-validation requires exact review-notes byte equality with the pre-refactor digest.
- Failed seeded artifacts and manifests follow existing relocation/archive behavior.

### Browser verification

Use Playwright CLI, headed, with fresh snapshots before every click:

1. Open the real BCIN-8194 L0 fixture at 1440 × 900 and 390 × 844.
2. Execute the exact geometry assertions in §3.1 and capture their values with each
   screenshot.
3. Open both driving run details.
4. Click `coverage_spine.json`; confirm L3 HTTP 200 and visible JSON.
5. Click canonical `review_delta_BCIN-8194_phase5a_r1.md`; confirm L3 HTTP 200, a
   `relocated/rejected` provenance indication, separate identity/served paths and hashes,
   and rejected review content.

Store evidence under `output/playwright/error-analysis-dashboard/`.

## 7. Paired Phase 5a Evaluation

### Fixtures

Create two immutable fixture snapshots from the driving runs immediately before phase 5a.
Exclude phase 5a and later generated outputs while retaining all inputs, task/run state,
trace prerequisites, provenance, and expected artifacts required by the canonical eval
harness. Never edit the archived source runs. Each fixture manifest pins the sorted
relative-file list, every file SHA-256, source run id, source commit, VERSION, and fixture
generator code hash.

### Runs

Run two paired repetitions per fixture, counterbalanced to reduce order/cache bias:

- repetition 1: control then treatment,
- repetition 2: treatment then control.

This is eight phase 5a executions total. Each execution starts from a fresh copy of the
same fixture and explicitly stamps `FQPO_PHASE5A_REVIEW_SEED`.

All executions pin the same code revision, fixture digest, subagent runtime, agent file
digests, model id, inference settings, evaluator code digest, and environment-isolation
configuration. Dispatch receipts are mandatory. Any unattested identity, unmeasured LLM
call, mismatched digest, or changed inference setting invalidates the pair rather than
silently entering the aggregate.

The registered phase 5a evaluator must be corrected as part of this work to resolve the
latest round-specific notes and delta through the production review-round resolver rather
than legacy stable paths. Its resolver behavior is covered by fixture tests before the
paired experiment.

The blind grader uses that same resolver, then passes notes through a pure
`buildPhase5aGradingProjection` before dispatch. Seed provenance in hydrated notes is a
single structured machine-owned HTML comment with the prefix
`QPO_PHASE5A_EVAL_META`; the projection strips only syntactically valid comments with that
prefix. It rejects malformed or residual `QPO_PHASE5A_EVAL_META` markers, not ordinary
domain prose containing words such as “control” or “treatment.” No arm/run/trial field is
written outside that marker.

Before arm assignment, the experiment orchestrator creates opaque grading-case ids,
persists the id-to-execution mapping in experiment state that is never sent to the grader,
and passes the selected `opaqueCaseId` explicitly into the pure projection. The projection
contains no randomness: identical notes plus the same recorded opaque id produce
byte-identical grader input. Resume reuses the persisted ids. Tests cover repeatability,
malformed marker rejection, metadata stripping, and legitimate phrases such as “access
control” remaining intact.

The grader receives only the opaque id, variant-neutral review-notes projection, and the
existing actionability/citation rubric.
The grader dispatch receipt and projection SHA are recorded so both arms can be proven to
use the same grader model, settings, prompt revision, and normalization code.

### Quality gates

Treatment must satisfy all of the following across both fixtures:

- zero `HALT_REASON: validation-failed` events,
- every phase 5a post-validator passes,
- every pre-phase-5a scenario is exact-preserved or has a valid preservation mapping,
- no decrease in mapped AC coverage,
- no decrease in direct P0/P1 risk coverage,
- no fixture-feasibility, vacuity, executable-step, or journey-synthesis regression,
- every registered deterministic phase 5a evaluator check passes,
- blind phase 5a grader scores for actionability and citation quality are each at least
  4/5, and the treatment mean for either dimension is not more than 0.5 below the paired
  control mean,
- no unresolved seed sentinel or missing seed identity.

Every one of the four treatment executions—two fixtures times two repetitions—must satisfy
the halt and quality gates independently. Aggregate success cannot hide one failed
treatment execution.

A critical quality regression is any failed semantic/post-validator, any failed
registered deterministic evaluator check, any blind-grader dimension below 4, or a
treatment-minus-control mean below -0.5 on either grader dimension.

### Cost gates

For the primary token gate, each completed phase 5a LLM call contributes
`input + output`, exactly matching the dashboard reducer's `tokens_total`. Every call must
have measured input and output components. Cache-read and cache-creation tokens are
reported as separate diagnostic totals and never folded into `tokens_total`. For wall
time, each attempt contributes the elapsed milliseconds from its phase 5a cost-event
`start` to its matching `end`, including dispatch wait and excluding interleaved phase 5b
time. Variant totals sum all valid attempts and both repetitions.

The paired aggregate treatment must:

- use at most 80% of control tokens,
- use at most 80% of control phase wall time,
- avoid an individual-run regression greater than 5% on either measure.

Ratios use unrounded integer totals: `treatment / control <= 0.80`. The individual gate
applies to each matched fixture/repetition pair and requires
`treatment / control <= 1.05` for both tokens and wall time. All four pairs must pass;
reports may round display values only after pass or fail is computed.

Historical aggregate values (24,792 tokens and 8,609,373 ms) are diagnostic context, not
the paired control denominator. The paired control is required because runtime and model
conditions can change.

The comparison report must include every fixture/trial/variant value, execution order,
fixture/code/agent/model/runtime/evaluator identities, complete token-measurement
coverage, attempt timing boundaries, validator results, halt counts, grader scores,
quality deltas, exact ratios, and invalidated pairs with reasons.

## 8. Acceptance Criteria

The design is complete when implementation evidence proves:

1. Every L0 column has a bounded track and long content wraps without clipping.
2. `coverage_spine.json` opens through the dashboard with HTTP 200.
3. Canonical rejected phase 5a artifacts are visible and open their confined relocated
   bytes.
4. The phase 5a reviewer receives a complete deterministic worklist and hydrates rather
   than reconstructs its mechanical rows.
5. All four treatment executions independently avoid validation-failed halts and satisfy
   the quality gates.
6. Treatment meets the quality and 20% aggregate time/token reduction gates.

## 9. Explicit Non-Goals

- No remote dashboard mode or dashboard authentication.
- No redaction or secret-safe preview.
- No mutation or restamping of historical run reports.
- No automatic semantic disposition, accepted-risk decision, or merge-target invention.
- No removal, weakening, or bypass of existing phase 5a semantic validators.
- No broad redesign of phase 5b, phase 6, or phase 7.
