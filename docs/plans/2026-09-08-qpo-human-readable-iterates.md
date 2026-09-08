# Plan: Make simplified QPO plans human-readable without dropping spine coverage

**Status:** Implemented. Stage 1 is in the worktree (simplified QPO contract). Stage 2 rewrote the finalized BCIN-9446 plan in the main-repo run dir.

Parent stays orchestrator. Each authorized stage is one `implementer` slice (TDD). On Grok the child inherits this session’s model and thinking effort. Modules < 200 lines; functions < 50; no shared mutable state.

## Context (required)

BCIN-9446 simplified QPO (`20260908T071400Z-1897fa7d`) is finalized and coverage-complete, but the markdown and XMind are machine-stamped. BCIN-9123 (`20260907T005828Z-c6dd8937`) is the readability bar.

| Signal | BCIN-9446 | BCIN-9123 |
|---|---|---|
| Scenarios | 83 | 84 |
| `Iterates:` lines | 66 (65 singleton, 1 multi-value) | 10 (all multi-value loops) |
| Common Setup | `### CS-N` plus nested `-` steps | Named `### CS-N …` plus prose paragraphs |
| Header | Phase 7 table **plus** leftover v5 table + `## Coverage Draft` | One Phase 7 table |
| XMind | Copies every `Iterates:` / nested CS bullet as a topic | CS names only (prose is dropped); `Iterates:` only on real loops |

9446 happy-path example (five singleton stamps plus one redundant persist-list):

```
* <P0> [happy-path] Edit with current selections keeps prompt answers
    - Applies to: Library-Report/consumption; Library-Report/authoring
    - Iterates: persisted-consumption-state = Prompt answers; View filters; …
    - Iterates: settings-persistence = changed setting persisted across reopen
    - Iterates: save-outcome = save-over
    - Iterates: shortcut-type = report shortcut
    - Iterates: report-type = normal report
    - Iterates: structure-permutation = flat grid
```

9123 uses `Iterates:` only when **one scenario actually loops** (`qualification-kind = A; B; C; D` with a “for each declared kind” step). Single-value coverage lives in the title and the action/expected prose.

Coverage is **already allowed** without singleton `Iterates:`. `scenarioProvesValue` (`spineCoverageValidator.mjs:68-72`) is true when the spine value is a **verbatim substring** of title, action, or expected, **or** when an `Iterates:` line names it. 9446 stamped singleton `Iterates:` because the drafter treated that line as the proof channel, and because Phase 5b’s wording lint skips `Iterates:` (`PINNED_METADATA_GRAMMAR_RE` in `executableStepsWordingLists.mjs:85`). The 5b repair parked `SetTemplate` on `template-prompt-save-as` instead of renaming the spine values. Those two spine values (`skip SetTemplate`, `SetTemplate from grid`) are implementation tokens; they cannot legally appear in titles/steps today.

XMind is a lossless bullet dump (`xmindmarkLineRules.mjs` `tryBulletRule`). Nested CS bullets and every `Iterates:` line become topics. 9123 CS prose never becomes XMind children.

`--refine` is the **wrong** vehicle for the 9446 rewrite: evidence-hash no-op (`refine.mjs:3`) would ignore a readability-only edit when Jira/GitHub bytes are unchanged. Stage 2 is local plan surgery plus sidecar/XMind recompute.

## Decisions likely to change (required)

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| What `Iterates:` means | **Loop-only.** One line per dimension, **two or more** values, and the action must execute each declared value. Singleton stamps are a blocking simplified-plan gap. Single-value proof is title/action/expected containing the spine value verbatim (today’s `scenarioProvesValue` enumerated path). | Keep singleton `Iterates:` as a silent proof channel; only pretty-print XMind | Low to reverse the gate. High if we teach XMind to hide lines the MD still carries: humans still see 65 stamps |
| XMind declaration lines | Hide `Iterates:` topics. Keep `Applies to:` (9123 XMind still shows it). Hide HTML comments and analog-id metadata bullets that are not action/expected | Hide `Applies to:` as well; or attach both as XMind notes | Low: converter-only |
| Spine values vs 5b wording | Spine `values[].value` must be product language. A value that matches `IMPLEMENTATION_TOKENS` (or is only legal because it sits on `Iterates:`) is a resolver/draft defect. Rename `template-prompt-save-as` to keep/replace-template oracles | Keep `SetTemplate` on `Iterates:` forever as the 5b escape hatch | High: every later plan repeats the 9446 repair |
| 9446 rewrite path | Hand-edit `qa_plan_final.md`, then locally re-run spine coverage, executable-steps, `joinCoverings`, automation-requirements, XMind. Do **not** `--resume`. Do **not** `--refine` unless live Jira/GitHub actually moved | `--refine` hoping a no-op still re-exports | High: no-op drops the edit |
| Per-value CFF persist scenarios | **Keep** the seven Core Functional Flow leaves (View filters, keep only/exclude, …). Drop the E2E persist-list `Iterates:` because those values are already in the happy-path expected line **and** in the CFF titles | Collapse them into one 9123-style loop | Medium: fewer leaves, same values, but objects_to_create join keys and scenario titles change |

