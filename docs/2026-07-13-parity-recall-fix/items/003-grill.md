Verdict: PASS

Subagent: opus
Questions resolved: 5 (RD-Q1…RD-Q5)
Spec refined: docs/2026-07-13-parity-recall-fix/items/003-spec.md — 1 misleading clause struck (Goal §4 file
attribution) + `## Resolved decisions` appended (RD-Q1…RD-Q5). No unresolvable contradiction with any load-bearing
ADR or feature-branch code; FAIL was not warranted. Every gap is resolvable additively, and the D3 flag-gating
HONORS (not contradicts) the FIXED D3+Q4 decisions.

# D3 adjudication (explicitly requested)

Flag-gating the lens-demotion removal HONORS D3+Q4 together. D3 ("removed entirely, 9-lens audit always blocking")
and Q4 ("FQPO_EXHAUSTIVE_DRAFT flag first, flip default after one clean acceptance run") are both FIXED and read
jointly: the exhaustive path removes the demotion NOW (D3's "always blocking in the new pipeline" fully realized —
no `overBudget` computed/passed), and the legacy path stays byte-identical (criterion 2d requires the
`isDraftOverPriorityBudget`-keyed demotion while the flag is off) until Item 005 flips the default. "Removed
entirely" is the END STATE at the default flip — reading it as "delete legacy code unconditionally now" would
directly contradict Q4 + criterion 2. Rests on one obligation: ADR 0021 must name the dead legacy-demotion removal
as a bound follow-up gated on the Item-005 flip (already recorded in Non-goal §207-208 + OQ-3).

# Docs touched (SHAs filled by the grill commit `grill(003): refine spec + sync docs`)

- CONTEXT.md — +8 glossary terms under a new "### Pipeline inversion (item 003)": Exhaustive draft,
  Exhaustive-mode phase sequence, Compress phase (4c), Steps-identical merge licence, Compress disposition,
  Scenario-block engine, Priority-budget diagnostic, qa-compress agent. Includes the four mandated by criterion 18
  (Exhaustive draft, Compress phase (4c), Compress disposition, Priority-budget diagnostic). Extends items 001/002's
  terms; no duplication.
- docs/2026-07-13-parity-recall-fix/items/003-spec.md — refined in place (strike-through + Resolved decisions;
  nothing deleted).

No new ADR. ADR 0021 (the inversion ADR) is already mandated by the spec (criterion 18, plan step 5) as an
IMPLEMENTATION deliverable; no grill decision here independently meets the three-of-three bar beyond what belongs
in ADR 0021. The D3 adjudication (RD-Q5) is reasoning that belongs inside ADR 0021, not a separate record.

# Verification performed (spec's load-bearing claims — all confirmed against the feature branch)

- phase4a snapshot-testability: `test/phaseDescriptions.byteIdentical.test.mjs` (+ `.snap`) exists — a separate
  exhaustive builder leaves `phase4a.mjs` byte-untouched and keeps it green (criterion 2a). CONFIRMED.
- refine.mjs block primitives extractable: `findScenarioBlock`/`scenarioBlockBounds`/`matchingScenarioLines`/
  `removeScenarioBlock`/`computeBaseIndent`/`PRIORITY_TAG_RE`/`stripPriorityTag`/`isScenarioLine` are all
  module-private (NONE exported) → a genuine pure MOVE to `scenarioBlockEngine.mjs` (criterion 7). CONFIRMED.
- duplicateGate: `findDuplicateCandidates(scenarios, threshold = 0.6)` (`duplicateGate.mjs:8`) accepts the
  `COMPRESS_GROUP_THRESHOLD=0.8` override (criterion 9). CONFIRMED.
- validateDraftCoveragePreservation spans two drafts: `validateDraftCoveragePreservation(before, after, {
  auditSidecar, allowTopLayerChange })` (`qaPlanValidators.mjs:1633`) — 4c uses `allowTopLayerChange:false`
  (criterion 11). CONFIRMED.
- audit sidecar schema reuse: `AUDIT_DISPOSITIONS = ['merged-into','superseded-by','out-of-scope']`
  (`coveragePreservationAudit.mjs:13`), `merged-into` requires a `target_title` — matches criterion 10's
  survivor-target row. CONFIRMED.
- priorityBudget call sites: `computePriorityBudget` (`runPhase.mjs:1247`), `isDraftOverPriorityBudget`
  (`runPhase.mjs:1422` → `overLensBudget`), `validateBudgetBandForPhase6`, `classifyBudgetBand`, `countScenarioTags`
  all present (criteria 13/14). CONFIRMED.
