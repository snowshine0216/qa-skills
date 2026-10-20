# qa-browser-test v2 uses an authoritative execution manifest, exhaustive master mode, and secondary fixture-group parity

Prose presentation extends this decision in [ADR 0050](0050-qa-browser-checkpoint-presentation.md); manifest identity and journal authority remain unchanged.

## Status

Accepted — 2026-07-15. Extends [ADR 0012](0012-scenario-matrix-applies-to-line-parser-lenient-validator-strict.md) from parsed matrix context to stable logical execution units, amends its v2 non-browser semantics from manual delegation to unsupported/partial accounting, and closes [ADR 0018](0018-declared-dimension-iteration-is-credited-coverage.md)'s deferred executor-side consumer responsibility. It does not change QPO declaration grammar, surface vocabulary, spine validation, or golden-oracle credit.

## Context

QPO source scenarios now declare two independent coverage axes:

- `Applies to:` names Surface-coordinate/mode rows.
- `Iterates:` names exact coverage-spine dimension values.

qa-browser-test parses both, but before this decision only the matrix reached the Stage-3 planner as context. `Iterates:` values disappeared; matrix rows did not own stable runtime identity; `test_progress.md` was agent-authored; Stage 2 did not prove fixture support; and execution results carried only aggregate step counts. A reviewer could therefore approve a plan that omitted declared values, and a result such as `steps_pass: 1` could not identify whether Date, String, or Char passed.

The straightforward "every value on every mode" consumer expansion is honest but unnecessarily expensive. On BCIN-8337 the matrix expands 77 source scenarios into 244 browser rows. Treating all modes as equally exhaustive multiplies detail without acknowledging that authoring is usually the mode where the behavior is defined, while consumption mainly needs parity evidence. The first attempted first/middle/last value policy did not materially reduce this real plan because most declarations are singletons; secondary reduction must happen at reusable-fixture group level, not by nominal per-value sampling.

At the same time, sparsity cannot become invisible coverage loss. Secondary omissions must remain conditional, a failure must widen coverage automatically, unsupported native/desktop rows cannot be called human-completed work, and progress must remain granular and resumable.

## Decision

**1. Version-2 authority is an immutable manifest, not Markdown.** Before Stage 3, qa-browser-test deterministically generates a content-addressed `coverage_execution_manifest.json` from the parsed source plan, exact Stage-2 fixture bindings, environment/build identity, and run-local coverage policy. The manifest owns source/execution identities, master selection, typed dependencies, fixture groups, required/conditional checks, hashes, and expected counts. `test_progress.md` is a validated human-readable projection; planner prose may enrich actions and oracles but cannot originate or rename contract entries.

**2. Source scenario and execution identity are separate.** A QPO `scenario-NN` remains the aggregation identity. Every logical matrix row receives `<source-id>--<verbatim-Surface-coordinate>--<verbatim-mode>`. IDs never depend on sequential renumbering or fuzzy normalization. Compatible secondary units may share one AI dispatch, but their identities, journals, evidence, and statuses never merge.

**3. Stage 2 owns exact fixture coverage.** `objects_to_create.json` gains exact `covers_iterates` declarations plus bindings `(source scenario ID, dimension, value) -> fixture name`. One reusable report/dashboard may cover many values. A deterministic gate proves every declaration has a referentially-valid binding before planning. Missing coverage blocks; Stage 3 cannot invent an object from prose or delegate a value to a human. Named fixtures are immutable templates; mutating execution uses chain-scoped scratch clones and deterministic value snapshots when one saved state cannot represent all values.

**4. Master mode is exhaustive across all browser surfaces.** Authoring is master when a source scenario declares it; otherwise its available browser consumption mode is master. A run-local per-source override may change this with a persisted reason. Every declared browser Surface coordinate in the master mode executes every exact, deduplicated dimension/value member. Separate dimensions do not cross-product unless the source explicitly declares an interaction.