## Assumptions & open questions (required)

- Operator wants 9123 **readability**, not fewer scenarios. Coverage means every spine value still `scenarioProvesValue`s and clarification covering bytes stay exact.
- Clarification covering (`- Clarification covering` / `Publication expected projection`) stays machine projection. Do not humanize those action/expected lines.
- `Applies to:` stays in markdown. It is the platform proof, not the noise source.
- 9446 run stays finalized. Stage 2 mutates the promoted artifacts in place and archives the pre-rewrite bytes.
- Open question (non-blocking): after Stage 2, should `qa_automation_requirements.json` / `objects_to_create.json` be regenerated even when scenario **titles** are unchanged? Chosen default: regenerate automation-requirements (step hashes can move when action/expected gain a verbatim spine token); keep objects_to_create if titles are unchanged.

## Out of scope (required)

- Re-running QPO Phase 5b/7 or a new BCIN-9446 generate.
- Changing `joinCoverings` or clarification covering occupancy.
- Comprehensive (4a/4b/4c) Iterates authoring except sharing the singleton-forbidden helper if it is imported there with zero behavior change.
- Feishu retry, wiki recompile, capability-matrix promotion.

---

## Stages (required for multi-stage work)

**Integration branch:** `fix/clarification-workbook-choice-lists` — already the live worktree. Stage sub-branches `fix/clarification-workbook-choice-lists-s1`, `-s2`.

### Stage 1 — Encode the 9123 Iterates contract in simplified QPO

**Milestone:** A simplified draft with a singleton `Iterates:` fails a named validator; a 9123-shaped loop (two-plus values + “for each” in the action) still passes; XMind omits `Iterates:` topics; a spine value that is an implementation token fails closed at spine validation or draft post-validate.

**Branch:** `fix/clarification-workbook-choice-lists-s1`

**Files touched:**
- `skills/qa-plan-orchestrator/benchmarks/dynamic-template-v5/lib/prompts.mjs` (draft: Iterates is loop-only; prove singles in title/steps)
- `skills/qa-plan-orchestrator/benchmarks/dynamic-template-v5/templates/qa-plan-coverage-boilerplate.md` (CS as named prose; no nested CS bullets)
- `skills/qa-plan-orchestrator/scripts/lib/generator/livePlanContract.mjs` + a new small helper under `scripts/lib/generator/` or `scripts/lib/spine/` for singleton-Iterates gaps
- `skills/qa-plan-orchestrator/scripts/lib/spine/spineCoverageValidator.mjs` or resolver post-validate: reject implementation-token spine values
- `skills/qa-plan-orchestrator/scripts/lib/spine/spineResolverPromptBlocks.mjs` (or the resolver prompt owner): values are user-visible product language
- `skills/qa-plan-orchestrator/scripts/lib/xmind/xmindmarkLineRules.mjs` (do not emit `Iterates:` bullets)
- `skills/qa-plan-orchestrator/scripts/lib/final/finalPlanHeader.mjs` or the Phase 7 promote path: strip leftover v5 header / `## Coverage Draft` before prepend
- Tests: `livePlanContract.test.mjs`, `prompts.test.mjs`, xmind converter tests, spine coverage tests
- `skills/qa-plan-orchestrator/references/e2e-coverage-rules.md` or phase4a Iterates section: one paragraph stating simplified loop-only (do not rewrite the exhaustive 4a contract)

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Singleton Iterates is a blocking gap | `npx vitest run skills/qa-plan-orchestrator/scripts/test/generator/livePlanContract.test.mjs` | new test: one-value `Iterates: save-outcome = save-over` → `blocking_gaps` contains a stable token; two-value loop does not |
| A2 | Draft prompt forbids singleton stamps | `npx vitest run skills/qa-plan-orchestrator/benchmarks/dynamic-template-v5/test/prompts.test.mjs` | prompt text matches `/Iterates/` loop-only rule and “verbatim in title or steps” |
| A3 | XMind drops Iterates, keeps Applies to | `npx vitest run skills/qa-plan-orchestrator/scripts/test/xmind/` (existing converter suite + new case) | fixture with both lines → xmindmark has `Applies to:` and no `Iterates:` |
| A4 | Implementation-token spine value fails | `npx vitest run skills/qa-plan-orchestrator/scripts/test/spine/spineCoverageValidator.test.mjs` (or the new module’s test) | value `skip SetTemplate` is a failure; `keep existing template prompt` is not |
| A5 | Header prepend does not duplicate v5 table | unit test on the promote/header helper | input with v5 `Feature QA Plan (` + inner table → output has one `# Feature QA Plan —` and no `## Coverage Draft` |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Draft prompt wording | Open the A2 snapshot or `buildDraftPrompt` output used in the test | Instructs loop-only Iterates; tells the drafter to put spine values in the sentence; forbids parking implementation tokens on Iterates | `output/plans/2026-09-08-human-readable-iterates/s1-draft-prompt.txt` |
| E2 | XMind fixture before/after | Render the A3 fixture xmindmark | Scenario node children are Applies to + action + expected only | `output/plans/2026-09-08-human-readable-iterates/s1-xmind.xmindmark` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Singleton Iterates fails simplified validation | A1 |
| Drafter is told the 9123 rule | A2, E1 |
| XMind omits Iterates topics | A3, E2 |
| SetTemplate-class spine values cannot hide on Iterates | A4 |
| Promoted markdown has one header | A5 |

