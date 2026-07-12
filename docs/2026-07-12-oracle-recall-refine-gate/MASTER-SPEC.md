# MASTER-SPEC — Golden-oracle recall credit + refine UX-evidence gate

- **Mode:** backlog (auto-detected — §9 of the source spec decomposes the work into
  independently-shippable rollout items; backlog wins the backlog-vs-spec tie-break)
- **Project type:** non-web (qa-skills is Node/ESM CLI + skill tooling; every change here is
  parser / validator / rubric / refine logic covered by unit + subprocess-smoke tests, no browser
  surface → post-ship verifier is `/verify`, not `/qa`)
- **Source spec:** `docs/superpowers/specs/2026-07-12-golden-oracle-recall-credit-and-refine-ux-gate-design.md`
  (already brainstormed + operator-grilled — see its §10 "Decisions concluded in this spec")
- **Feature branch:** `autodev/oracle-recall-refine-gate-feature` (synthesized off `main`; the
  invocation carried no protected-merge opt-in, so sub-PRs land here, not on `main`)
- **Sub-branch prefix:** `claude/oracle-recall-refine-gate-<id>`
- **Constraint carried from source spec §Constraint:** both fixes must be **generic** — keyed to
  schemas (spine dimensions, declaration grammar, provisional markers), zero BCIN-8337
  hard-coding. BCIN-8337 is the calibration/acceptance fixture only.

## Grounding (verified against HEAD before decomposition)

- `skills/qa-plan-orchestrator/scripts/lib/refine.mjs` — `clearMatchingProvisional(state.task, ['figma-pending'])` at **line 696**, unconditional (the P2 bug).
- `skills/qa-plan-orchestrator/scripts/lib/runPhase0_5.mjs`, `finalPlanHeader.mjs`, `run.sh` — exist as cited.
- Golden-oracle module is at **`benchmarks/qa-plan-v2/lib/goldenOracle.mjs`** and grader at
  `benchmarks/qa-plan-v2/perPhase/graderPrompts/goldenOracle.md`; goldens dir
  `benchmarks/qa-plan-v2/goldens/` holds `BCIN-8337.calibration.json`. (The source spec wrote
  `lib/goldenOracle.mjs` / `goldens/` relative to the benchmark dir — normalized here.)
- `skills/qa-browser-test/scripts/lib/parseQaPlan.mjs`, `spineCoverageValidator.mjs`,
  `phaseDescriptions/phase4a.mjs`, `references/phase4a-contract.md`,
  `references/review-rubric-phase6.md`, `references/ux-evidence-preflight.md` — all exist.

## IN-scope items (execution order = source spec §9 rollout order, dependency-scan may confirm/amend)

### 001 — Refine UX-evidence gate (source spec §5, §6)

Make `--refine` apply the main workflow's UX-evidence practice. New step 0.5 in `runRefine`
(after parse-lint exit 4, before the evidence-hash no-op gate):

- **Capture-arrival recognizer** (pure, deterministic, no browser): new/changed `context/` file
  whose basename matches `/figma/i`, excluding `figma_metadata_<KEY>.md` while it still carries
  the `DEFERRED EVIDENCE` marker.
- **No arrival → main-workflow practice** reusing `captureFigmaProbe` (`figmaCapture.mjs`) +
  `decidePreflight` (`uxPreflight.mjs`) + `FQPO_ALLOW_PROVISIONAL_UX`: `pass` → re-dispatch the
  phase-1 Figma evidence leg; `halt` → print `HALT_UX_PREFLIGHT`, **exit 3**, nothing modified,
  marker retained; `provisional` (flag) → proceed, marker retained, banner persists.
- **Conditional clear:** `refine.mjs:696` becomes a pure predicate
  `shouldClearFigmaPending({markerPresent, captureArrived})` — clear `figma-pending` **iff** the
  gate observed capture arrival; the stale comment block is replaced with the arrival contract.
