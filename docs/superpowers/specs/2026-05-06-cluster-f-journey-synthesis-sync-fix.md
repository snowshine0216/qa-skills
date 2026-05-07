# Cluster F — Journey Synthesis Table cross-phase sync

**Sources:** `output/qa-plan-orchestrator/BCDA-9155/problems_log.md` P10; `improvement_suggestions.md` #7.
**Subsystem:** cross-phase data sync. **Severity:** significant.

## Executive summary

**Problem.** Phase 4b, 5a, and 6 each rewrite scenario titles (priority retag, Blocking-Findings resolution, etc.) but do **not** re-sync the `## Journey Synthesis Table` (JST) chains. The validator at `skills/qa-plan-orchestrator/scripts/lib/qaPlanValidators.mjs:1864-1879` emits a `warning` for each stale title — so the run continues, the next phase sees the same staleness, and the same warning is emitted again. In BCDA-9155 ~10 advisories repeated three times across 4b/5a/6 (~5 minutes of redundant phase wall-clock and a misleading run-health signal).

**Fix in one line.** Escalate stale-title detection from `warning` to `failure` in the post-Phase-4a phases, **and** update the 4b/5a/6 prompts so the agent knows it must rewrite JST chains in the same edit when retitling scenarios. Provide a fuzzy-match suggestion in the failure message so the agent can fix in one shot.

**Files touched.**
- `skills/qa-plan-orchestrator/scripts/lib/qaPlanValidators.mjs:1843-1882` — `validateJourneySynthesisTablePreservation`: stale chain refs become `failures` (not `warnings`); failure messages enriched with a fuzzy-match suggestion.
- `skills/qa-plan-orchestrator/scripts/lib/journeySync.mjs` (new) — pure helper `findStaleChainTitles(draftContent)` returning `[{ rowIndex, chainKind, missingTitle, suggestion }]`. Used by the validator and exposed via a small CLI the agent can invoke.
- `skills/qa-plan-orchestrator/scripts/lib/phaseDescriptions/phase4b.mjs`, `phase5a.mjs`, `phase6.mjs` — add a `JOURNEY SYNTHESIS TABLE SYNC` paragraph: "If you rename, retitle, or merge any scenario, you MUST rewrite every `## Journey Synthesis Table` chain that references the old title in the same edit."
- Tests: extend `scripts/test/qaPlanValidators.test.mjs`; new `scripts/test/journeySync.test.mjs`.
- Optional: `references/journey-synthesis-contract.md` — document the rename-with-chain-update rule (if the file does not yet exist, create it; if it does, update it).

**Acceptance criteria.**
- [ ] `findStaleChainTitles` unit tests pass for both close (Levenshtein) and far (no-match) retitle scenarios.
- [ ] BCDA-9155 fixture replay: stale-title detection fails Phase 4b on the first pass, the agent fixes JST + scenarios in one edit, Phase 5a and Phase 6 emit zero JST advisories.
- [ ] Phase 4b/5a/6 prompts contain the literal `JOURNEY SYNTHESIS TABLE SYNC` instruction.
- [ ] Existing `validateJourneySynthesisTablePresent` and row-count-preservation tests still pass.

**Out of scope.**
- Stable scenario IDs in JST chains (Approach C below) — defer until this fix is proven insufficient.
- Phase 4a JST creation logic — already correct; the bug is downstream.
- A generic "validator strict-mode" toggle.

## Approaches considered

- **A. Auto-resync helper at phase exit.** A pure function fuzzy-matches old → new titles and rewrites chains automatically. ⊖ Fuzzy matching can pick the wrong scenario silently — an agent-driven rewrite is safer than an auto-rewrite when the wrong choice is hard to detect.
- **B. Strict validation + prompt instruction (recommended).** Escalate stale-title to failure; tell the agent to fix in the same edit; expose a helper that lists stale references with suggested matches. ⊕ Agent makes the call; failures are caught in the first downstream phase, not the third. ⊖ One extra agent re-run if the agent forgets the instruction.
- **C. Stable scenario IDs in JST chains.** Schema change — `S1 → S3 → S5` instead of titles. ⊕ Roots out drift permanently. ⊖ Loses readability of the table; large fixture migration; changes the rendered-plan format that downstream consumers (Confluence, xmindmark) depend on.
- **Recommended:** B with the helper from A as a *suggestion provider* (not auto-applier). The validator's failure message includes "suggested rename: <old> → <new>" so the agent can fix in one shot.

## TDD step list

1. **RED** — add `scripts/test/journeySync.test.mjs`:
   - `findStaleChainTitles returns rowIndex, missing title, and best-match suggestion` for a draft where one scenario was renamed `Open subscription blade` → `Open Personal View blade`. Assert the result includes `{ missingTitle: "Open subscription blade", suggestion: "Open Personal View blade" }`.
   - `findStaleChainTitles returns suggestion: null when no scenario is similar enough` (Levenshtein above threshold).
   - `findStaleChainTitles returns [] when all chain titles still resolve` to current scenarios.
2. **GREEN** — implement `findStaleChainTitles` as a pure function: parse JST rows, parse current scenario titles, walk each chain segment, and return the unresolved segments with a Levenshtein- or token-set-based suggestion. No I/O.
3. **RED** — extend `qaPlanValidators.test.mjs`: `validateJourneySynthesisTablePreservation reports stale chain refs as failures with suggestions`. Feed before/after where `after` has stale chain titles; assert `ok: false` and `failures` contains the stale title plus a suggested replacement.
4. **GREEN** — change `qaPlanValidators.mjs:1874` to push to `failures` instead of `warnings`; call `findStaleChainTitles` to enrich the message.
5. **RED** — add `phase4b/5a/6Description includes JOURNEY SYNTHESIS TABLE SYNC instruction` tests for each prompt builder.
6. **GREEN** — add the paragraph to all three phase prompt builders.
7. **REFACTOR** — bring `references/journey-synthesis-contract.md` in sync (or create it) to document the rename-with-chain-update rule.

## Regression coverage

- Existing JST presence and row-count-preservation tests must still pass — those validators are independent of the warning-vs-failure change.
- Phase 4a's JST-creation path is unaffected (still required, still validated as before).
- The byte-identical snapshot test for phase descriptions may need a regenerated snapshot; update both file and snapshot together.

## Rollout

1. Land helper + helper tests (steps 1–2). No behavior change yet.
2. Land prompt-builder updates (steps 5–6). Now agents will be told to sync; staleness rate should drop on new runs even without the validator escalation.
3. Land validator escalation (steps 3–4) last. Now stale chains hard-fail at Phase 4b on first pass.
4. **Risk note for rollout:** escalating warning → failure means existing in-flight benchmark fixtures committed with stale chains will fail-fast at Phase 4b. Before merging step 4, run the fixture-staleness check across `benchmarks/qa-plan-v2/fixtures/` and regenerate any affected fixtures.
5. Manual verification: replay the BCDA-9155 fixture; confirm zero JST advisories in 5a/6 and a single-pass 4b after the agent applies the suggested renames.