### Stage 2 — Rewrite BCIN-9446 markdown and re-export XMind

**Milestone:** Promoted `qa_plan_final.md` reads like 9123 (prose CS, one header, loop-only Iterates, product-language template-prompt leaves) while `validateSpineCoverage` + `joinCoverings` + executable-steps stay green on that file, and `qa_plan_final.xmindmark` has no `Iterates:` topics.

**Branch:** `fix/clarification-workbook-choice-lists-s2`

**Files touched (run artifacts under the main-repo output root, plus a tiny recompute script if Stage 1 did not already export one):**
- Archive then edit `/Users/xuyin/Documents/Repository/qa-skills/output/qa-plan-orchestrator/BCIN-9446/runs/20260908T071400Z-1897fa7d/qa_plan_final.md`
- Recompute `qa_plan_final.xmindmark` / `.xmind`, `qa_automation_requirements.json` if step hashes change
- Do not edit covering scenarios’ action/expected bytes
- Optional tracked note: `docs/handoffs/2026-09-08-bcin-9446-qpo.md` (rewrite applied)

**Rewrite rules (coverage-preserving):**

1. Delete leftover v5 header / `## Coverage Draft`; keep the Phase 7 table.
2. Rewrite `## Common Setup` to 9123 prose (`### CS-1 Library report consumption` + paragraphs). Fixture names stay verbatim (`RPT_*`, `USR_*`). Move `ENV_*` out of Test Users into a Test Environments table.
3. Drop every singleton `Iterates:` line. If `scenarioProvesValue` would fail, **add the spine value verbatim into the existing title or expected sentence** (do not invent a new scenario). Example: expected already has `Prompt answers, View filters, keep only/exclude, add attributes, sort, totals, and Page-by selections` — the E2E persist-list Iterates is redundant.
4. Keep the one multi-value Iterates **only if** that scenario’s action says to execute each value **and** there is no per-value CFF leaf. For 9446 persist-list, CFF already has per-value leaves → drop the E2E multi-line too.
5. Rename template-prompt leaves to product language that also contains the **new** Stage 1 spine values (or, if Stage 1 lands a rename map, apply it here). Do not put `SetTemplate` in indent ≥ 8 prose.
6. Leave `- Clarification covering` byte-identical in action/expected.
7. Keep analog-gate titles and BCED-1804 citations.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Spine coverage on rewritten plan | `node` script: `parseQaPlan` + `validateSpineCoverage` against the run’s `coverage_spine.json` | `{ ok: true }` |
| A2 | No singleton Iterates remain | `rg -c 'Iterates:' qa_plan_final.md` plus a parse that every remaining line has ≥2 values | count 0 **or** only loop lines; zero one-value lines |
| A3 | Clarification covering still joins | `joinCoverings` on rewritten plan + `candidate_claims.json` + `decisions.json` | `{ ok: true, coverings.length: 9 }` |
| A4 | Executable-steps / no SetTemplate in prose | `validateExecutableSteps(plan)` | `{ failures: [] }` |
| A5 | XMind has no Iterates topics | `rg Iterates qa_plan_final.xmindmark` | no matches |
| A6 | Scenario titles unchanged **or** objects_to_create updated | diff scenario titles vs current `objects_to_create.json` `scenario_dependencies[].scenario` | empty missing set |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Happy-path leaf | `qa_plan_final.md` EndToEnd first scenario | Applies to + human action/expected; no Iterates stack; persist list readable in the expected sentence | `output/plans/2026-09-08-human-readable-iterates/s2-happy-path.md` |
| E2 | XMind happy-path | Open rewritten `qa_plan_final.xmind` (or paste xmindmark into https://markxmind.js.org/) | Scenario has Applies to, one action, expected leaves; no `Iterates:` children; CS nodes have no nested login steps | screenshot under `output/plans/2026-09-08-human-readable-iterates/s2-xmind-happy-path.png` |
| E3 | Side-by-side with 9123 | Same XMind viewer on 9123 vs 9446 Core Functional Flows | Density comparable: title → Applies to → action → expected | `output/plans/2026-09-08-human-readable-iterates/s2-xmind-cff.png` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Every spine value still proven | A1 |
| Iterates is loop-only in the 9446 MD | A2, E1 |
| Phase 7 covering occupancy holds | A3 |
| 5b wording contract still holds | A4 |
| XMind is readable | A5, E2, E3 |
| Fixture join keys not silently broken | A6 |
