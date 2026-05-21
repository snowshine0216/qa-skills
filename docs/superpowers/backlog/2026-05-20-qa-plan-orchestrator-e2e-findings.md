# qa-plan-orchestrator — E2E Run Backlog

**Source:** observations from the BCED-4819 end-to-end run on 2026-05-20 that exercised the AC-anchored E2E + gesture-fidelity enhancements (commit `b924c9b`). The three target enhancements (AC tagging, gesture fidelity, AC coverage audit) all functioned correctly, but the run halted at Phase 5a post-validation and could not reach `PHASE_7_COMPLETE` without manual draft edits.

**Goal of this backlog:** capture every distinct issue so they can be fixed individually, then re-run end-to-end until `PHASE_7_COMPLETE` lands autonomously.

**Conventions**
- Issues are prefixed `QPO-N` (qa-plan-orchestrator, sequential).
- Each item lists: symptom → root cause → suggested fix → affected file(s).
- Severity: 🔴 blocker (caused halt this run) · 🟡 friction (made halt worse / harder to recover) · 🟢 nice-to-have.

---

## Category 1 — Phase 4a Drafting: prompt/contract clarity

### QPO-1 🔴 Metadata header format ambiguous (table vs bullets)
- **Symptom:** Phase 4a agent emitted `- Feature: …`, `- Target Release: …`, `- Primary Surface: …` as bullets at the top of the draft. Validator interpreted each as an orphan subcategory bullet and failed with "Phase 4a block 'Feature: …' is missing a scenario layer."
- **Root cause:** The phase 4a prompt does not specify the metadata-header format. The pre-enhancement plan used a `| Field | Value |` markdown table, but that convention is not documented anywhere the drafter reads.
- **Fix:** Add an explicit rule + 1-line example to the phase 4a prompt: "The H1 metadata header MUST be a `| Field | Value |` markdown table, NOT a bulleted list. Bulleted metadata lines are interpreted as subcategories and will fail validation."
- **Files:** `skills/qa-plan-orchestrator/scripts/lib/phaseDescriptions/phase4a.mjs`, `skills/qa-plan-orchestrator/references/phase4a-contract.md`.

### QPO-2 🔴 Pre-Requisites bulleted lists treated as orphan subcategories
- **Symptom:** Phase 4a agent emitted `- Test dashboard FX_MultiPageDashboard — …`, `- Account USR_DashboardDesigner — …` as bullets under `## Pre-Requisites`. Each bullet was rejected by the validator as a subcategory without scenarios.
- **Root cause:** The prompt says to use subsections like `### Test Dashboards` but does not say the subsections must contain a markdown table (not a bullet list).
- **Fix:** Add explicit rule: "Each Pre-Requisites subsection (`### Test Dashboards`, `### Test Objects`, `### Test Users`, `### Environment`) MUST contain a markdown table (e.g., `| Fixture Name | Shape Description | Purpose |`), NOT a bulleted list. Bulleted fixture entries fail validation."
- **Files:** `skills/qa-plan-orchestrator/scripts/lib/phaseDescriptions/phase4a.mjs`, `skills/qa-plan-orchestrator/references/phase4a-contract.md`.

### QPO-3 🔴 Self-check checklist leaks into draft as `## Final Self-Check`
- **Symptom:** Phase 4a agent literally copied the prompt's "MANDATORY FINAL CHECKLIST" into a `## Final Self-Check` section at the bottom of the draft. Validator rejected every bullet inside it as orphan subcategories.
- **Root cause:** The prompt says "MANDATORY FINAL CHECKLIST before writing …" without an explicit "do not include this in the output" disclaimer. Agents under instruction-following pressure interpret it as part of the deliverable.
- **Fix (prompt):** Add a sentence: "The checklist above is for your own pre-flight verification only. DO NOT copy it into the output draft. The output draft contains only the QA plan content."
- **Fix (validator):** Add a post-validator that strips any trailing `## Final Self-Check` / `## Self-Check` / `## Pre-Flight Check` section from the draft before downstream phases run.
- **Files:** `skills/qa-plan-orchestrator/scripts/lib/phaseDescriptions/phase4a.mjs`, `skills/qa-plan-orchestrator/scripts/lib/qaPlanValidators.mjs`.

