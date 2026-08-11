# QPO Stage 3 Review Remediation Design

**Status:** Approved for specification on 2026-08-09
**Stage:** Stage 3 remediation only
**Branch:** `codex/golden-backtest-handoff-s3`
**Authoritative review:** `.superpowers/sdd/stage3-execution-plan/final-review.md`, scoped re-review beginning at line 147

## Context

Stage 3 implements the fixture-backed `prepare`, `verify`, `run`, `resume`,
`evaluate`, and `report` campaign commands for the frozen-evidence Golden
backtest. The fixture and repository gates pass, but the required independent
review found seven load-bearing gaps: C1-C3, I3, and N1-N3. The current harness
can persist a rejected event, accept a QPO terminal event without a started
attempt, lose resumability during binding, bypass its production spawn-manifest
validator, trust an unapproved input lock at run time, derive exact verdicts
from authored or tautological evidence, count ineligible rows and invalid
attempts, strand a campaign projection lock, and trust semantic archives after
their bytes have changed or disappeared.

This remediation must close those findings without retrieving live Jira,
GitHub, Confluence, Figma, or research inputs; generating a measured plan;
freezing Stage 4 inputs; creating a PR; or merging the stage branch.

## Goals

1. Preserve an append-only campaign log that cannot be poisoned by a rejected
   transition and can recover the same attempt after process death.
2. Make QPO binding, workspace disposal, locks, leases, and retries explicit,
   idempotent, and crash-recoverable.
3. Enforce the approved input-lock and canonical spawn-manifest contracts on
   the production `run` and `resume` paths.
4. Derive exact evidence from locked Jira/catalog bytes, the bound QPO attempt,
   parsed generated scenarios, and tracked answer sources; never from authored
   exact booleans.
5. Revalidate semantic archive bytes wherever they are consumed and compute
   metrics and repetition completeness only from eligible, valid attempts.
6. Exercise the same trusted exact reader in fixture acceptance without any
   live retrieval.

## Non-goals

- No live campaign input capture or credential setup.
- No Stage 4 lock generation or real-case freezing.
- No measured QPO trial or semantic agent dispatch outside deterministic
  fixtures.
- No change to the approved cohort, lanes, cutoff policy, QPO model policy, or
  answer-set sources.
- No generalized transaction framework outside the plan-quality campaign.
- No repair of historical M4 evidence or resolution of the Stage 4 M7 Figma
  prerequisite.
- No protected-branch merge, integration PR modification, or Stage 4 prompt.

## Decisions Likely to Change

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| Binding recovery state | Persist an explicit `qpo_bound` campaign event between a durable binding and workspace disposal | Infer recovery solely from files, or mark `qpo_completed` before disposal | Medium; changes projection and resume semantics |
| Retry-safe persistence | Create-or-verify exact existing bytes and receipts at attempt-qualified destinations | Delete partial output or allow overwrite | Medium; affects every crash retry and archive invariant |
| Input approval | Read and validate one approved lock snapshot, then pass that immutable snapshot into the QPO runtime | Verify separately and reread by path | Low code cost; high trust-boundary impact |
| Production manifest relay | Adapt real QPO request manifests and pending trace/registry rows to `createQpoInvocation` | Keep production stdout parsing separate | Medium; depends on the real QPO manifest contract |
| Exact coverage | Match only inside parsed scenario blocks and emit precise scenario/answer coordinates | Whole-plan substring or semantic similarity | Medium before Stage 4; changes exact-versus-semantic credit |
| Generated-scenario analysis | Emit one generated row per parsed scenario, with scenario-local source mappings and an `unsupported` flag | Leave `unsupported_rate` at a zero denominator | Medium; affects report schema and reconciliation |
| Archive validation | Share one filesystem-backed semantic archive validator across reuse, reconciliation, discovery, and reporting | Trust receipt JSON after initial copy | Low; strict validation may expose old invalid fixtures |
| Dead-owner recovery | Tokenized owner records plus liveness/staleness checks and atomic quarantine/reclaim | Bare lock directory and timeout | Medium; changes filesystem lock/lease adapters |

