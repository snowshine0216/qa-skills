# Golden-oracle recall credit + refine UX-evidence gate — design

- **Date:** 2026-07-12
- **Status:** draft — plan approved by operator 2026-07-12 (hybrid recall lane, `Iterates:` line,
  capture-artifact recognizer, acceptance re-run operator-triggered)
- **Origin:** `drafts/inbox.md` §2026-07-12 (golden-oracle acceptance run findings) +
  `output/qa-plan-orchestrator/BCIN-8337/eval/ACCEPTANCE-RUN-2026-07-12.md`
- **Parent design:** `docs/superpowers/specs/2026-07-10-qa-plan-orchestrator-structural-coverage-design.md`
  (this spec amends its §5 refine verb and §6 golden oracle; everything else stands)
- **Constraint (operator):** both fixes must be **generic** — mechanisms keyed to schemas
  (spine dimensions, declaration grammar, provisional markers), zero BCIN-8337 hard-coding.
  BCIN-8337 appears only as the calibration/acceptance fixture.

## 1. Problems (observed live, both generic)

### P1 — recall is uncredited and the trust gate fails

Two coupled defects, both in the scoring/drafting contract rather than in any one plan:

- **P1a — the trust gate conflates three defects.** (i) Rubric v2
  (`skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/perPhase/graderPrompts/goldenOracle.md`)
  makes the full ancestor path the leaf's identity, so the judge refuses cross-path credit the
  human labeling basis grants (the calibration rows' `basis` fields quote cross-axis and
  shared-path scenarios as covering evidence). (ii) The negative-control leaf was **never shown
  to the judge** — the recall manifest embeds only the 96 real golden leaves (verified: the
  live judge returned 96 verdicts, no `Marketing Analytics` row), so the control registers as
  disagreement-by-absence; a harness-construction gap, not judge disobedience. (iii) The
  replay judged the **regenerated 56-scenario plan** while the labels were hand-checked
  against the **pre-fix 76-scenario baseline** (each `basis` cites its line numbers) — the
  gate partly measured plan drift, not judge quality. Live consequence of the three combined:
  agreement 68.4% < 90% ⇒ `untrusted`, recall not certifiable.
- **P1b — sampled dimension coverage is invisible.** The only declaration grammar is
  `- Applies to: <Surface-coordinate>/<mode>; …` (surface×mode roll-up,
  `references/phase4a-contract.md` §Surface×mode Matrix), selected verbatim from
  `coverage_spine.json.platform_matrix`. Content dimensions — `coverage_spine.json.dimensions[]`
  `{id, values[], status}` per ADR 0013 (one ledger row per value + declared interactions) —
  have **no declaration grammar at all**. Phase-4a drafts them as representative samples; the
  Scenario Mapping Table can resolve N value-rows to one scenario without that scenario ever
  instructing per-value execution; and the judge, blind to declarations, credits at most the
  one leaf quoted as evidence. Live consequence: recall 8/96.
- **Scope boundary:** golden leaves whose dimension the spine never surfaced at all (for
  BCIN-8337: the metric-data-type matrix, ~20 leaves — absent from the run's 13 spine
  dimensions) are a **spine-evidence gap**, owned by the parent design's §8.1 feedback loop
  (recall metric → spine-resolver calibration). This spec fixes crediting and enforcement for
  dimensions the spine **does** surface; it does not extend spine evidence gathering.

### P2 — `--refine` bypasses the UX-evidence gate

The main workflow gates unreachable Figma hard: `scripts/lib/runPhase0_5.mjs:32-35` prints the
`HALT_UX_PREFLIGHT` block and exits 3; `--allow-provisional-ux` is the only escape and stamps a
`figma-pending` provisional marker whose presence renders the **PROVISIONAL — UX evidence
pending** banner (`scripts/lib/finalPlanHeader.mjs:37-53`). The refine leg
(`scripts/run.sh:44-61` → `scripts/lib/refine.mjs` `runRefine`):

1. runs **no reachability/arrival check of any kind** (no import of `decidePreflight` /
   `captureFigmaProbe`), and