**5. Secondary modes use reusable-fixture parity groups.** Secondary coverage groups by `(Surface coordinate, mode, reusable fixture)`, selects one highest-priority canary per group (source order breaks ties), and includes `secondary_required` plus operator-promoted behaviors. Omitted checks are predeclared `conditional`, never credited as pass or disguised as skip. This is the reduction boundary: master coverage is never sampled.

**6. Failure automatically widens diagnostics.** A failed/confirmed-flaky secondary canary activates every conditional check in its fixture group. A failed/flaky master value activates the matching secondary dimension/value diagnostic wherever an artifact-ready fixture exists; failure there expands the group fully. Expansion is deterministic and requires no operator prompt.

**7. Authoring-to-consumption depends on artifact readiness by default.** `requires_artifact` is satisfied by an `artifact_ready` event with the expected scratch fingerprint, even when a later authoring value assertion fails. This lets runnable parity/diagnostic checks continue. `requires_pass` is reserved for behavior genuinely dependent on full producer success. Shared setup/save failure emits no ready event and keeps consumers blocked.

**8. Stable check journals own granular progress.** An iteration/base check has a SHA-256 ID over contract version and the exact source/unit/dimension/value tuple, plus fixture, mode-specific action, value-specific observable oracle, and evidence method. Executors append attempt/generation-fenced transitions to a check journal. Markdown checkboxes, aggregate counts, and `result.json.check_results[]` are derived. Value failures are non-blocking; terminal checks require redacted evidence.

**9. Retry and resume are typed.** Transient automation errors get at most two immediate recovery attempts after the initial attempt. An assertion mismatch gets one clean-baseline confirmation and remains fail/flaky rather than silently passing. Executor dispatch retains three total attempts. Redispatch resumes incomplete checks and reuses passes only under an unchanged check/fixture/environment/build/contract fingerprint; order-dependent units replay fully.

**10. Deterministic completeness is non-waivable; qualitative review is operator-governed.** A hard gate validates syntax diagnostics, unique units/checks, exact fixture coverage, dependencies, counts, oracles, and Markdown parity. The LLM reviewer judges mode-appropriate actions, fixture plausibility, value-specific observability, and evidence quality. Missing/unparseable review output is an error. After three unsuccessful rewrite rounds, an interactive operator may grant another three-round batch, proceed at risk with an audited qualitative waiver, or stop. Non-interactive runs stop. No waiver can override structural failure, a missing fixture, invalid dependency, or unresolved oracle.

**11. Status distinguishes exhaustive, parity, and unsupported outcomes.** Reports separately count source scenarios, browser/unsupported units, full checks, parity canaries, conditional/activated checks, and granular statuses. Plain `pass` requires exhaustive required browser coverage. `pass_with_parity` means exhaustive master coverage plus all required secondary canaries passing. `partial` means required unsupported platform coverage or explicit operator filtering. Fail/blocked take precedence, and a review waiver remains visible.

**12. Compatibility is explicit.** `coverage_contract_version: 2` activates manifest identity, typed bindings/dependencies, granular journals, and master/parity semantics. Version-1 in-flight runs remain on their aggregate `scenario-NN` path and are never automatically migrated. A new manifest revision may carry forward only exact fingerprint-compatible evidence.

## Why this shape

### Why not one expanded scenario per value and mode

It creates runtime and document blow-up, repeats the same fixture/setup, and conflates source-plan identity with execution identity. QPO already rejected per-value source-scenario enumeration in ADR 0018. qa-browser-test must execute values, but it can do so as stable checks inside manifest-owned units and can reduce secondary modes honestly through parity groups.

### Why not one primary surface with compressed checks everywhere else

Report and Dashboard implementations can differ materially. "Master" therefore applies to mode only: every browser surface in that mode is exhaustive. Secondary modes may be sparse, but their omissions remain conditional and failure widens them.

