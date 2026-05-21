# Item 001 — Implementation plan

## Files touched

- `skills/qa-plan-orchestrator/scripts/lib/phaseDescriptions/phase4a.mjs` — add metadata-table rule, Pre-Requisites table rule, Self-Check leak warning, camelCase heuristic doc, verbatim chain-segment rule.
- `skills/qa-plan-orchestrator/references/phase4a-contract.md` — mirror the rules in the contract reference.
- `skills/qa-plan-orchestrator/references/journey-synthesis-contract.md` — NEW. Document chain format + N/A patterns (phase4a.mjs already links to this file).
- `skills/qa-plan-orchestrator/scripts/lib/qaPlanValidators.mjs` — add `stripSelfCheckSection(content)` helper and wire it into `validatePhase4aSubcategoryDraft` (and any downstream code that consumes the draft).
- `skills/qa-plan-orchestrator/scripts/test/qaPlanValidators.test.mjs` — add unit test for the Self-Check stripper.
- `skills/qa-plan-orchestrator/scripts/test/__snapshots__/phaseDescriptions.byteIdentical.test.mjs.snap` — regenerate after prompt changes.
- `skills/qa-plan-orchestrator/scripts/test/promptBuilders.test.mjs` — adjust the substring expectations if any of the new prompt text breaks an existing assertion.

## Steps

1. **journey-synthesis-contract.md** (new file). Document:
   - Required columns + their semantics.
   - **Verbatim chain segment rule** (QPO-5): every `→`-separated segment must equal a draft scenario title (the text after `<P?>` and any `[ACn]` tag, trimmed). Use `—` or `N/A` for absent links.
   - N/A justification patterns (synthesis journey, non-applicable, etc.).
   - Arrow character rule (Unicode `→` U+2192, never ASCII `->`).
2. **phase4a.mjs prompt edits**:
   - Add a `## Required: H1 metadata header` block right above the existing `## Required: Pre-Requisites section`, stating the table is mandatory and bullets fail validation.
   - Add a paragraph to `## Required: Pre-Requisites section` clarifying that each subsection MUST contain a markdown table, not a bulleted list.
   - At the very top of the `MANDATORY FINAL CHECKLIST` block, insert: "The checklist below is for your own pre-flight verification only. DO NOT copy it into the output draft."
   - Append a sentence to the banned-tokens paragraph documenting the camelCase heuristic with the exact regex.
   - Replace the existing `## Journey Synthesis Table` paragraph with text that includes the verbatim chain-segment rule, references `journey-synthesis-contract.md`, and shows a correct example with verbatim titles.
3. **phase4a-contract.md edits** — mirror the rules from step 2 with a "Header format", "Pre-Requisites format", "No self-check leak", "Verbatim chain segments" subsection each.
4. **qaPlanValidators.mjs edits**:
   - Add exported pure function `stripSelfCheckSection(content)` that removes any trailing `## Final Self-Check` / `## Self-Check` / `## Pre-Flight Check` heading and everything after it (until end-of-file or another `## ` heading).
   - In `validatePhase4aSubcategoryDraft`, call `stripSelfCheckSection` on the input before running the block scan. Keep the function pure — return a new string, do not mutate.
5. **Tests**:
   - Add `stripSelfCheckSection` direct-input tests in `qaPlanValidators.test.mjs` (or a new file `qaPlanValidators.stripSelfCheck.test.mjs`): trailing section is stripped, an in-body `## Final Self-Check` between two other sections is left alone (only trailing strip), no-such-section is a no-op.
   - Add an integration test: draft with a trailing `## Final Self-Check` containing bullets that would otherwise fail subcategory-layer scan passes `validatePhase4aSubcategoryDraft`.
   - Regenerate the byte-identical snapshot (`UPDATE_SNAPSHOTS=1 npm test --` or equivalent).

## Verification

- `cd skills/qa-plan-orchestrator && npm test` exits 0.
- Manual inspection: search the new prompt text for `metadata header MUST be`, `Pre-Requisites subsection.*MUST contain a markdown table`, `DO NOT copy.*into the output draft`, `[a-z]+[A-Z]`, `verbatim scenario title`.
- The new `journey-synthesis-contract.md` link in `phase4a.mjs` resolves to a real file.

## Adversarial check

Construct a synthetic phase 4a draft that ends with `## Final Self-Check\n- [ ] checkbox` (the failure mode observed in the BCED-4819 run). Confirm `validatePhase4aSubcategoryDraft` returns `ok: true` after the fix (would have returned `ok: false` before).