2. clears `figma-pending` **unconditionally** after any successful refine
   (`refine.mjs:692-697` — "a leftover figma-pending flag is stale regardless of whether THIS
   evidence was the figma capture").

Live consequence: refining with only an operator supplement while Figma is still behind the
`/email_only` auth wall silently strips PROVISIONAL and re-renders the `UX / Figma:` header row
as if evidence existed. The happy-path-only smoke test
(`scripts/test/refine.runSmoke.test.mjs:95-172`) is why this passes CI. The gap exists in the
parent spec too (§5 lists no re-check; §1's intent line is "`--refine` clears matching markers
**when the evidence arrives**").

## 2. Goals / non-goals

Goals:

- **G1** — the calibration trust gate passes (≥90%) with a judge whose rules match the human
  labeling basis; every leaf gets a verdict; the negative control stays effective.
- **G2** — per-value coverage that a scenario genuinely instructs is declared, enforced, and
  credited end-to-end: drafter must declare (phase 4a), validator must prove (phase 6), parser
  must expose (qa-browser-test), judge must credit (rubric v3).
- **G3** — `--refine` applies **exactly the main workflow's UX-evidence practice**: evidence
  arrival satisfies; otherwise probe → halt (`HALT_UX_PREFLIGHT`, exit 3) →
  `--allow-provisional-ux` proceeds with the marker **retained**.
- **G4** — `figma-pending` is cleared by evidence arrival and nothing else.

Non-goals: editing golden xminds (raw-fixture property stands); extending spine evidence
sources; accepting a *new* `--figma-url` at refine time; automating Figma authentication
(capture still follows the operator recipe in `references/ux-evidence-preflight.md`); changing
qa-browser-test executor behavior beyond parsing (execution-side iteration is a doc note).

## 3. Design — §1 Rubric v3 + calibration pinning (P1a)

### Rubric v3 (`perPhase/graderPrompts/goldenOracle.md`)

Three rule changes; `rubric_version: "v3"` everywhere (single source of truth stays the rubric
heading, extracted by `extractRubricVersion`):

1. **Mandatory verdict.** "Emit exactly one verdict for EVERY GOLDEN_LEAVES entry. An entry
   that looks unrelated to the feature, or for which you find no evidence, is `missed` — never
   skip, never drop, never merge entries." (Fixes the unscored negative control; equivalence
   crediting below cannot endanger the control because crediting still requires quoted plan
   evidence.)
2. **Binding-constraint rule for ancestor paths.** Ancestor segments are organizational filing
   by default. An ancestor is a **binding constraint** only when the golden repeats the same
   sub-branch **by name, at any depth**, under two or more sibling ancestors (a true matrix —
   e.g. `metric data type` under both `Sort Rows` and `Sort Columns > Sort by metric`; the
   BCIN-8337 golden repeats at misaligned depths, so the rule is name-based and
   depth-agnostic): each cell then needs evidence on its own branch. When a dimension/leaf
   appears under only one branch, credit equivalent behavior wherever the plan exercises it,
   including a sibling axis/path — quote the evidence and set `"path_variant": true` on that
   verdict. Path-qualified identity is retained for *distinctness* (two leaves never collide);
   only *matching* is loosened. Consequence accepted by the operator (2026-07-12): the one
   calibration row this rule contradicts (`Sort Rows > objects type > attribute > multi-form`,
   human-credited from column-axis evidence although `multi-form` also has its own
   `Sort Columns` branch) is **amended covered→missed** with a documented reconciliation
   clause — cross-axis credit for a sibling-repeated dimension would double-count single-axis
   coverage of exactly the new-axis capability under test.
3. **Declaration-credit rule.** The plan's scenario declaration lines are evidence. The rubric
   embeds both grammars verbatim (`- Applies to: <token>/<mode>; …` and
   `- Iterates: <dimension-id> = <value>; <value>; …`, §4 below). A golden leaf is `covered`
   when its terminal value (and any binding ancestors) is a declared member of a scenario's
   declaration line **and** that scenario's steps instruct executing the declared members (e.g.
   a "for each declared value" step). Quote the declaration line plus the scenario title as
   evidence. A declaration line on a scenario whose steps never iterate is NOT evidence — say
   so and mark `missed`.

