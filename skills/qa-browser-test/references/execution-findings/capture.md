# Immediate execution issue capture

During normal v1/v2, coverage-contract v3 or operator-authorized edited-plan execution, capture meaningful product, automation and tool problems
immediately when recognized, before recovery and before the terminal result. Keep recovered
issues even when the case passes. Routine successful waits need no issue. Test outcomes,
coverage accounting, behavioral findings and reusable Strategy Test knowledge retain their
existing owners; an execution issue is a separate operational record.

## Executor recipe

1. Write an observation payload to the private attempt scratch location in your dispatch.
2. Run the dispatch's `executionFinding.mjs capture` command unpiped.
3. Read its JSON response and retain `record_id` and `record_path`.
4. Enrich/recover the same record using its `record_id` and a fresh `observation_id`.
5. For a retry of the same write, reuse the same `observation_id`; retries are idempotent.
6. On nonzero exit, pause this affected executor before another browser action or terminal
   result, preserve the payload and notify the orchestrator. Correct rejected input or repair
   storage, then repeat the same observation. Missing facts alone leave a partial record.

Supply exact observed facts; passwords, cookies, tokens and credential values stay out of the
payload. The runtime additionally redacts known credential values, including short values,
URL credentials, secret query/fragment components and authorization strings before storage.

## Public capture/read boundary

`captureExecutionFinding` lives in the execution-findings lifecycle module;
`readExecutionFindings` lives in its storage module (import each from its physical home).
`captureExecutionFinding({ runDir, finding, secrets?, now?, onFailure? })` returns
`stored`, `record_id`, `record_path` and `readiness`. Runtime callers normally omit `secrets`
so the shared environment loader resolves configuration from the run’s primary checkout
(with the existing main-root override supported), then merges process environment values; an explicit list is an injected
boundary for tests. `now` is an ISO timestamp. `onFailure` receives a sanitized pause notice.

The standalone entry supports `capture <runDir> --from-file <payload> [--credentials-file <path>]` and `read <runDir>`.
Edited-plan dispatch supplies its pinned credential source with this optional flag; capture
combines that file’s secret values with the ordinary runtime/process secret set. A missing
explicit source is rejected. Credential values never appear in the command or seed payload.
The payload must be inside this run, and every evidence reference must be a run-relative
path with no traversal or symbolic link. A supplied context run identity must match the run.
The command returns JSON and exits 3 on rejection or exhausted persistence retries.

`readExecutionFindings(runDir)` returns authoritative current records, `index_path`,
`unresolved`, `errors` and `failures`. Reads reconstruct the projection from record JSON;
a missing/stale index does not erase a saved observation. Capturing/retrying regenerates
record Markdown and the physical index. The standalone `read` additionally performs the locked repair described below. Use this boundary for subsequent resume,
blocker/exclusion and report adapters instead of creating independent stores.

## Observation payload

Required: `category` (`issue`, `blocker` or `excluded_case`) and a nonempty `observation_id`.
An optional `record_id` selects an existing stable record; otherwise the first capture derives
one from category, problem title and reproduction context; unit/check coordinates do not split a shared issue. Always use the returned identity for enrichment.

| Field | Human meaning |
| --- | --- |
| `title` | Concrete problem in plain language, including full identifying names |
| `context` | `run_id`, `unit_id`, `check_id`, `mode`, `attempt`, `source_revision`, optional edited-plan `source_shard`, `environment`, `project`, `build`, actual observed `url`, actual `username`, observed `role` |
| `affected_cases` | Objects containing internal `id` and full human `name`; additions retain earlier affected cases |
| `object_names` | Full report, filter, folder, dashboard and other object names |
| `prerequisites` | Complete setup, access and existing-object conditions, in order |
| `steps` | One actual action per array item, literal UI labels, menu paths and entered values; renderer numbers items |
| `intended_steps` | Numbered planned actions that have not been attempted; always presented separately from actual steps |
| `original_disposition`, `decision_reason` | Original case status and the full reason for its exclusion/block; the first decision is preserved during enrichment |
| `related_records` | Optional supporting links, each with `record_id`, `category` and full human `title`; the current file repeats all required context |
| `expected`, `actual` | Inline results rather than a status or external reference |
| `current_state`, `next_action` | Current application state and exact action required to continue |
| `reset` | Cleanup/reset instructions, or an explicit observed statement that none is needed |
| `disposition`, `trials`, `controls`, `limitations` | Reproduction outcome, attempts, controls and limits of the claim |
| `observation`, `state` | This observation and current state, such as `open`, `recovered` or `resolved` |
| `evidence` | Optional supporting run-relative paths; cannot substitute for recipe text |

Persist genuinely unavailable details explicitly. Omit unknown fields or use an honest
`Unavailable — ...` statement; never invent a URL, user, step or object. Append discoveries,
recovery and changed hypotheses under new observation identities. History retains timestamps,
attempt context, actual result, current state, exact next action and supporting evidence.
An enrichment updates the current recipe while preserving earlier observations.

## Blockers and deliberate exclusions

Capture a `blocker` for each prevented case with its exact prerequisites, stopped action,
expected/actual condition and next action. An unknown cause needs no shared issue. Create
one shared issue only for a directly observed common problem, then link every affected
case's independent blocker; identical scheduler strings alone do not establish common cause.

Capture an `excluded_case` for every deliberate out-of-scope, skipped, deferred, manual-only
or unsupported decision that existing policy makes. Preserve its original status/reason.
Pending selection and inactive conditional checks retain their existing accounting. A
pre-login record leaves observed URL/username/role explicitly unavailable, and separates
planned actions from actual attempts. Configured credentials or application URLs are not
proof that an account logged in or a page was visited.