## Architecture

### 1. Campaign journal and recovery checkpoints

`eventStore` remains the only writer of `events.jsonl` and
`campaign-state.json`. Under the campaign-global projection lock it reads the
current valid events, projects the candidate event in memory, and appends only
if projection succeeds. It then atomically publishes that already-computed
projection. A rejected event therefore leaves both durable files byte-for-byte
unchanged. Event IDs are unique within the log; an identical retry may return
the existing projection, while a conflicting reuse of an event ID fails.

The projection requires a prior `attempt_started` for every QPO pause, halt,
binding, or completion. These are the complete QPO transition rules:

| Prior stage | Event | Next stage | Rule |
|---|---|---|---|
| absent | `attempt_started` | `qpo_running` | Creates the attempt |
| `qpo_running` | `qpo_paused` | `qpo_paused` | QPO has a pending resumable boundary |
| `qpo_paused` | `qpo_paused` | `qpo_paused` | A resumed invocation reached another pending boundary |
| `qpo_resume_authorized` | `qpo_paused` | `qpo_paused` | An authorized resumed invocation reached another pending boundary |
| `qpo_running`, `qpo_paused`, or `qpo_resume_authorized` | `qpo_halted` | `qpo_halted` | Stops for an operator decision; ordinary resume is forbidden |
| `qpo_halted` | `operator_resume_authorized` | `qpo_resume_authorized` | Requires a canonical same-attempt operator-decision receipt digest |
| `qpo_running`, `qpo_paused`, or `qpo_resume_authorized` | `qpo_bound` | `qpo_bound` | Requires a valid binding digest |
| `qpo_bound` | `qpo_completed` | `qpo_completed` | Requires the same binding digest and successful disposal |
| any other combination | any QPO event | unchanged | Reject before append |

`qpo_bound` means the canonical discovery, input and model coordinates, child
receipt archive, knowledge diff archive, and `qpo-binding.json` are durable and
verified. It does not mean the generator workspace has been removed.
`qpo_completed` is legal only after the workspace has been idempotently
disposed. Evaluation states retain the existing exact-before-semantic order but
receive the same strict prior-state validation; terminal evaluation events
cannot be created from a fresh attempt.

On `resume`, a paused or `qpo_resume_authorized` attempt re-enters QPO. The
latter rule makes a process death immediately after authorization safely
repeatable without issuing another authorization event. A halted attempt
remains stopped unless the native parent has published this receipt at the
canonical attempt path `operator-decisions/<halted-event-id>.json`:

| Field | Required value |
|---|---|
| `schema_version` | `1` |
| `issuer` | `plan-quality-parent-operator-boundary` |
| `status` | `authorized` |
| `identity` | Exact campaign/case/lane/trial/attempt identity |
| `qpo_run_id` | Canonical bound run ID for the halted attempt |
| `halted_event_id` | Current projection's halt event ID |
| `decision_artifact` | Canonical QPO-run path plus current SHA-256 digest |
| `operator` | Nonempty operator ID and authority source |
| `decided_at` | Valid ISO timestamp |
| `no_replace` | `true` |

The receipt is outside the generator workspace and only the native parent
operator boundary may create it, using atomic no-replace publication. The
campaign re-hashes the decision artifact, validates the receipt through a
dedicated injected `validateOperatorDecisionReceipt` boundary, appends
`operator_resume_authorized` with the receipt digest, and only then re-enters
the same QPO run. It never interprets or invents the decision. Reuse requires
the existing event's receipt digest to match and the same validation boundary
to re-read and re-hash both the no-replace receipt and its decision artifact on
every retry before QPO execution. A missing or changed decision artifact makes
the authorization invalid even when the receipt bytes are unchanged. A
`qpo_bound` attempt may
use the same explicit `resume` command, but it does not re-enter QPO or rebuild
archives: it verifies the durable binding, finishes workspace disposal, and
appends `qpo_completed`. A process killed in `qpo_running` may resume only when
the same attempt's persisted workspace and QPO run identity validate; otherwise
recovery fails with drift instead of guessing.