### Calibration pinning (`lib/goldenOracle.mjs`, `goldens/`)

- New fixture: `goldens/<KEY>.plan-snapshot.md` — the exact plan the human labels were made
  against. For BCIN-8337 that is the **pre-fix 76-scenario baseline**
  (`output/qa-plan-orchestrator/BCIN-8337-prefix-baseline-20260712/qa_plan_final.md` — the
  plan every label's `basis` field cites by line number), NOT the regenerated 56-scenario
  plan.
- `goldens/<KEY>.calibration.json` gains `"plan_snapshot": "<KEY>.plan-snapshot.md"` and bumps
  `rubric_version` to `v3`. Labels are human ground truth and stay untouched, with exactly one
  operator-approved amendment: the `multi-form` row flips covered→missed with a reconciliation
  clause (rubric rule 2, above — the file already carries per-row reconciliation precedent).
- Calibration replay becomes a **separate, small judge invocation**: all labeled leaves —
  **including the fictional negative control, which the current manifest never shows the
  judge** — × the pinned snapshot, run before the main recall judging (96 leaves × the current
  plan). The trust gate then measures judge quality, never plan drift — regenerating a plan
  can no longer rot the calibration set. `scoreGoldenOracle` taints the bundle from this
  replay exactly as today. Unscored calibration rows still count as disagreement (deliberate:
  a judge that skips rows is untrustworthy) — rubric rule 1 plus control injection is what
  prevents it.
- **Rule-3 certification fixture** (operator-approved 2026-07-12): the pinned baseline
  predates the declaration grammar (zero `Applies to:`/`Iterates:` lines), so it cannot
  exercise the declaration-credit rule. Add a second, hand-written mini plan-snapshot fixture
  carrying both declaration line shapes, plus ~5 one-time labels against it (credit via
  declared member + iteration step; declaration without iteration steps → missed; undeclared
  value → missed; negative control analog). The replay judges both snapshots; agreement is
  computed over the union of labeled rows. Still "calibrate once."

## 4. Design — §2 `Iterates:` dimension-declaration grammar (P1b)

### Grammar

A scenario declares the spine dimension values its steps genuinely iterate with additional
declaration leaf lines, placed with (after) the `Applies to:` line, before the atomic action
chain:

```
* <P2> Column-axis sort orders correctly for every sortable object type
    - Applies to: Library-Report/authoring
    - Iterates: column-axis-sortable-object-type = Metric (new capability); Attribute; Consolidation; Dimension
        - For each Iterates value, add a column-axis sort keyed on an object of that type
            - Rows reorder by the sorted metric under every declared object type
```

- Shape: `- Iterates: <dimension-id> = <value>; <value>; …` — one dimension per line,
  repeatable (multiple `Iterates:` lines on one scenario). `<dimension-id>` and every
  `<value>` are selected **VERBATIM** from this run's `coverage_spine.json` `dimensions[]`
  entries (`{id, values[]}`) — never invented, mirroring the Applies-to vocabulary-authority
  rule. Values are semicolon-separated; a spine value containing `;` is unrepresentable, so the
  spine schema gains a lint (resolver output validation) rejecting `;` in dimension values.
- Subset declarations are legal (a scenario may iterate 3 of 4 values); the phase-6 validator
  (below) is what proves totality across the plan.

### Drafting mandate (phase 4a; preserved by phase 4b)

`scripts/lib/phaseDescriptions/phase4a.mjs` (§Surface×mode matrix block gains a sibling
§Dimension iteration block) + `references/phase4a-contract.md` (+ the phase-4b preservation
contract): for every spine dimension, the draft must do exactly one of —

1. **enumerate** — per-value scenarios, when behavior materially differs per value (the
   existing shape); or
2. **iterate** — one scenario carrying an `Iterates:` line whose steps instruct executing each
   declared value, when the behavior is uniform across values; or
3. **disposition** — the ledger row carries a justified `unconfirmed` / `out-of-scope` /
   `deferred: below-budget` disposition (unchanged).

Bare representative sampling — steps exercising one value while the mapping table claims the
row — becomes a contract violation. The roll-up ban extends: an `Iterates:` line IS the
iteration mechanism; prose like "repeat for all data types" without the declaration line is
banned.

**Enumerate-vs-iterate guard** (operator-approved 2026-07-12): the choice is drafter
judgment, backstopped at the existing human-judgment gate — the phase-5a review rubric gains
one check line: *challenge any `Iterates:` declaration on a dimension whose spine
`rationale`/design evidence describes per-value behavioral differences; the reviewer demands
enumeration or a written justification.* Rationale: iterate is always cheaper and the oracle
credits declared members, so a lazily-collapsed dimension is invisible to the recall metric;
the 5a reviewer is the layer that can read the evidence.

### Parser (`skills/qa-browser-test/scripts/lib/parseQaPlan.mjs`)

Lenient per ADR 0012: recognize `/^Iterates:\s*/` on leading level-3 declaration lines
(alongside the existing `APPLIES_TO_RE` at `:53`); emit `iterates: [{dimension, values[]}]` on
the scenario object. Malformed lines fall through as plain steps (parser lenient, validator
strict). Executor-side per-value expansion is documented for qa-browser-test consumers but not
implemented here.

### Validator (`scripts/lib/spineCoverageValidator.mjs`, phase 6)

Extends `validateSpineCoverage`: a dimension-value ledger row is proven covered **iff** the
Scenario Mapping Table resolves it to a live scenario title exactly **and** that scenario
either names the value in its title/steps (enumerated shape) or declares it on a matching
`Iterates:` line — otherwise the row needs a justified disposition. `validateVocabulary`
extends symmetrically: an `Iterates:` line whose `dimension-id` or any value is off-menu
(not verbatim in the spine) is a hard fail, same as off-menu surface/mode tuples
(`references/review-rubric-phase6.md`).

### Judge (rubric v3 rule 3)

Already specified in §3 — the oracle credits declared members, closing the loop: what the
drafter declares and the validator proves is what the judge counts.

## 5. Design — §3 refine UX-evidence gate (P2)

### Gate placement and predicate

New step 0.5 in `runRefine`, after the parse-lint gate (exit 4) and **before** the
evidence-hash no-op gate:

1. **Skip** when `task.provisional` has no `figma-pending` marker — parity with phase 0.5's
   skip when no `seed_figma_url`. (A run that never owed Figma evidence is untouched.)
2. **Capture-arrival check** (deterministic, no browser): diff current `context/` file hashes
   against `refine_evidence_manifest.json`. Arrival ⇔ some new-or-changed `context/` file
   whose basename matches `/figma/i` — excluding `figma_metadata_<KEY>.md` while its content
   still contains the `DEFERRED EVIDENCE` marker (the provisional placeholder phase 1 writes).
   Arrival → gate satisfied; proceed; the marker will be cleared at commit (§below).
3. **No arrival → main-workflow practice**, reusing the existing pure pieces
   (`captureFigmaProbe` from `figmaCapture.mjs`, `decidePreflight` from `uxPreflight.mjs`,
   `allowProvisional = FQPO_ALLOW_PROVISIONAL_UX`):
   - `pass` (authenticated CDP session) → re-dispatch the phase-1 Figma evidence leg (same
     prompt builder/agent as phase 1) to write the capture + updated `figma_metadata_<KEY>.md`
     (marker removed) into the run dir; arrival is now true; proceed.
   - `halt` → print the same `HALT_UX_PREFLIGHT` block as `runPhase0_5.mjs` (login-wall vs
     capture-failure reason preserved), **exit 3**, nothing modified, marker retained.
   - `provisional` (flag passed) → proceed with the other evidence; marker **retained**,
     banner persists.
4. Ordering note: the no-op gate still runs after. Flag-escaped refine with no changed
   evidence → `REFINE_NOOP` exit 0, marker retained — correct and idempotent.

### Conditional clear

`refine.mjs:692-697` becomes: clear `figma-pending` **iff** the gate observed capture arrival
(step 2 or a successful step-3 capture). Implemented as a pure predicate
(`shouldClearFigmaPending({markerPresent, captureArrived})`) so it unit-tests without I/O.
The stale comment block is replaced with the arrival contract.

### CLI wiring

`scripts/run.sh`: the `--refine` arm accepts `--allow-provisional-ux` and exports
`FQPO_ALLOW_PROVISIONAL_UX` exactly as the pipeline arm does (today only the pipeline path at
`run.sh:93` handles the flag). Usage text updated.

## 6. Error handling

- Refine gate halt: same renderer and remediation text as phase 0.5 (`HALT_UX_PREFLIGHT`,
  login-wall markers per `references/ux-evidence-preflight.md`), exit 3 — distinct from the
  parse-lint halt (exit 4). Resumable: fix access or re-run with `--allow-provisional-ux`.
- Phase-1 Figma re-dispatch failure during refine (probe passed but agent capture failed):
  treated as `halt` with the capture-failure reason — never a silent proceed (parity with the
  parent design's "no silent Figma degrade" invariant, `noSilentFigmaDegrade.test.mjs`).
- Spine value containing `;`: resolver-output lint failure at phase 2.5, visible, before any
  drafting consumes it.
- Judge output missing leaves: unchanged `leafCountMismatch` penalty; rubric v3 rule 1 is the
  prompt-side fix, the scorer stays strict.

## 7. Testing (TDD; red first)

Unit (pure, no mocks):

- `shouldClearFigmaPending` truth table; capture-arrival recognizer over synthetic
  manifest-diff fixtures (new capture file / changed placeholder still carrying the marker /
  changed placeholder with marker removed / unrelated context change).
- `parseQaPlan` `Iterates:` cases: absent, single, multiple lines, subset values, malformed
  (falls through as step), values with parentheses/spaces.
- `validateSpineCoverage` per-value proof: iterated row accepted; mapped-but-undeclared row
  rejected; disposition row accepted. `validateVocabulary`: off-menu dimension-id/value hard
  fail.
- `goldenOracle`: v3 version extraction; calibration loader reads `plan_snapshot` (+ the
  rule-3 mini-snapshot); replay manifest targets the pinned snapshots and its leaf set
  includes the negative control; recall manifest targets the current plan, real leaves only.

Subprocess smoke (alongside `refine.runSmoke.test.mjs`):

- marker + no capture + probe unreachable + no flag → exit 3, `HALT_UX_PREFLIGHT` in output,
  plan file byte-identical, marker retained;
- marker + unreachable + `--allow-provisional-ux` + changed non-Figma evidence → refine
  completes, marker retained, PROVISIONAL banner still renders;
- marker + recognizer-conformant capture file in `context/` → refine completes, marker
  cleared. (The existing happy-path smoke is reworked so its synthetic supplement conforms to
  the recognizer.)
- no marker → gate skipped (existing refine behavior byte-identical).

Live-but-cheap:

- Calibration replay: rubric v3 × pinned baseline snapshot + rule-3 mini-snapshot × real
  judge → agreement ≥ 90% over the union of labeled rows (projected 19/19 on the amended main
  set: pinning removes the plan-drift disagreements, control injection removes the
  by-absence one, the label amendment removes the multi-form one), every row scored, negative
  control `missed`, rule-3 rows credited/refused exactly per label. This certifies P1a
  without a full regen.

Fixture:

- BCIN-8337 phase-4a replay: every spine dimension resolves to enumerate/iterate/disposition;
  a synthetic plan with a bare-sampled dimension fails phase 6.

## 8. Acceptance

- All suites above green in `skills/qa-plan-orchestrator` and `skills/qa-browser-test`.
- Trust gate: `trusted: true` on the calibration replay (P1a certified).
- Refine failure paths proven by smoke output (P2 certified).
- **Operator-triggered** full acceptance re-run (not part of this change's CI): regenerate
  BCIN-8337 (`--confluence-url` page 6441893983, `STRATEGY_KNOWLEDGE_AUTO_PROMOTE=false`),
  re-score → expect `untrusted: false`, and recall judged by the two-part criterion
  (operator-approved 2026-07-12):
  - **PASS/FAIL is structural** — zero golden leaves whose dimension/value the spine surfaced
    may be judged `missed`, except rows carrying a justified disposition
    (`out-of-scope` / `deferred: below-budget`); residual spine-gap leaves (dimensions the
    spine never surfaced, e.g. the metric-data-type matrix) are reported as a **named list**,
    never blended into the pass criterion;
  - **the raw recall percentage is recorded alongside** for trend tracking across runs, with
    no threshold attached.
  Size ≤ 60,667 B baseline, dup < 5% unchanged; then the real `--refine` late-Figma leg after
  an authenticated capture → marker cleared, PROVISIONAL banner gone, zero
  `REFINE_DUPLICATE_CANDIDATES`.

## 9. Rollout order (each independently shippable)

1. **Refine UX gate** (§5) — small, self-contained, unblocks the pending acceptance leg.
2. **Rubric v3 + calibration pinning** (§3) — restores a certifiable recall number.
3. **`Iterates:` grammar chain** (§4) — parser → drafting mandate → validator.
4. **Docs + ADRs** — new ADR "refine mirrors the phase-0.5 UX gate; markers cleared only on
   evidence arrival"; new ADR "declared dimension iteration is credited coverage (grammar +
   validator + rubric)"; update `references/ux-evidence-preflight.md`, SKILL.md pre-flight
   section, CONTEXT.md glossary entries; then the operator-triggered acceptance re-run (§8).

## 10. Decisions concluded in this spec

All rows below were settled in the 2026-07-12 grilling session (operator-answered unless
marked codebase-resolved).

| Decision | Conclusion |
|---|---|
| Recall lane | Hybrid — declaration grammar + rubric credit; full per-value enumeration rejected (breaks size criterion), pure rubric-credit rejected (Applies-to carries no content dimensions) |
| Grammar | `- Iterates: <dimension-id> = <value>; <value>; …`, verbatim from spine `dimensions[]`, repeatable per scenario; kebab ids acceptable by `Applies to:` token precedent (codebase-resolved) |
| Path rule | Binding-constraint by **name-based, depth-agnostic** sibling repetition; identity stays path-qualified, matching loosens; the contradicting `multi-form` calibration label is amended covered→missed with a reconciliation clause |
| Calibration pinning | Snapshot = the plan the labels actually cite: pre-fix 76-scenario baseline (`BCIN-8337-prefix-baseline-20260712/`), copied into `goldens/` (codebase-resolved — the calibration note names it) |
| Calibration replay | Separate small judge invocation over ALL labeled rows including the negative control (the current recall manifest omits it — codebase-verified: 96 verdicts, no control row); labels never relabeled on regen |
| Rule-3 certification | Second hand-written mini plan-snapshot fixture with `Applies to:` + `Iterates:` lines, ~5 one-time labels; replay covers both snapshots |
| Enumerate-vs-iterate guard | Drafter judgment + one phase-5a reviewer rubric check line (challenge iterated dimensions whose spine rationale shows per-value behavioral differences) |
| Refine gate order | After parse-lint, before no-op gate; arrival check before probe (a capture made in the operator's own Chrome must satisfy the gate without a live CDP session) |
| Capture recognizer | New/changed `context/` basename matching `/figma/i`, excluding `figma_metadata_<KEY>.md` while it still contains the `DEFERRED EVIDENCE` marker; halt remediation text names the expected pattern so a misnamed capture is self-diagnosable |
| Probe-pass during refine | Capture actively: re-dispatch the phase-1 Figma evidence leg (feasible — pure prompt builder in `promptBuilders.mjs` + refine's existing agent plumbing); its failure is a halt, never a silent proceed |
| Refine halt semantics | Hard halt without capture/flag stands — it was the operator's originating instruction; not re-litigated |
| Exit codes | 3 = UX halt (parity with phase 0.5), 4 = parse-lint (existing) |
| Recall acceptance bar | Two-part: structural criterion (zero spine-surfaced misses modulo justified dispositions) decides PASS/FAIL; raw percentage recorded for trend, no threshold |
| Acceptance re-run | Operator-triggered, not CI |
| Spine-missing dimensions | Explicitly out of scope — §8.1 feedback loop owns them; the acceptance run doc must report residual spine-gap leaves as a named list |
