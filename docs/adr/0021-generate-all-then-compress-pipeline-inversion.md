# Generate-all-then-compress: the phase-4 pipeline inverts to exhaustive-draft + mechanical compress, flag-gated

Status: accepted

## Context

The #316 structural-coverage architecture asked phase 4a to "state a behavior ONCE" under a
priority-budget directive. On multi-value spine dimensions this collapsed per-value coverage into
single prose scenarios (Loss 2: 54 `Applies to:` lines, zero `Iterates:` lines, ~28 golden leaves
lost). The budget functioned only as a drafting suppressor + a lens-audit kill-switch; on the one
run that carried it, it never bound numerically yet under-produced the un-budgeted baseline at every
phase. Recall was a function of how conservatively a subagent drafted, not of the spine.

## Decision

Invert the pipeline so coverage is a mechanical consequence of the coverage spine, gated behind
`FQPO_EXHAUSTIVE_DRAFT=1` (the highest-reversal-cost row in the parity-recall-fix run — the whole
inversion reverts by unsetting one env var until item 005 flips the default):

1. **Exhaustive 4a.** Flag-on 4a drafts one candidate scenario per ledger row per spine dimension
   value, per repeated axis id — value-only, no value×surface cross-product — each candidate
   carrying its `Applies to:` line and one `Iterates:` line from the start. The priority-budget
   directive and the "state ONCE" / roll-up-ban / bare-sampling-ban mandates are REMOVED from the
   flag-on 4a builder (they move to 4c's output contract). 4a is sharded by coverage-ledger section
   into parallel drafting agents (phase-1 fan-out pattern) and assembled mechanically. Flag-on 4a is
   a SEPARATE builder — legacy `phase4a.mjs` stays byte-untouched so its snapshot test stays green.

2. **New phase 4c compress** between 4a and 4b. A mechanical grouping pre-pass
   (`groupDuplicateCandidates(findDuplicateCandidates(scenarios, COMPRESS_GROUP_THRESHOLD=0.8))` →
   connected components) proposes same-behavior candidate groups; a new `qa-compress` agent (modeled
   on `qa-refine-diff`, `model: sonnet`, `tools: [Read, Write]`, one group per call, JSON-validated
   dispositions, forbids sub-spawning) merges a group into ONE scenario carrying an `Iterates:` line
   ONLY under the steps-identical rule (G2 — steps + expected results identical modulo the iterated
   value; divergent expected results stay separate). The orchestrator applies dispositions
   mechanically via `applyCompressGroups`, which reuses the merge/apply engine EXTRACTED from
   `refine.mjs` into `scenarioBlockEngine.mjs` (a pure move; refine's own tests are the regression
   guard). One audit-sidecar row (`merged-into`, target = survivor, both TAG-STRIPPED to match
   `validateDraftCoveragePreservation`'s `auditedRemovals()` lookup convention) is emitted per merged
   candidate into `context/coverage_preservation_audit_phase4c_r<round>.json`, and the result is
   re-proven with the EXISTING validators over the 4a→4c boundary: `validateDraftCoveragePreservation`
   (`allowTopLayerChange: false`), `validateAuditSidecar`, `validateSpineCoverage` (per-value proof),
   parse-lint, and a reported duplicate-candidate check. Nothing is ever dropped — only merged
   (audited) or moved out-of-scope (audited).

3. **Budget as diagnostic.** `computePriorityBudget` feeds NO prompt in the exhaustive path; it is
   recomputed AFTER 4c and recorded as `task.priority_budget_diagnostic =
   { candidate_count, compressed_count, band, budget, formula, computed_at }` in `task.json` + run
   telemetry (this IS the §8.1 calibration-data collection over real usage — the formula stays
   byte-identical). The phase-6 tolerance rail (`validateBudgetBandForPhase6`, unchanged) applies to
   the compressed count because its input is already the post-compress-descended draft.

4. **Lens demotion removed on the exhaustive path.** With the flag on, the 9-lens coverage-completeness
   audit is ALWAYS blocking — the orchestrator does not compute or pass `overBudget`. The budget
   kill-switch guarded an unbounded-growth risk the bounded 9-lens set never had.

5. **Journey Synthesis Table relocates, never drops (RD-Q1).** Exhaustive 4a's pre-compress titles are
   transient, so 4a defers the JST; the flag-on 4b builder authors the `## Journey Synthesis Table`
   from the compressed draft and flag-on 4b post-validation adds `validateJourneySynthesisTablePresent`.
   The presence check MOVES from 4a to 4b — it is never dropped.

## Flag-gated coexistence

Flag-OFF is a byte-for-byte no-op: byte-identical 4a/4b prompts, the byte-identical
`4a → 4b → 4.5 → 5a → 5b → 6` sequence (no 4c), the rendered priority-budget directive, and the legacy
`isDraftOverPriorityBudget`-keyed lens demotion. The `phaseDescriptions.byteIdentical.test.mjs`
snapshot is the guard.

## Amendment (fix round 1, finding 1): mode is stamped once, not re-read from env

The flag-gated coexistence above was originally implemented by re-reading
`resolveExhaustiveDraft(process.env)` at every mode-sensitive site (the phase4a/4c dispatch
branch, the phase4a/4b/5a post-validation JST/lens-demotion checks, and
`resolvePhaseSpawnOutputFiles`'s phase4a-shard/phase4c-group enumeration). A ship-blocked
adversarial review found this live-env re-read let a transient flag flip mid-run (or across a
`--resume`) desynchronize the pipeline from itself: `resolvePreviousDraftPath` separately keyed
"did 4c run" off `task.compress_groups` field presence rather than reality, and a stale
`task.phase4a_shards` slug list could mismatch the CURRENT branch decision, inflating attempts
toward a premature `OrchestratorMaxAttemptsError`.

Fixed by stamping `task.drafting_mode = 'exhaustive' | 'legacy'` ONCE, at phase-4a start
(`postValidatePhase3`, immediately before phase 4a dispatches) — env is consulted only to seed
this first stamp. Every mode-sensitive site downstream reads the STICKY stamp via
`isExhaustiveMode(task)` (`exhaustiveDraftEnv.mjs`), never `process.env` again for the
remainder of the run. A resume whose live env contradicts an already-stamped mode is a loud,
non-fatal `console.warn` that still honors the stamp. `resolvePreviousDraftPath`'s "did 4c run"
check now resolves via the ACTUAL `qa_plan_phase4c_r<round>.md` artifact
(`findLatestPhaseDraftPath`), never field presence. `run.sh`'s phase4c gate reads the same
stamp from `task.json` (falling back to the env var only when no stamp exists yet — pre-003
runs, back-compat).

This does not change the ADR's decision — flag-gated coexistence, byte-off-equivalence, and
"revertible by unsetting one env var" for a FRESH run all still hold. It hardens the mechanism:
the effective mode for an IN-PROGRESS run is now immune to a live env value moving underneath
it mid-run.

## Bound follow-up (RD-Q5 — the obligation this ADR carries)

Flag-gating the lens-demotion removal HONORS the FIXED source-plan D3 ("removed entirely; 9-lens audit
always blocking") jointly with Q4 ("flag-first; flip the default after one clean acceptance run"):
D3's end state lands at the item-005 default flip. Until then the legacy path retains the dead
`isDraftOverPriorityBudget`-keyed demotion for byte-equivalence. **Bound follow-up:** once item 005
flips `FQPO_EXHAUSTIVE_DRAFT` to default-on after one clean acceptance run, remove the now-dead legacy
demotion branch and `isDraftOverPriorityBudget`, plus the legacy `phase4a.mjs`/`phase4b.mjs`
budget-directive branch. Omitting this would leave a permanent dead, contradictory demotion path.

## Supersedes

Supersedes the budget-as-drafting-directive §3 clauses of the structural-coverage spec
(`docs/2026-07-11-qa-plan-structural-coverage/…`), which stays as history. Extends ADR 0018
(declared-dimension iteration is credited coverage) — the exhaustive builders render the same
byte-pinned `Iterates:` grammar from a shared constant; no grammar edit.

## Consequences

- Recall becomes a mechanical consequence of the spine, not drafter restraint.
- The pipeline gains one phase and one agent, both flag-gated and revertible by one env var.
- The priority budget becomes collected calibration data (§8.1) rather than a gate.

## Amendment (2026-07-18, BCIN-8194 live run): spine-mapping augmentation runs in BOTH modes

Item 005 gated `augmentSpineMappingFromDraft` behind `isExhaustiveMode`, and pinned legacy as
"returns exactly `buildLedgerMappingTable`'s output, with no derived entries, even when the draft
could supply them." That gate is now removed — `resolveSpineMappingTable` augments unconditionally.

**Why.** `seedLedgerFromSpine` (runPhase.mjs) seeds placeholder candidates whose
`title === knowledge_pack_row_id` **unconditionally**, in both modes. A legacy run that carries a
coverage spine therefore built a mapping table whose every entry named a title no live scenario
has. Phase 6's `spine coverage` gate failed every dimension-value row (40/40 on BCIN-8194), and the
failure set `return_to_phase: phase5b` — a bounce that cannot clear it, because no draft edit can
repair a mapping defect. Legacy + spine was structurally unpassable, and the run looped.

The interaction was invisible at item-005 time: the gate and the unconditional seeding were correct
in isolation, and only a legacy run that also resolved a spine exercised both at once.

**Why widening is safe, not a rubber stamp.** `augmentSpineMappingFromDraft` yields to reality — a
ledger entry that resolves to a LIVE scenario keeps precedence (`liveTitles.has(existing)`), so
augmentation only ever fills entries that were already dead. A spine value that no scenario proves
stays underived and still fails the gate; the validator's ability to report a genuine coverage gap
is unchanged. Both properties are pinned by tests in
`runPhase.resolveSpineMappingTable.test.mjs`.

**Scope note.** This does not touch the "Flag-gated coexistence" no-op guarantee above, which covers
the 4a/4b prompts, the phase sequence, the priority-budget directive and the lens demotion — none of
which are affected. The `phaseDescriptions.byteIdentical.test.mjs` snapshot still guards those.

## Amendment (2026-07-19, drift remediation): an unstamped task is LEGACY — the env fallback described above never shipped

The "fix round 1, finding 1" amendment above closes by saying `run.sh`'s phase4c gate reads the
stamp from `task.json`, "falling back to the env var only when no stamp exists yet — pre-003 runs,
back-compat." **That fallback was removed in fix round 2 (finding 2) and this ADR never recorded
it.** The sentence is left in place as history; this amendment is the correction.

The three decisions that actually hold:

- **Unstamped means legacy.** A `task.json` carrying no valid `drafting_mode` stamp can only be a
  pre-003 run resumed mid-pipeline, which is legacy by definition — every validator in that run is
  already in legacy mode and its 4a draft is a legacy draft. Dispatching 4c against it was the old
  fallback's only reachable live path, and it produced a pipeline desynchronized from itself.
- **The env var warns, it does not dispatch.** `FQPO_EXHAUSTIVE_DRAFT=1` on an unstamped task emits
  a loud warning and **skips phase 4c**, treating the run as legacy. It never re-enables the
  exhaustive path mid-run. The remedy named in that warning is to start a fresh run.
- **The env flag seeds only the first stamp.** Env is consulted exactly once, to seed the first
  `drafting_mode` stamp written at phase-4a start (`postValidatePhase3`, immediately before 4a
  dispatches). After that every mode-sensitive site reads the sticky stamp via `isExhaustiveMode(task)`
  and never `process.env` again. A resume whose live env contradicts an already-stamped mode is a
  non-fatal warning that still honors the stamp.

This is stamp-wins semantics end to end: `run.sh` and the node sites now agree, where the removed
fallback had made the shell gate the one place a stale env var could still steer a run.

**Scope note.** This amendment corrects the ADR's description of shipped behavior only. No
production behavior changed here — the code has behaved this way since fix round 2, and the
`run.sh` phase4c gate comment already documented it. The decision itself (flag-gated coexistence,
byte-off-equivalence, revertible for a FRESH run) is unchanged.