Each JSONL record is canonical JSON followed by a newline and contains a
`record_digest` computed over the event payload without that field. The writer
opens the log in append mode, writes one complete framed record, and syncs the
file before publishing the projection. Replay requires valid framing and
digests for every complete record. If and only if the final bytes are missing a
newline, recovery treats that fragment as a provably incomplete append: under
the projection lock it copies the raw tail to a token-qualified recovery
artifact, truncates to the last valid byte offset, syncs the repaired log, and
rebuilds the projection. Any newline-terminated record with invalid JSON,
framing, or digest is complete-but-corrupt and fails permanently, including
when it is the final record. It is never discarded automatically.

### 2. Idempotent binding and disposal

The production binding runtime is split into focused operations:

- discover and validate the terminal same-attempt QPO run;
- create-or-verify child receipt and knowledge diff archives;
- create-or-verify discovery, issued-receipt, and binding documents;
- verify the complete binding and return its issued digest;
- dispose the generator workspace only after `qpo_bound` is durable;
- treat an already-absent workspace as disposed only when the durable binding
  and archive receipts still verify.

Create-or-verify never overwrites bytes. Publication and recovery follow this
table:

| Observed state | Action |
|---|---|
| Neither destination nor receipt exists | Write and sync a same-directory temporary destination, atomically rename it, then atomically write and sync the receipt |
| Destination exists and receipt is absent | Re-derive the expected bytes from still-durable sources; adopt the orphan only when its digest and content match exactly, then atomically issue the receipt |
| Destination and receipt exist | Re-hash both and reuse only when bytes, identity, digest, and no-replace fields match |
| Receipt exists and destination is absent | Fail as permanent drift |
| Any mismatch | Fail as permanent drift; never delete or overwrite |

The child-receipt source, QPO discovery source, and pre-disposal knowledge
workspace remain durable until all binding destinations and receipts exist, so
an orphan can always be re-derived before disposal. The CLI must not append
`qpo_paused` after a durable `qpo_bound`; later failure leaves the attempt bound
for explicit recovery.

The attempt lease and campaign projection lock use tokenized owner records with
PID, host, and acquisition time. A live local owner is never reclaimed merely
because it is old. A dead local owner is atomically renamed to a
token-qualified quarantine path before removal. A foreign-host or unknown-host
owner always fails closed and requires explicit operator recovery; elapsed time
alone is never authority to evict it. A malformed local owner is reclaimable
only after the lock path itself exceeds the configured stale threshold.
Release verifies the current owner token so an old process cannot delete a
successor's lock.

### 3. Approved input and production spawn boundaries

Production `run` and `resume` call one approved-lock reader before creating a
workspace or process. The reader verifies:

- receipt schema, issuer, campaign, path, status, and no-replace flag;
- the receipt digest against the exact lock bytes it returns;
- all existing `createInputVerifier` family, GitHub partition, Figma, and
  answer-set firewall rules;
- requested case/lane identity and required manifest, cutoff, QPO commit,
  receipt, and knowledge coordinates.

Those immutable bytes, the parsed lane snapshot, and its complete expected
artifact digest ledger are passed into attempt materialization. Every referenced
frozen source is read once into a same-directory or attempt-local temporary,
hashed against the approved ledger, atomically published into the attempt's
immutable input snapshot, and re-hashed at the destination. QPO receives only
the attempt-local snapshot and its deterministically rewritten attempt-local
manifest; it never rereads the external campaign paths. A source that changes
before or during materialization fails before QPO execution.

The materializer atomically publishes
`trials/<identity>/input-materialization.json` with this contract:

| Field | Required value |
|---|---|
| `schema_version` | `1` |
| `issuer` | `plan-quality-input-materializer` |
| `status` / `no_replace` | `issued` / `true` |
| `identity` | Exact attempt identity |
| `approved_lock` | Original path and approved digest |
| `approved_manifest` | Original path and approved digest |
| `derived_manifest` | Attempt-local path and current digest |
| `files[]` | Original path/digest and attempt-local path/digest for every materialized file |

