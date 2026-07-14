# Item 003 Quiz — Pipeline inversion (exhaustive draft → compress → budget diagnostic)

**Merge:** PR #328 → squash `86f4dd99` (v0.15.33.2) into `autodev/parity-recall-fix-feature`.

## Change report

Behind `FQPO_EXHAUSTIVE_DRAFT=1`, phase-4a switches from a budget-suppressed, "state a behavior ONCE" drafting
contract to an exhaustive one: one candidate scenario per ledger row per spine dimension value per repeated axis
(no value×surface cross-product), sharded by coverage-ledger section into parallel agents (`phase4aShards.mjs`
`planPhase4aShards` / `assemblePhase4aCandidateDraft`) and rendered by a separate builder (`phase4aExhaustive.mjs`)
that leaves `phase4a.mjs` byte-untouched. A brand-new phase-4c compress step runs between 4a and 4b: a mechanical
`groupDuplicateCandidates(findDuplicateCandidates(scenarios, COMPRESS_GROUP_THRESHOLD=0.8))` grouping pre-pass hands
each connected component to a new `qa-compress` agent (`.github/agents/qa-compress.agent.md` + `.claude/agents/`
mirror, modeled on `qa-refine-diff`, one group per call, JSON-validated by `validateCompressDispositionShape`), whose
`merge`/`keep-separate` dispositions are applied mechanically by `compressEngine.mjs`'s `applyCompressGroups`, built
on block-location/edit primitives extracted (pure move, no behavior change) from `refine.mjs` into
`scenarioBlockEngine.mjs`. Every merge writes one audit-sidecar row (`merged-into`, reusing the existing
`coveragePreservationAudit.mjs` schema) into `context/coverage_preservation_audit_phase4c_r<round>.json`, and
`validateDraftCoveragePreservation` re-proves nothing disappeared unaudited across the 4a→4c boundary. `computePriorityBudget`
is removed from every prompt and recomputed AFTER 4c as diagnostic-only telemetry (`task.priority_budget_diagnostic`
with `candidate_count`/`compressed_count`/`band`), the phase-6 tolerance rail now applies to the compressed count, and
lens-amplifier demotion (the `overBudget` kill-switch keyed on `isDraftOverPriorityBudget`) is removed on the
exhaustive path so the 9-lens coverage-completeness audit is always blocking. A defensive 5a cap
(`DUPLICATE_PAIR_INLINE_CAP=50`, cap+slice logic in `phase5a.mjs`'s `formatDuplicateCandidatesBlock`, sidecar write
at the I/O edge in `promptBuilders.mjs`) keeps the inline duplicate-pair block from exploding a review prompt, and is
unconditional (not flag-gated). ADR 0021 documents the inversion. One-line goal: draft exhaustively first, then
compress mechanically and auditably — inverting the old "budget-in-the-prompt" architecture from #316.

## Intuition

The old pipeline asked the drafting subagent to police its own coverage under a numeric budget directive, and that
directive never actually bound (it never triggered on the one run that had it) while still functioning as a
suppressor — the drafter, told to "state a behavior ONCE," collapsed multi-value spine dimensions into single prose
scenarios (Loss 2: 54 `Applies to:` lines, zero `Iterates:` lines, ~28 golden leaves lost). The mental model shift is:
coverage should be a mechanical consequence of the spine (every declared dimension value gets a candidate,
guaranteed by construction), not a function of how conservatively a subagent chooses to draft under pressure. So the
pipeline inverts — generate everything the spine implies first (4a exhaustive), then mechanically and auditably
collapse near-duplicates afterward (4c compress) — moving the "don't repeat yourself" judgment call to a narrow,
late, reversible step instead of an early, unrecoverable one. The steps-identical rule (G2) is what makes that late
collapse safe: a group may only merge into one `Iterates:`-carrying scenario when its steps and expected results are
identical modulo the iterated value (pure substitution); anything that diverges in expected results is evidence the
candidates aren't really "the same behavior twice" and must stay separate scenarios, so `qa-compress` is a narrow judge
operating on a mechanically-scoped, mechanically-verifiable input rather than a free-form editor. Budget becomes a
diagnostic rather than a gate because its old job (bound growth) is now handled structurally by the steps-identical
merge licence and the always-blocking 9-lens audit — the source-plan finding was that the budget "kill-switch guarded
an unbounded-growth risk the bounded 9-lens set never had," so once compress + lens-audit own that job, the budget's
only remaining use is collecting real-usage numbers (`candidate_count`/`compressed_count`/`band`) for the later §8.1
formula calibration, which is explicitly out of scope for this item.

## Comprehension questions

1. Why does the flag-on 4a builder live in a brand-new file (`phase4aExhaustive.mjs`) rather than adding conditionals
   inside the existing `phase4a.mjs`?
