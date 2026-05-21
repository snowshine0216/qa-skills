# Item 001 — Phase 4a prompt + contract clarifications

**Source:** `docs/superpowers/backlog/2026-05-20-qa-plan-orchestrator-e2e-findings.md`
**QPOs:** QPO-1, QPO-2, QPO-3, QPO-4, QPO-5

## Goal

Make Phase 4a's drafter prompt and contract reference unambiguous about (a) the metadata header format, (b) the Pre-Requisites table format, (c) Self-Check non-leakage, (d) the camelCase rejection heuristic, and (e) verbatim chain segments in the Journey Synthesis Table. Add a validator post-step that defensively strips any leaked Self-Check section before downstream phases consume the draft.

## Acceptance criteria

1. Phase 4a prompt text instructs the drafter to use a `| Field | Value |` markdown table for the H1 metadata header and rejects bulleted metadata explicitly (QPO-1).
2. Phase 4a prompt requires each `### Test ...` / `### Environment` subsection of `## Pre-Requisites` to be a markdown table, not bullets (QPO-2).
3. Phase 4a prompt explicitly states "do NOT copy the checklist into the output draft"; a new validator helper strips any trailing `## Final Self-Check` / `## Self-Check` / `## Pre-Flight Check` section before validation; `validatePhase4aSubcategoryDraft` (or a sibling) calls the stripper (QPO-3).
4. Phase 4a prompt documents the camelCase rejection heuristic (`/[a-z]+[A-Z][A-Za-z0-9]+/` minus the product-name allowlist) so drafters can self-screen (QPO-4).
5. Phase 4a prompt states that every `→`-separated segment in a `happy_path_chain` / `interruption_chain` / `recovery_chain` cell MUST be a verbatim scenario title (post-`<P?>` tag), or `—` for absent links (QPO-5).
6. New reference file `references/journey-synthesis-contract.md` documents the chain format and N/A patterns (currently referenced from phase4a.mjs but missing — also fixes a broken link).
7. `npm test` in `skills/qa-plan-orchestrator/` is green; existing snapshot tests (`phaseDescriptions.byteIdentical.test.mjs`) are updated to match the new prompt text.
8. A new unit test in `scripts/test/qaPlanValidators.test.mjs` (or a focused new file) covers the Self-Check stripper: a draft with a trailing `## Final Self-Check` section validates clean after stripping.

## Non-goals

- Changing the validator's banned-token list or camelCase regex behavior (just documenting it).
- Modifying phase 4b or downstream phases.
- Adding a 4a/4b retry loop (deferred to item 005).