The derived manifest adds `approved_manifest_digest` and
`materialization_receipt` and otherwise changes only file roots to their
attempt-local destinations. QPO task/run stamps, `qpo-binding.json`, and exact
evaluation record and revalidate both manifest digests and the materialization
receipt. This proves the executed derived manifest is a byte-for-byte content
derivative of the approved manifest. `prepare` likewise cannot report an
existing lock as prepared unless its approval receipt validates.

Production subprocess execution is routed through `createQpoInvocation`.
Adapters canonicalize real QPO spawn-manifest paths, read the actual manifest
request document, and ground pending status and attempt identity in the QPO
run's durable registry/trace. Only manifests contained in the canonical attempt
run directory and registered as pending for the same identity are eligible for
relay.

Before stdout emission, the campaign atomically creates a durable relay claim
containing a stable claim ID derived from attempt identity, canonical manifest
path, manifest digest, and retry ordinal. Relay states are `claimed`,
`dispatching`, `completed`, and `failed`. The parent dispatcher atomically changes `claimed` to
`dispatching`, recording the expected child/dispatch identity, before it
spawns. It atomically publishes the parent-attested receipt and changes the
claim to `completed` afterward.

A crash in `claimed` may re-emit the same claim. A crash in `dispatching` never
re-emits or spawns again: the campaign reports `DISPATCH_UNCERTAIN` until the
expected child receipt appears and can be adopted, or an operator records a
terminal failed-dispatch adjudication tied to the claim. The adjudication has
schema version 1, issuer `plan-quality-parent-operator-boundary`, the exact
claim ID/identity/manifest digest, status `confirmed_not_dispatched`, operator
identity, decision time, and `no_replace: true`. It is legal only when the
operator has confirmed that no child or dispatch receipt exists. Acceptance
moves the claim to `failed` and appends `qpo_halted` with the claim digest. It
does not retry automatically. A later parent operator-decision receipt may
authorize the same halted QPO run; the next relay uses an incremented retry
ordinal and a new claim ID. If absence of a prior dispatch cannot be proven,
the claim remains `dispatching` and the attempt remains blocked. This
deliberately chooses fail-closed uncertainty over duplicate work.

A `completed` or `failed` claim is never re-emitted. Conflicting claims,
manifest drift, duplicate lines in one QPO result, and cross-attempt receipts
fail closed. `run-campaign.mjs` remains a dumb printer of validated, durably
claimed paths.

### 4. Trusted exact evidence derivation

`readExactAttempt` remains the single reader for production and fixtures. It
first re-hashes the bound QPO sources and archives. It then reads the Jira
inventory file named by the locked `jira` family, parses the lane's `as_of`
with the existing cutoff implementation, and reclassifies every Jira row.
Missing creation dates, unresolved issue types, a nonterminal inventory, or a
recorded disposition that disagrees with the recomputed cutoff makes exact
evidence invalid.

The expected GitHub search keys come from the recomputed cutoff-valid,
non-defect Jira partition using the existing QPO eligibility function. They are
compared with the independently read GitHub search ledger. The reader never
copies both sides from the same search ledger.

The generated plan is parsed with QPO's scenario parser. Scenario blocks keep
their one-based source line and ordinal. Golden statements are normalized by
Unicode NFKC, lowercasing, replacing all punctuation (including hyphens) with a
space, collapsing whitespace, and comparing whole-token sequences. Defect keys
do not use that normalizer: the existing QPO `extractExplicitJiraKeys` parser
extracts keys from each scenario block and compares normalized uppercase keys.
Golden obligations and defect keys receive exact credit only when their
respective deterministic matcher succeeds inside a parsed scenario block. A
whole-plan or heading-only occurrence does not count.

Matches are sorted by scenario source line and ordinal. A covered answer row's
`generated_coordinate` is the first match and `support_coordinates` contains
all matches in that order; its `answer_coordinate` points to the exact
obligation or defect JSON row. A missing answer row has
`generated_coordinate: null`, an empty `support_coordinates`, and a precise
answer coordinate. Duplicate scenario titles are therefore harmless and
deterministic. Generic strings such as `Product team`, `Design`, and
`Test Environment` cannot receive credit from unrelated prose.