2. Why can a 4c group only merge into one scenario when steps + expected results are identical modulo the iterated
   value (G2) — what happens to a group whose expected results diverge, and why must `qa-compress` "keep-separate"
   rather than merge them anyway?
3. Why was `computePriorityBudget` not simply deleted once it stopped feeding prompts — what does the
   `task.priority_budget_diagnostic` row (with `candidate_count`, `compressed_count`, `band`) get used for, and why is
   the phase-6 band now checked against the compressed count instead of the raw candidate count?
4. What must happen for every 4a candidate that leaves the 4c phase — and which validator enforces this, over which
   two artifacts?
5. Why wasn't the lens-amplifier demotion (`isDraftOverPriorityBudget`-keyed `overBudget`) deleted outright even
   though D3 says "removed entirely" — what governs whether it's removed now vs. left in place, and where must that
   tradeoff be recorded?
6. Why is the 5a duplicate-pair inline cap (`DUPLICATE_PAIR_INLINE_CAP=50`) unconditional (applies even with the flag
   off), unlike almost everything else in this item?

## Answer key

1. Flag-off byte-equivalence is the item's load-bearing safety gate (highest-reversal-cost row in the plan — the
   whole inversion must be revertible by unsetting one env var). A separate builder leaves `phase4a.mjs` byte-untouched
   so its existing snapshot test (`phaseDescriptions.byteIdentical.test.mjs`) proves byte-identity "for free," whereas
   inline conditionals would risk the legacy path drifting as the exhaustive path evolves (OQ-1, Constraints
   "Flag-off byte-equivalence is the safety contract").

2. G2 ("steps-identical is the only merge licence") is the sole authorization for `applyCompressGroups` to collapse
   several per-value candidates into one `Iterates:`-carrying survivor. If expected results diverge, the candidates
   are not truly "the same behavior, different value" — merging them would silently drop a distinct expected outcome.
   The `qa-compress` agent must emit `keep-separate` in that case (003-spec.md criterion 8; Constraints "Steps-identical
   is the only merge licence (G2)"), and phase-5a's enumerate-vs-iterate challenge remains the human backstop per ADR
   0018.

3. The budget's old job (bounding drafting growth) is superseded structurally by the steps-identical merge licence
   and the always-blocking 9-lens audit, so it no longer needs to be a gate — but the source plan wants multi-run
   real-usage telemetry to eventually retune `computePriorityBudget`'s formula (§8.1 calibration), which is explicitly
   out of scope for this item (Non-goals: "No formula retune"). The diagnostic row is written at 4c post-validation
   (`candidate_count`/`compressed_count` via `countScenarioTags`, `band` via `classifyBudgetBand`) precisely to start
   collecting that data. The phase-6 rail applies to the compressed count because `validateBudgetBandForPhase6`'s
   input is already the post-compress-descended draft — the rail was always checking "the plan that ships," and after
   the inversion that's the 4c output, not the 4a candidate draft (criterion 14, OQ-10).

4. Every exhaustive 4a candidate must end the 4c phase either (a) still present, (b) merged with one audit row
   (`merged-into`, in `context/coverage_preservation_audit_phase4c_r<round>.json`), or (c) moved out-of-scope
   (audited) — nothing may silently disappear. `validateDraftCoveragePreservation(candidateDraft, compressedDraft, {
   auditSidecar })` enforces this over the 4a→4c boundary, comparing the assembled `qa_plan_phase4a_r<round>.md`
   (before) against the 4c compressed draft (after) with `allowTopLayerChange: false` (criterion 11, Constraints
   "Nothing may be dropped").

5. D3 ("removed entirely, 9-lens audit always blocking") and Q4 (flag-first rollout, flip default only after one
   clean acceptance run) are both FIXED source-plan decisions and must be honored jointly. Flag-gating the removal —
   demotion gone on the exhaustive path now, retained on the legacy path for byte-equivalence (criterion 2d) — is the
   only reading consistent with both; "removed entirely" is the end state that lands once Item 005 flips
   `FQPO_EXHAUSTIVE_DRAFT` to default-on, not an instruction to break flag-off byte-identity today (RD-Q5 in
   003-grill.md / 003-spec.md). The one obligation this rests on: ADR 0021 must name the dead legacy-demotion (+
   `isDraftOverPriorityBudget`) removal as a bound follow-up gated on the Item-005 default flip, or D3's "removed
   entirely" is silently abandoned.

6. Because it's a defensive scaling cap on an O(n²) pre-pass block (5a's inline duplicate-pair list), not a behavior
   change to the drafting/compress pipeline itself — it protects the review prompt from exploding regardless of
   which drafting mode produced the candidates, and it's a strict no-op below the cap (byte-identical when the pair
   count ≤ 50), so there's no byte-equivalence conflict with the flag-off path (criterion 16, OQ-8).