### QPO-4 🟡 CamelCase identifiers not in banned-token list but caught by validator
- **Symptom:** Leaf step "Open each new menu entry surface — group container three-dot menu, viz-in-group three-dot menu, Free Form **VirtualGroup** header, Responsive group header" was rejected as "Implementation-heavy wording found in action step." `VirtualGroup` is not in the prompt's banned-token list.
- **Root cause:** The validator runs a general camelCase rule in addition to the explicit banned list, but the prompt only names the explicit list. Agents have no way to predict what else will be rejected.
- **Fix:** Either (a) add the full regex/heuristic description to the prompt ("any token matching `/[A-Z][a-z]+[A-Z]/` is rejected at leaf depth"), or (b) maintain a complete banned-token whitelist in the prompt that mirrors the validator. Option (a) is preferred.
- **Files:** `skills/qa-plan-orchestrator/scripts/lib/phaseDescriptions/phase4a.mjs`, `skills/qa-plan-orchestrator/scripts/lib/qaPlanValidators.mjs` (document the heuristic in the prompt).

---

## Category 2 — Journey Synthesis Table contract

### QPO-5 🔴 Chain segments must be verbatim scenario titles (rule not stated)
- **Symptom:** Phase 4a agent wrote descriptive prose in chain cells ("Open dashboard in design mode → open three-dot menu on Free Form group container → choose Copy To → choose different panel → copied group lands on destination …"). Phase 4b `validateJourneySynthesisPreservation` rejected every segment with "Journey Synthesis Table chain references scenario '…' which no longer exists in the draft" (50+ errors).
- **Root cause:** The Phase 5a JOURNEY SYNTHESIS TABLE SYNC instruction says chain segments must match a draft scenario title, but Phase 4a (where the table is FIRST authored) does not say this. Agents naturally write prose.
- **Fix:** Update the phase 4a prompt: "Each `→`-separated segment in a `happy_path_chain` / `interruption_chain` / `recovery_chain` cell MUST be a verbatim scenario title from the same draft (the text after the `<P?>` priority tag, including the `[ACn]` prefix if present). Use `—` (em-dash) when no scenario exists for that chain step. Descriptive prose is not allowed — only verbatim titles."
- **Files:** `skills/qa-plan-orchestrator/scripts/lib/phaseDescriptions/phase4a.mjs`, `skills/qa-plan-orchestrator/references/journey-synthesis-contract.md`.

### QPO-6 🟡 Validator output for stale chain titles is too verbose
- **Symptom:** A single mis-written chain row produced 50+ "scenario … which no longer exists" errors. Operator has to count by hand to find which rows are affected.
- **Root cause:** Validator emits one error per `→`-separated segment instead of one per row with a list.
- **Fix:** Group errors by row index: "Row 1 (`journey_name: 'Author copies …'`): 5 unmatched segments — [list]. Did you mean: [closest match per segment]?"
- **Files:** `skills/qa-plan-orchestrator/scripts/lib/qaPlanValidators.mjs`.

---

## Category 3 — Phase 4b: canonical layers + fixture lifecycle

### QPO-7 🔴 Required canonical layers (e.g., `Compatibility`) not enforced upstream
- **Symptom:** Phase 4b agent emitted `Platform` and `Upgrade` as top layers but omitted `Compatibility`. Validator failed with "Canonical top-layer 'Compatibility' is missing."
- **Root cause:** The canonical-layer list lives in `references/phase4b-contract.md`, but the agent prompt does not explicitly enumerate which layers are mandatory vs. optional. The validator catches the gap but the agent had no way to know.
- **Fix:** In the phase 4b prompt, enumerate the mandatory canonical layers verbatim with a short rationale for each. When a layer has no evidence, the agent should still emit it with a stub scenario or an explicit out-of-scope justification — never omit.
- **Files:** `skills/qa-plan-orchestrator/scripts/lib/phaseDescriptions/phase4b.mjs`, `skills/qa-plan-orchestrator/references/phase4b-contract.md`.

### QPO-8 🟡 Fixture name lifecycle: declared in Pre-Requisites but banned from leaf steps
- **Symptom:** Phase 4a/4b leaf steps that referenced fixture names (`FX_MultiPageDashboard`, `ENV_LibraryWeb2607`) were rejected as "Implementation-heavy wording." But Phase 4b's dead-fixture sweep then stripped Pre-Requisites rows that were not referenced by any scenario. Net: fixtures must be declared, then they must NOT appear in leaf steps, then they get stripped because they don't appear.
- **Root cause:** Two validators with conflicting goals — `validateExecutableSteps` bans implementation-flavored tokens (including underscore-bearing fixture names), while the dead-fixture sweep wants fixtures referenced verbatim.
- **Fix:** Define a clear contract. Two options:
  - (a) **Whitelist fixture names**: Allow tokens matching `^[A-Z]{2,}_[A-Z][a-zA-Z0-9]+$` (the fixture-name convention) in leaf steps. The dead-fixture sweep keeps any Pre-Requisites row whose name appears anywhere in the draft.
  - (b) **Fixture tag on scenarios**: Require each scenario that uses a fixture to carry an inline `[fx:FX_Name]` tag in its title. The dead-fixture sweep scans for these tags; leaf steps continue to use generic prose.
  - Option (a) is simpler and matches the pre-enhancement plan's behavior.