The normal orchestrator captures scope exclusions before browser effects and scheduler
blockers before dispatch. It uses `captureOrchestratorDispositions` from its physical domain
module, with the same capture/read store. Executor observations use the ordinary capture
command. The programmatic `captureCaseDisposition` producer accepts a full `scenario`, a
human `reason`, optional observed `context` and recipe `details`; capture returns the stable
record identity for later updates. `captureObservedOutage` accepts one explicitly observed
issue and per-case details and creates the shared issue followed by independent blockers.

Readiness checks human facts rather than optional internal check/revision metadata.
Supporting observation labels may accompany full names and recipes. Missing observed
facts leave a partial record; semantic review must still judge standalone reproducibility.

## Standalone reproduction review

A complete record gives the reader everything needed to repeat the action with ordinary
authorized application access. The reader must not need another artifact or this chat.
Use full names and concrete UI actions, including values to enter. Explain controls and
limitations inline. Internal identifiers belong in metadata. “See failed.md”, unexplained
observation numbers, fixture aliases and abbreviated acceptance codes cannot replace prose.

Readiness is an advisory content check, not permission to pause or a claim that reproduction
has happened. Missing fields, unavailable placeholders, external-instruction recipes and
unexplained fixture/observation shorthand remain partial. An independent closed-book review
must establish readability and execution sufficiency; field presence cannot do so.
The integrated live pilot owns actual browser/resume and closed-book reproduction proof.

## Persistence and failure policy

Each run owns `execution-findings/issues/`, `blockers/` and `excluded-cases/`; each record
has authoritative JSON plus readable Markdown. The index is derived. Atomic replacement and
a dedicated interprocess run lock serialize updates, including shared-record enrichment.
An observation acknowledged as stored remains in history even if another writer appends.

Capture tries at most three times, waiting 50 ms between failed attempts; each lock admission
has a 1500 ms timeout and preserves a live owner. Exhaustion writes a sanitized affected-unit
notice under the run's control directory and always prints the visible pause marker to stderr,
even if that directory also cannot be written. Live status exposes a saved pause notice.
A successful retry clears that unit's notice. The affected executor pauses; other work remains
subject to existing scheduling authority. Capture leaves manifests, progress shards, headers,
frozen snapshots and historical results untouched.

## Retry, restart and normal resumption

`readExecutionHandoff({ runDir, unitId?, now? })` lives in the execution-findings resume
module. It locks the same store as capture, repairs every readable record Markdown and the
physical index from authoritative JSON, and returns the category-neutral records, failures
and `paused_unit_ids`. It uses the same bounded lock/retry/pause policy as capture. Failed-capture
holds require successful replay of the preserved observation. Only typed read-operation holds
clear after a complete healthy read/repair; remaining corruption, unreadable failure notices
and legacy unattributed capture holds stay conservative. Read recovery cannot clear a failed capture.
Normal v1/v2 and v3 scheduling read this handoff before the existing eligibility selection, hold
only paused units, and leave the existing dependency, fingerprint, generation, attempt and
approval rules authoritative. The executor prompt includes the applicable records before
browser actions, including recovered/resolved history. Findings never grant coverage credit.

Each new observation preserves the full recipe, objects, prerequisites, context and result
as an attributable historical snapshot. A replay with the same `observation_id` repairs
projections without appending history. Each observation owns only its explicitly supplied
evidence; new attempts do not inherit earlier evidence or reconstructed provenance.

Edited-plan evidence must stay beneath its current unit/shard/attempt path; a different
shard is a material context even when its source bytes match. Its metadata and history
retain the source shard without changing normal/v3 identities.

Known changes to URL (including a safe SPA route), actual user/role, environment, project,
build, source revision, object names or optional observed `context.object_state` start a
distinct recipe context. Supply its complete facts again; omitted recipe fields stay
unavailable rather than borrowing earlier steps/state/evidence. Unknown-to-known enrichment
is allowed. Earlier snapshots remain readable in the same record; `context_id` is metadata.
Always retain the returned `record_id` for shared-case associations and enrichment.

For an older run with no record for an in-scope candidate, normal selection may reconstruct
a partial finding from that candidate's historical failure/error/block result. This is
scoped handoff recovery, not an exhaustive backfill. `provenance` names the source artifact,
its SHA-256, original `observation_time` (or explicitly unavailable), and `reconstructed_at`.
History distinguishes `observed_at` from `recorded_at`. Reconstructed prose identifies its
limits; it does not infer actual URL/account/steps from the plan or configuration, rewrite
the original result, or imply that a browser reproduction happened. A fresh live observation
retains the prior reconstruction in history and gets its own evidence and provenance.

When a saved attributed capture pause identifies an unavailable store, the handoff still
exposes its read errors. Healthy categories may be read/repaired while a failed category
remains visibly paused; unattributed corruption fails closed. If the entire store is a
blocking regular file, its bytes are preserved and no empty index is manufactured. A
separate first execution may proceed only when persisted task/stage, progress, unit artifacts,
events and dispatch evidence together prove it is fresh. The exact pristine generation-one
preparation sidecar may survive authentication re-entry; it carries no execution credit.
An in-progress/unknown legacy execution or any prior/ambiguous result, journal, dispatch or
observed step remains held until its handoff is readable. Absence of start events alone is
not proof of freshness. Any later capture failure pauses that executor under the same policy.