The reader also emits one row per parsed scenario with this contract:

| Field | Value |
|---|---|
| `id` | `generated:<four-digit one-based scenario ordinal>` |
| `kind` | `generated` |
| `priority` | Parsed `<P#>` value, or `other` |
| `status` | `covered` when `support_refs` is nonempty; otherwise `missing` |
| `unsupported` | `true` exactly when `support_refs` is empty |
| `generated_coordinate` | Attempt plan path, digest, scenario start line, ordinal, and title |
| `answer_coordinate` | First support reference coordinate, or `null` |
| `support_refs` | All matched `{kind, id, answer_coordinate}` rows, sorted by kind then ID |
| `judges` | Empty array; generated support is an exact mapping contract, not a semantic coverage judgment |

In reconciliation, a structurally valid generated row becomes `covered_exact`
when supported and `missing` when unsupported. It requires no semantic receipt,
never enters Golden or defect denominators, and contributes only to generated
support counts and `unsupported_rate`. A malformed generated coordinate or
support reference makes the row and reconciliation invalid.

Fixture preparation is updated to write production-shaped Jira and GitHub
catalogs, a lane cutoff, and a scenario-bearing generated plan. Fixture exact
evaluation invokes `issueExactAttempt`; `evidence/exact.json` is removed from
the acceptance path and may be deleted once no test references it. Live-source
tripwires remain active.

### 5. Semantic archive and reporting trust

A shared semantic archive reader lists the destination twice around one read of
every contained file, computes the directory and artifact hashes from that
captured byte map, verifies containment, identity, judge, run number, role,
source/destination digests, no-replace creation, and expected verdict IDs, and
returns a deeply frozen parsed snapshot backed by those exact bytes. A changed
file list or digest rejects the read. Consumers never validate a path and then
reread it. The reader runs:

- before an existing `semantic-receipts.json` is reused;
- before reconciliation reads a semantic receipt;
- while report discovery reads an issued attempt; and
- while repetition completeness is calculated.

Reconciliation remains valid only when exact evidence is valid and every
Golden/defect row's required judge has two complete, independently archived
runs. Generated rows follow the exact-only contract above, remain outside the
recall denominator, and carry their support classification into the report.

Recall denominators include only `covered_exact`, `covered_semantic`, and
`missing` Golden/defect rows. `needs_human_review` and `invalid` rows are
excluded, as the Markdown already claims. Exact and semantic credit also
exclude generated support rows. `unsupported_rate` uses generated rows only.
An attempt is score-eligible only when exact status is valid, reconciliation
status is valid, and the complete expected semantic archive set passes
current-byte validation. For each case/lane/trial, the canonical scoring
attempt is the lowest numeric attempt that is score-eligible. Later eligible
attempts remain visible but are marked `noncanonical_duplicate` and contribute
to no aggregate. If earlier attempts are invalid, the first later eligible
attempt becomes canonical. Metric eligibility is explicit:

| Metric | Attempts | Rows |
|---|---|---|
| Golden, P0, P1, and post-cutoff defect recall | Canonical score-eligible only | Matching Golden/defect rows with `covered_exact`, `covered_semantic`, or `missing` |
| Exact and semantic credit | Canonical score-eligible only | Golden/defect rows only |
| Unsupported rate | Canonical score-eligible only | Generated rows only |
| Judge disagreement | Canonical score-eligible only | Golden/defect `needs_human_review` rows; excluded from recall |
| Primary variance and design-shadow delta | Canonical score-eligible only | Eligible Golden recall per attempt/lane; delta is `null` without both lanes |
| Contamination count | All exact-read attempts | Diagnostic exact measurement; never a score denominator |
| Repetition completeness | Canonical score-eligible attempts only | Distinct required trial identities |

Invalid attempts remain visible in the report's attempt ledger but contribute
to none of the score, disagreement, variance, delta, or repetition metrics.
Noncanonical duplicate attempts have the same exclusion.