- **Files:** `skills/qa-plan-orchestrator/scripts/lib/qaPlanValidators.mjs`, `skills/qa-plan-orchestrator/scripts/lib/phaseDescriptions/phase4a.mjs`, `skills/qa-plan-orchestrator/references/phase4a-contract.md`.

---

## Category 4 — Phase 5a Reviewer: output schema ambiguity

### QPO-9 🔴 `## Context Artifact Coverage Audit` row granularity unclear
- **Symptom:** Reviewer emitted one row per artifact file. Validator wanted one row per (artifact, `##` section) — failed with "Missing context audit row for context/confluence_design_BCED-4819.md::## Page Metadata" (34 such errors).
- **Root cause:** The phase 5a rubric does not explicitly state the row granularity. The example in `references/review-rubric-phase5a.md` is ambiguous.
- **Fix:** Update the rubric: "Emit ONE row per (artifact_path, `##` section). For every `##` heading in every artifact under `context/`, create exactly one audit row. The disposition column accepts `consumed`, `referenced`, `excluded`."
- **Files:** `skills/qa-plan-orchestrator/references/review-rubric-phase5a.md`, `skills/qa-plan-orchestrator/scripts/lib/phaseDescriptions/phase5a.mjs`.

### QPO-10 🔴 `## Coverage Preservation Audit` column-position fragility
- **Symptom:** Reviewer wrote `present`/`drift` in the column titled `current-round status` (column 5) and `pass`/`rewrite_required` in the column titled `disposition` (column 7). Validator parsed column 5 as the disposition column and rejected `present`/`drift` as "invalid disposition" (24 errors).
- **Root cause:** Two columns named confusingly similar things. The validator hard-codes column 5 but the human reviewer naturally puts the categorical verdict in the column literally named `disposition`.
- **Fix (schema):** Rename the validator-parsed column to remove ambiguity. Options:
  - Keep column 5 as `disposition` and rename the verdict column to `verdict` or `action`.
  - Or merge the two columns into one: `disposition` with values `pass | drift | rewrite_required | missing`.
- **Files:** `skills/qa-plan-orchestrator/references/review-rubric-phase5a.md`, `skills/qa-plan-orchestrator/scripts/lib/qaPlanValidators.mjs`.

### QPO-11 🔴 `## Section Review Checklist` requires checkpoint markers per canonical section
- **Symptom:** Validator failed with "Section Review Checklist is missing checkpoint coverage for EndToEnd / Core Functional Flows / Error Handling / Recovery / Regression / Known Risks / Compatibility / Security / i18n / Accessibility / Performance / Resilience / Out of Scope / Assumptions."
- **Root cause:** The rubric says to write a checklist with one entry per canonical section, but does not specify which "checkpoint" tokens the validator scans for. Reviewer used prose ("Disposition: pass") which the validator did not match.
- **Fix:** Document the exact checkpoint tokens the validator expects per section. Provide a fully worked example in the rubric showing one canonical section's complete checklist entry.
- **Files:** `skills/qa-plan-orchestrator/references/review-rubric-phase5a.md`, `skills/qa-plan-orchestrator/scripts/lib/qaPlanValidators.mjs`.

### QPO-12 🔴 Blocking Findings ↔ Rewrite Requests pairing format
- **Symptom:** Validator failed with "Blocking finding BF-1 must have a matching rewrite request" for every BF (8 errors). The reviewer wrote rewrite requests as a numbered list with `**(BF-N)**` inline prefixes; the validator wanted a different format.
- **Root cause:** The rubric does not specify whether rewrite requests are a numbered list, a table, or which fields are required for the pairing match.
- **Fix:** Lock the format. Recommended: a single combined `## Findings` table with columns `id | severity | finding | required_action`, so blocking findings and their rewrites are co-located by row. Validator checks `id` column and "required_action is non-empty."
- **Files:** `skills/qa-plan-orchestrator/references/review-rubric-phase5a.md`, `skills/qa-plan-orchestrator/scripts/lib/qaPlanValidators.mjs`.

---

## Category 5 — Orchestrator loop UX

### QPO-13 🟡 No automatic phase 4a/4b retry on validator failure
- **Symptom:** When a phase 4a/4b validator fails, the orchestrator halts and prints the failure. The operator must manually edit the draft and re-run with `--resume`. Phase 5a/5b have a 3-round retry loop; 4a/4b do not.
- **Root cause:** The phase 4a/4b post-validators emit `pass`/`fail` but there is no retry harness. Phase 5a/5b have the `runValidationsAndDispatch` retry pattern.
- **Fix:** Mirror the phase 5a/5b retry pattern. On validation failure, the orchestrator re-emits a SPAWN_MANIFEST with the validator output as a "fix this" delta, and re-spawns the same agent. 3-round budget. After 3 failed rounds, halt with a clear "manual intervention needed" message.
- **Files:** `skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs`, `skills/qa-plan-orchestrator/scripts/lib/phaseDescriptions/phase4a.mjs`, `phase4b.mjs`.