- **CLI wiring:** the `--refine` arm of `scripts/run.sh` accepts `--allow-provisional-ux` and
  exports `FQPO_ALLOW_PROVISIONAL_UX` exactly as the pipeline arm does; usage text updated.
- **Docs (owned by this item's grill + doc-sync):** new ADR "refine mirrors the phase-0.5 UX
  gate; markers cleared only on evidence arrival"; update `references/ux-evidence-preflight.md`
  and the SKILL.md pre-flight section.
- **Tests:** `shouldClearFigmaPending` truth table + capture-arrival recognizer over synthetic
  manifest-diff fixtures; the four subprocess-smoke cases in source spec §7 (the existing
  happy-path smoke reworked so its synthetic supplement conforms to the recognizer).

### 002 — Rubric v3 + calibration pinning (source spec §3)

Restore a certifiable recall number. Rubric v3 in
`benchmarks/qa-plan-v2/perPhase/graderPrompts/goldenOracle.md` (`rubric_version: "v3"`):

1. **Mandatory verdict** — one verdict per GOLDEN_LEAVES entry; unrelated/no-evidence → `missed`,
   never skip/drop/merge (fixes the unscored negative control).
2. **Binding-constraint rule** — ancestor segments are organizational by default; a binding
   constraint only when the golden repeats the same sub-branch by name, at any depth, under 2+
   sibling ancestors; otherwise credit equivalent behavior on a sibling axis/path with
   `"path_variant": true`; identity stays path-qualified (distinctness), matching loosens.
3. **Declaration-credit rule** — embeds both grammars verbatim; a leaf is `covered` when its
   terminal value (and any binding ancestors) is a declared member of a scenario declaration line
   AND the scenario's steps instruct executing declared members; declaration without iteration
   steps → say so, `missed`.

Calibration pinning (`benchmarks/qa-plan-v2/lib/goldenOracle.mjs`, `goldens/`):

- New fixture `goldens/BCIN-8337.plan-snapshot.md` = the **pre-fix 76-scenario baseline** the
  labels cite (`output/qa-plan-orchestrator/BCIN-8337-prefix-baseline-20260712/qa_plan_final.md`).
- `goldens/BCIN-8337.calibration.json` gains `"plan_snapshot"` + bumps `rubric_version` to `v3`;
  labels untouched except the one operator-approved amendment: the `multi-form` row flips
  covered→missed with a reconciliation clause (rubric rule 2).
- Calibration replay = a **separate small judge invocation** over ALL labeled leaves **including
  the fictional negative control** (the current recall manifest omits it), against the pinned
  snapshot — run before main recall judging; taints the bundle exactly as today.
- **Rule-3 certification fixture:** a second hand-written mini plan-snapshot carrying both
  declaration line shapes + ~5 one-time labels (credit via declared member + iteration step;
  declaration without iteration → missed; undeclared value → missed; negative-control analog).
  Replay judges both snapshots; agreement over the union of labeled rows.
- **Tests:** v3 version extraction; calibration loader reads `plan_snapshot` + mini-snapshot;
  replay manifest targets pinned snapshots & its leaf set includes the negative control; recall
  manifest targets the current plan, real leaves only. Live-but-cheap: replay agreement ≥ 90%,
  every row scored, control `missed`, rule-3 rows exact.

### 003 — `Iterates:` dimension-declaration grammar chain (source spec §4)

Make per-value coverage a scenario genuinely instructs declarable / enforceable / creditable
end-to-end. Grammar: `- Iterates: <dimension-id> = <value>; <value>; …`, one dimension per line,
repeatable, values **VERBATIM** from this run's `coverage_spine.json` `dimensions[]`.

- **Parser** (`skills/qa-browser-test/scripts/lib/parseQaPlan.mjs`): recognize
  `/^Iterates:\s*/` on leading level-3 declaration lines (alongside `APPLIES_TO_RE`); emit
  `iterates: [{dimension, values[]}]`; malformed → falls through as plain step (lenient).
- **Drafting mandate** (`phaseDescriptions/phase4a.mjs` §Dimension iteration block +
  `references/phase4a-contract.md` + phase-4b preservation): for every spine dimension, exactly
  one of enumerate / iterate / disposition; bare representative sampling becomes a contract
  violation; roll-up ban extends to prose-only "repeat for all" without the declaration line.
- **Enumerate-vs-iterate guard:** one phase-5a reviewer rubric check line
  (`references/review-rubric-phase5.md` or equivalent) — challenge `Iterates:` on a dimension
  whose spine `rationale`/design evidence shows per-value behavioral differences.
- **Validator** (`scripts/lib/spineCoverageValidator.mjs`, phase 6): a value row is proven
  covered iff the Scenario Mapping Table resolves it to a live scenario title exactly AND that
  scenario names the value (enumerated) or declares it on a matching `Iterates:` line; else needs
  a justified disposition. `validateVocabulary` extends: off-menu `Iterates:` dimension-id/value
  is a hard fail (same as off-menu surface/mode tuples).
- **Spine lint:** resolver-output validation rejects `;` in dimension values (unrepresentable in
  the semicolon-separated grammar) — fails at phase 2.5, before drafting consumes it.
- **Judge:** rubric v3 rule 3 (delivered in item 002) is the crediting half; this item delivers
  the drafter/parser/validator halves it credits.
- **Docs (owned by this item's grill + doc-sync):** new ADR "declared dimension iteration is
  credited coverage (grammar + validator + rubric)"; update `references/phase4a-contract.md`,
  `references/review-rubric-phase6.md`, CONTEXT.md glossary.
- **Tests:** `parseQaPlan` `Iterates:` cases (absent/single/multiple/subset/malformed/parens);
  `validateSpineCoverage` per-value proof (iterated accepted / mapped-but-undeclared rejected /
  disposition accepted); `validateVocabulary` off-menu hard fail; fixture — BCIN-8337 phase-4a
  replay resolves every dimension to enumerate/iterate/disposition, and a synthetic bare-sampled
  dimension fails phase 6.

## OUT-scope items (see SKIPPED.md for full rationale + unblock path)

- **Operator-triggered full acceptance re-run (source spec §8, §9.4 tail).** Explicitly "not part
  of this change's CI" and operator-triggered; needs a live BCIN-8337 regeneration
  (`--confluence-url` page 6441893983, `STRATEGY_KNOWLEDGE_AUTO_PROMOTE=false`), environment
  credentials, and a real authenticated Figma capture for the `--refine` late-Figma leg. Not
  autonomously reachable. → SKIPPED.

## Docs + ADRs (source spec §9 item 4) — mapping, not a separate IN item

Autodev backlog mode's per-item grill writes ADRs/CONTEXT inline and the run-level doc-sync gate
catches cross-cutting gaps, so §9's "Docs + ADRs" rollout item is **distributed**, not omitted:

- ADR "refine mirrors phase-0.5 UX gate" + `ux-evidence-preflight.md` + SKILL.md pre-flight → **001** grill/doc-sync
- ADR "declared dimension iteration is credited coverage" + `phase4a-contract.md` + `review-rubric-phase6.md` → **003** grill/doc-sync
- CONTEXT.md glossary entries (span items) → caught by the run-level doc-sync gate at end of Phase 2

## Cross-item dependency note (for the dependency scan)

Rubric v3 rule 3 (item 002) embeds the `Iterates:` grammar verbatim and the rule-3 mini-snapshot
uses hand-written `Iterates:` lines — both are self-contained fixtures, so 002 does **not** need
003's parser/validator to land first (the judge reads plan text, not parser output). 003's judge
half is 002's rule 3. Source spec §9 order (001 → 002 → 003) is dependency-respecting; the scan
confirms or amends.