## Error Handling

- Invalid input-lock receipts and spawn manifests fail before workspace or
  subprocess side effects.
- Invalid candidate events fail before append and leave replay healthy.
- Existing retry artifacts are reused only after exact digest and identity
  verification; mismatches are reported as drift and never overwritten.
- A crash before `qpo_bound` preserves the workspace and resumes the same QPO
  attempt. A crash after `qpo_bound` finishes disposal without rerunning QPO.
- Missing or modified semantic archive bytes invalidate reconciliation,
  reporting, and repetition completeness.
- A relay left in `dispatching` without its expected receipt is uncertain and
  blocks the attempt; it is never automatically dispatched again.
- Exact invalidity prevents semantic dispatch and scoring.
- Recovery never silently changes attempt, trial, lane, case, campaign, QPO run
  ID, input digest, or model receipt.

## Test Strategy

Every behavior change follows strict RED-GREEN-REFACTOR. The implementation
plan must order focused tests before production edits and include at least:

1. Rejected and duplicate events leave the log and projection unchanged; only
   a non-newline-terminated tail is repaired, while every complete corrupt
   record fails.
2. Fresh QPO terminal/binding events and illegal evaluation transitions fail;
   the valid state sequence, parent-bound receipt validation, and crash retry
   from `qpo_resume_authorized` succeed; changing or removing the decision
   artifact after authorization blocks that retry before QPO execution.
3. Partial binding, orphan adoption, archive reuse, bound-state resume,
   disposal retry, dead local owner recovery, foreign-owner refusal, and
   owner-token races are deterministic.
4. Missing or tampered input approval and source drift during attempt-local
   materialization prevent QPO execution on both `run` and `resume`; task, run,
   binding, and exact evidence bind the approved and derived manifest digests.
5. Real production-shaped spawn manifests reject foreign, unregistered,
   completed, duplicate, malformed, and cross-attempt paths; durable relay
   claims re-emit `claimed`, adopt a matching completed receipt, and freeze
   `dispatching` as uncertain instead of spawning twice; confirmed-no-dispatch
   adjudication halts the attempt and an authorized retry uses a new ordinal.
6. Jira rows are reclassified against `as_of`; search completeness is derived
   from the resulting non-defect partition.
7. Whole-plan prose and headings cannot earn exact credit; scenario-local
   matches yield precise coordinates; generated scenarios populate the
   unsupported denominator.
8. Removed or modified semantic archive directories/artifacts invalidate
   reconciliation, reporting, and repetition; consumers parse only the frozen
   byte snapshot that passed validation.
9. One eligible covered Golden row plus one disagreement reports recall `1.0`;
   invalid attempts contribute to no score aggregate and never satisfy
   repetition; only the lowest eligible attempt per trial contributes.
10. The same-attempt fixture sequence reaches `REPORT_READY` through the
    shared trusted reader without touching a live boundary.

After focused tests, rerun Stage 3 A1-A6, the same-attempt six-command fixture
flow, production non-live tripwires, and the full repository gate. A new
independent whole-branch review must be clean before `stage-done` is allowed.

## Acceptance Criteria

- C1, C2, C3, I3, N1, N2, and N3 each have a direct failing regression test
  followed by a passing implementation.
- No rejected event is durable and no QPO terminal event exists without a
  started same-attempt lifecycle.
- A killed or interrupted process can recover a valid running or bound attempt
  without overwriting archives or reopening a removed workspace.
- Production relays no unvalidated spawn path and executes no QPO attempt from
  an unapproved input lock.
- Fixture and production exact evaluation share one trusted reader.
- Exact coverage and generated support are scenario-local and precisely
  coordinated.
- Metrics and repetition decisions agree with the documented eligibility and
  archive-completeness rules.
- Semantic archive tampering or removal fails closed at every consumer.
- A1-A6, fixture flow, non-live tripwires, repository tests, and diff hygiene
  pass on the final branch.
- The authoritative independent reviewer reports the whole Stage 3 branch
  clean before any stage closure or Stage 4 work.