- 5a pair block: `formatDuplicateCandidatesBlock(pairs)` is DEFINED in `phaseDescriptions/phase5a.mjs:22`, IMPORTED
  + CALLED in `promptBuilders.mjs:765` — Goal §4's file attribution corrected (RD-Q2). CONFIRMED (with correction).
- runPhase wiring + spawn-manifest emission: `resolvePhaseSpawnOutputFiles` (`promptBuilders.mjs:601`) returns a
  per-source LIST for phase1 (from `task.requested_source_families`) and a single file otherwise — the phase4a/4c
  branches need shard/group ids persisted into `task` first (RD-Q3). `spawnPhase1Agents` (`runPhase.mjs:974`) counts
  ONE phase-level attempt regardless of agent count (criteria 5/9). CONFIRMED.
- lens demotion site: `qaPlanValidators.mjs:2563` reads `options.overBudget`, demoting the `BF-LENS-<id>` pairing to
  advisory only when true (`:2644`); flag-on simply never passes it (criterion 15). CONFIRMED.
- JST validators are distinct: `validateJourneySynthesisTablePresent` (`:2224`) vs
  `validateJourneySynthesisTablePreservation` (`:2237`, `ok` when both sides lack a JST) — the RD-Q1 gap. CONFIRMED.
- qa-compress mirror source: `qa-refine-diff.agent.md` = model sonnet, tools Read/Write, verbatim "Do NOT spawn or
  dispatch any subagents." (criterion 8 / OQ-7). CONFIRMED.

# Resolved decisions

- **RD-Q1 — JST presence RELOCATED to 4b, not dropped (amends criterion 6).** Q: exhaustive 4a skips the JST-present
  check; does anything re-assert it? A: NO validator does today — `phase4b` only PRESERVES a JST and its preservation
  validator passes when both sides lack one. Fix: the flag-on 4b builder must AUTHOR the JST from the compressed draft
  AND flag-on 4b post-validation must add `validateJourneySynthesisTablePresent` (legacy 4b unchanged). Rationale:
  "nothing may be dropped" forbids dropping a presence gate; deferral relocates it. Doc: CONTEXT "Exhaustive-mode
  phase sequence".

- **RD-Q2 — 5a cap logic in `phase5a.mjs`, sidecar WRITE in `promptBuilders.mjs`.** Q: Goal §4 attributes the cap to
  `promptBuilders.mjs`; where does `formatDuplicateCandidatesBlock` live? A: defined/exported in `phase5a.mjs:20-27`,
  only called in `promptBuilders.mjs:765`. The pure cap+slice stays with the function; the overflow write is the I/O
  edge at the call site. Rationale: keep the pure/impure split on the existing module boundary. Doc: criterion 16.

- **RD-Q3 — shard/group `output_file` ids persisted into `task` before `resolvePhaseSpawnOutputFiles`.** Q: that
  resolver is a pure fn of `(phaseId, featureId, runDir, task)` — how does it return the per-shard/per-group list? A:
  the orchestrator writes shard slugs (from the ledger, post-3) and group ids (from the assembled 4a draft, post-4a)
  into `task` (e.g. `task.phase4a_shards[]`/`task.compress_groups[]`), mirroring `requested_source_families`.
  Rationale: preserves phase-1 attempt/cached-resume accounting the criteria rely on. Doc: criteria 5/9.

- **RD-Q4 — exhaustive 4a shares the ADR-0018 grammar constant; byte-pin test extends.** Q: is the exhaustive
  builder a new rendering site of the byte-pinned `Iterates:`/`Applies to:` grammar? A: yes — it IMPORTS the shared
  constant (no new literal) and `phase4Contract.matrix.test.mjs`'s `canonicalGrammarLine()` `toContain` assertion
  must cover it. Rationale: ADR 0018 zero-drift — drift silently breaks the recall-credit loop. Doc: CONTEXT
  "Exhaustive draft" / "`Iterates:` declaration".

- **RD-Q5 — D3+Q4 adjudication.** Q: does flag-gating the lens-demotion removal honor D3 or contradict it? A: HONORS
  — flag-first (Q4) + byte-equivalence (criterion 2d) make flag-gating the ONLY implementation consistent with both
  FIXED decisions; "removed entirely" (D3) is the end state at the Item-005 default flip. Rests on ADR 0021 naming
  the dead-legacy-branch removal as a bound follow-up. Rationale + full text: spec §Resolved decisions RD-Q5; belongs
  in ADR 0021, not a separate ADR.