### QPO-14 🟡 Cryptic halt messages
- **Symptom:** Halt message `phase5a requires the latest draft to differ from the input draft when verdict is not accept` gives the operator no actionable next step. Other examples: bare validator-failure lists with no "what to do" hint.
- **Root cause:** Halt messages report internal validator state, not operator-facing instructions.
- **Fix:** Standardize halt output:
  ```
  HALT_REASON: phase5a-no-diff
  EXPECTED_INPUT: drafts/qa_plan_phase4b_r1.md
  EXPECTED_OUTPUT: drafts/qa_plan_phase5a_r1.md (must differ from input)
  NEXT_ACTION: edit the output draft to address findings in context/review_notes_<id>.md, then run with --resume
  ```
- **Files:** `skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs`.

### QPO-15 🟢 No `qa-refactor` subagent for phase 5a `return` verdict
- **Symptom:** When phase 5a verdict is `return phase5a`, the SKILL.md says "YOU (the orchestrator) apply fixes directly to the current draft." This means a human-or-claude operator does deep manual edits across rounds. Slow and error-prone.
- **Root cause:** No agent role exists for the "apply rewrite requests" step. The reviewer is report-only by design.
- **Fix:** Add a `qa-refactor` subagent (define under `.github/agents/qa-refactor.agent.md` and mirror to `.claude/agents/`). On `return phase5a` verdict, the orchestrator emits a second SPAWN_MANIFEST with `agentName: "qa-refactor"`, prompt includes the current draft + review notes + rewrite requests, output is the next-round draft. Keep the 3-round budget intact.
- **Files:** new `.github/agents/qa-refactor.agent.md` + `.claude/agents/qa-refactor.agent.md`; `skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs`; `skills/qa-plan-orchestrator/SKILL.md` (document the new loop).

---

## Category 6 — Rubric strictness vs. round-1 feasibility

### QPO-16 🟢 Phase 5a flags many advisory-class findings as BLOCKING on round 1
- **Symptom:** This run's phase 5a flagged 8 BFs, several of which are coverage taxonomy issues (e.g., "Workstation belongs under Compatibility, not Platform", "5 ledger-recommended Error/Recovery scenarios mis-filed"). All are real but most are recoverable on round 2 or 3.
- **Root cause:** The rubric treats every coverage / taxonomy deviation as blocking on round 1.
- **Fix:** Tier the rubric:
  - **Round 1 hard-blockers:** missing AC mappings, empty Pre-Requisites tables, missing canonical layers, banned tokens at leaf depth.
  - **Round 1 advisory (→ promote to blocker on round 2):** section taxonomy drift, fixture rename suggestions, missing-out-of-scope-rationale rows.
  - **Round 3 blocker only:** anything else.
- **Files:** `skills/qa-plan-orchestrator/references/review-rubric-phase5a.md`, `skills/qa-plan-orchestrator/scripts/lib/qaPlanValidators.mjs`.

---

## Suggested fix order (to reach `PHASE_7_COMPLETE` fastest)

The minimum set of fixes to make a future BCED-4819 (or comparable feature) run go from start to `PHASE_7_COMPLETE` without manual edits:

1. **QPO-1** (metadata table) — 5 min
2. **QPO-2** (Pre-Requisites tables) — 5 min
3. **QPO-3** (no self-check leak) — 5 min
4. **QPO-5** (journey chain = verbatim titles) — 10 min
5. **QPO-7** (canonical layer scaffold) — 10 min
6. **QPO-9** (audit row per section) — 5 min
7. **QPO-10** (preservation audit column rename) — 15 min (touches validator)
8. **QPO-11** (section review checklist format) — 15 min
9. **QPO-12** (findings table format) — 15 min
10. **QPO-15** (qa-refactor subagent) — 1–2 h (largest, but unlocks the rest)

Items 1–9 alone (~1.5 h total) should get phase 4a/4b/5a to pass without manual edits. Item 10 makes the phase 5a `return` loop autonomous so even imperfect round-1 reviews recover automatically.

QPO-13 / QPO-14 are nice-to-haves for operator UX.
QPO-16 is a quality-of-life tuning.

---

## Out of scope for this backlog

- Adding new QA semantics (new top layers, new test taxonomies, etc.).
- Changes to phase 1/2/3/6/7 outside what's named above.
- Any work on the qa-browser-test / strategy-test downstream consumers.
- The standalone Spectre / image-comparison features.

These would be tracked in a separate backlog if needed.