### Why not first/middle/last values in every secondary scenario

The real BCIN-8337 plan still produced the same iteration-check count because nearly all declarations were singletons and the few multi-value declarations contained only three values. Fixture-group parity is the first boundary that materially reduces secondary execution while preserving a deterministic canary and automatic full expansion.

### Why not let the planner choose fixtures and IDs

That would make completeness and resume depend on an LLM-authored Markdown file. Stable identity, exact bindings, and required check sets are mechanical facts and belong in deterministic code. The planner is valuable for executable actions and oracles, not contract authority.

### Why not mark non-browser rows manual

qa-browser-test is an AI execution skill. A Manual Execution section implies that human completion belongs to this run. Version 2 instead records unsupported units honestly and returns partial; a future desktop/mobile adapter may make them executable without changing source grammar.

## Consequences a future reader needs

- The Stage-2 artifact schema and `result.json` both change; the prior plan assumption that per-value progress came "for free" from ordinary steps is rejected.
- The Stage-3 scenario-count invariant is replaced by three denominators: source scenarios, logical execution units, and checks. A batched dispatch is a fourth operational count and never a coverage identity.
- `parseQaPlan` remains lenient and QPO-decoupled, but structured diagnostics hard-fail malformed declaration intent in v2 before planning.
- Secondary conditional checks do not count as pass or skip. Their inactive status is policy evidence, and `pass_with_parity` names the resulting confidence honestly.
- Master coverage never samples because of time/cost. Filters and unsupported platforms yield partial rather than a misleading pass.
- A product failure may increase execution volume automatically through targeted diagnostics or fixture-group expansion. Preflight estimates are lower bounds until no activation signal occurs.
- Existing five-lane parallel execution remains, but shared fixtures force sequential checks unless the manifest proves isolated snapshots/scratch objects.
- Review exhaustion is a user decision only for qualitative taste/executability judgments. Mechanical incompleteness remains a hard stop.
- Decision 1's manifest/Markdown-projection split and decision 8's check-journal-derived Markdown/aggregate views are unaffected in authority, but not in storage shape: per [ADR 0027](0027-qa-browser-test-canonical-sharded-run-artifacts.md), the authoritative manifest remains monolithic, while `test_progress.md`'s Markdown projection and the Stage-2 object dependency aggregate (`objects_to_create.json`) are now stored through the canonical directory repositories ADR 0027 defines, not as a second writable monolith.

## Compatibility

- ADR 0012's parser-lenient/QPO-validator-strict vocabulary split remains intact. Its logical per-matrix-row expansion remains, but v2 adds stable unit IDs and replaces Manual Execution accounting with unsupported/partial semantics.
- ADR 0015's verbatim Surface-coordinate grammar and browser-platform allowlist boundary remain intact.
- ADR 0018's `Iterates:` grammar and QPO validation/credit remain intact. Its executor-side expansion non-goal is now implemented by qa-browser-test v2 under this ADR.
- Version-1 progress/results remain historical and resumable through their existing path. No v2 reader may reinterpret aggregate `steps_pass` as value-level evidence.

## Rollback

Version 2 is isolated by `coverage_contract_version`. Rollback stops generating v2 manifests and routes new runs through the version-1 planner/executor path; immutable v2 manifests, journals, and results remain readable historical artifacts. Never down-convert a partially executed v2 run into v1 aggregate results, because that would erase check identity, conditional parity state, fixture fingerprints, and evidence provenance.

Full implementation plan: `docs/superpowers/specs/2026-07-15-qa-browser-test-applies-iterates-consumption-plan.md`.
Glossary: `CONTEXT.md` — "Coverage execution manifest", "Execution unit ID", "Master mode", "Secondary fixture group", "Secondary parity canary", "Iteration fixture binding", "Iteration check", "Check journal", "Artifact-ready dependency", "Unsupported execution unit", and `pass_with_parity`.
