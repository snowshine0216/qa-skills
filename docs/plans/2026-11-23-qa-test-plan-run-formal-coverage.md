# Plan: behavior models and property exploration for qa-test-plan / qa-test-run

Status: accepted 2026-11-23 with the recommended D1–D4. Phase 0 done. D5 and D6 accepted 2026-11-24. Phase 1B done
(B4 passed 2 of 3); D6 measured (lane stays parked). **D7 accepted 2026-11-24 (ADR 0058). Next: Phase 1R, starting with R1.**
Results: [2026-11-23-formal-coverage-phase0/results.md](2026-11-23-formal-coverage-phase0/results.md).
Scope: `skills/qa-test-plan`, `skills/qa-test-run`, and a small, tested change to `lib/qa-plans`.
`SPEC.md` and `tasks/` belong to the in-flight defect-verify work, so this plan lives here.

## Goal in two lines

Make coverage something a tool can check, not only something the plan author judges. Add an optional,
source-cited **behavior model** of the feature (TLA+). It finds requirement gaps and gives a list of
transitions that every plan must cover. Add an optional **property lane** in the run (Bombadil) that
explores the real UI against the same rules.

## What we found

### Where coverage comes from today

- `qa-test-plan` is a doc-only skill. Coverage comes from the author's judgment, guided by
  `references/coverage.md` (axes, lenses, the mode-state bank, prior session state). The scripts check
  structure only: briefing references, freeze, and case ids. Nothing checks that the plan covers a
  feature's **interactions**.
- The escape that shaped the current guidance (BCFR-6858) was a state combination: *unsaved executed
  template change → derived element*. Fixed cases never reach that kind of state, and it is what model
  checking and property exploration are good at finding.
- `qa-test-run` runs the plan's written steps (playwright-cli), with a 2-of-3 replay gate for failures.
  No lane explores beyond those steps.
- History to respect: a heavy, deterministic coverage machine (spine, ledger, validators, flags) was
  built in qpo and retired in ADR 0051. ADR 0013 rejects pairwise and cross-product expansion. ADR
  0041 sets no numeric targets until a baseline exists. **Everything below is optional, triggered by
  the feature's shape, and small.**

### pstack (backnotprop/pstack, a mirror of cursor/plugins/pstack)

| pstack piece | What it does | What we take |
|---|---|---|
| `create-formal-verification-skill` | Picks the costliest promise, lets the question choose the tool (TLA+ for ordering/state; code verifiers for per-input; proof only when a bound is not enough). Rules: *true to the source, able to fail, findings stay findings, honest about scope, cheap to rerun, sync commit*. | The rules, applied to a **requirements model**: every action cites an AC, Figma frame or defect. A model is shown failing on a broken variant before anyone trusts it. A gap stays an open question; we never weaken the model to make it pass. |
| `maintain-formal-verification-skill` | Detects drift between the verification and its source. Outcomes: in sync / updated / bug / blocked. | On resume, re-read the cited sources. Jira or design changed after the model's recorded source revision → the model is stale and must be updated before the plan advances. |
| `statechart` | Runs TLC on a TLA+ spec. Draws a readable Mermaid statechart (~20 arrows). Reports the shortest path to each state that breaks a rule. | The engine. Used **as an installed skill, by name**; not vendored (its own rule). Its Mermaid output is what our coverage check reads. |
| `create-verification-skill` | Feature map: per feature, how to reach it, how to drive it, the end state that proves it, gotchas. | Already covered by `strategy-test` topics; no change. |
| `interrogate`, `blast-radius` | Adversarial multi-model review that keeps only proven findings; what else a change can break. | Optional later lenses (Phase 4). Not core. |

pstack itself says "the best spec is code" and verifies code it owns. **We do not own the product code**, so a
model here checks the *requirements and the plan*, not the product. Only running the product (cases or the
property lane) checks the product. The skill text must say this plainly.

### Fit of each technique

| Technique | Fit | Why |
|---|---|---|
| **TLA+ (TLC via /statechart)** | **High, at plan time**, for stateful features | Small models of modes, toggles, dirty/saved/executed, undo/redo, navigation. TLC finds deadlocks (an undefined next step = a missing requirement) and broken rules (contradictory ACs). The chart's arrows become a **checkable transition-coverage list**. Shortest paths become step skeletons for cases. |
| **Bombadil (property-based UI exploration)** | **High, at run time**, for Library web surfaces | Random, guided exploration of the real UI against `always` / `eventually` rules. The defaults catch uncaught exceptions, console errors and HTTP 4xx/5xx: the *setup-error* class that BCIN-152 routed around. Traces reproduce and **shrink**, which matches our replay gate. Not for Workstation native, iOS or Android. |
| **Lean 4** | **Low, so rejected for now** | Lean proves theorems about functions written in Lean. Our product is black-box Java/C++/JS. TLC's bound covers our UI models, and a JS reference oracle with property tests covers numeric rules more cheaply. Revisit only if a feature's oracle is a math rule that must hold at every size (e.g. a ranking/percentile contract), and record that in an ADR. |
| **fast-check (JS PBT)** | Medium, for our own tooling | Round-trip and invariant tests for `lib/qa-plans` parsers and the case-id rules. This makes the tools sturdier but does not add QA coverage. Optional side slice. |

### Bombadil spike (run today, evidence)

Bombadil v0.8.0 aarch64-darwin binary, run in the scratchpad (no install) against the repo's
`skills/qa-test-run/scripts/test/live/fixtures/` counter page, with the defaults plus two rules:

- `countIsNonNegativeInteger` (true rule): never violated. The defaults (exceptions, console, HTTP) were never violated either.
- `countStaysBelowThree` (deliberately false): found in **1.1 s, 33 actions**, exit code 2.
- `bombadil browser shrink`: **33 → 3 actions** ("Increase" ×3). Calibration reproduced it 3/3, the shrunk trace 2/2. Took 28 runs in 22 s.
- `--reproduce` of the shrunk trace: exit 2, the same violation.
- CLI facts that matter here: `--allow-url` (exploration boundary), `--header` / `--cookie` (auth),
  `--time-limit`, `--exit-on-violation`, `--coverage-symbols` (JS block coverage of the app),
  `--chrome-variant headless-shell` (up to 4× faster), `registerCustomAction` (login forms),
  generator `filter`/`when` (blocking destructive clicks). Exit codes: 0 ok / 1 error / 2 violation.

TLA+ was **not** spiked: this machine has no Java runtime (`/usr/bin/java` is the macOS stub). `statechart`
installs TLC and Java through mise on first run; mise is not installed either (D1).

## Design

### One artifact: the behavior model (plan folder, optional)

```text
output/qa-test-plan/<KEY>/
  test-plan.md            # Coverage gets one row: "Behavior model → model/coverage.md"
  briefing.md             # embeds model/chart.mmd with TC ids on the arrows
  model/
    Feature.tla, Feature.cfg   # actions cite sources in comments; INVARIANT INV_n per rule
    view.ts                    # statechart view: the reader's state and step labels
    chart.mmd, report.md       # statechart output, kept as-is
    coverage.md                # arrow → TC table, INV_n → TC table, dispositions, source revisions
```

- **Trigger.** Model only when the feature has two or more interacting modes or states: two or more
  rows of the conditional mode-state bank fire, or the ACs describe a state machine. Otherwise write one
  line: "No behavior model: <reason>". The model is never required for stateless features.
- **Sources.** Every action and invariant cites an AC, Figma frame, Jira comment, or linked defect. An
  uncited element is an *Inference* and goes in Open questions.
- **Results map onto existing plan structure.** A deadlock or an unreachable state becomes an Open
  question, or an *Align with developers* row for questions only a developer can answer. A broken rule
  that follows from the ACs becomes a requirement conflict in the alignment table. We never weaken the
  model.
- **Coverage contract (deterministic).** Every arrow in `chart.mmd` and every `INV_n` maps to at least
  one existing TC, or carries a disposition (`out-of-scope: …`, `question: Qn`). Arrows are bounded by
  statechart's ~20-arrow rule, so this is **per-transition**, never pairwise (ADR 0013 holds).
- **Able to fail.** Before handoff, break the model once (remove one guard) and show that TLC or the
  coverage check catches it. Record the break in `report.md`.
- **One rule set, two languages.** The `INV_n` names are reused as Bombadil export names, so a grep
  check can find a rule that exists in one language but not the other.

### The property lane (run folder, optional)

```text
output/qa-test-run/<KEY>/runs/<RUN_ID>/audit/explore/
  spec.ts            # exports INV_n properties + mstr defaults + filtered generators
  trace-<n>.bin      # raw traces; shrunk-<n>.bin for each violation
  summary.json       # duration, actions, violations, coverage blocks (informational)
```

- Runs **after** the shared fixtures exist, on a **copied** fixture, as a gated non-bypass lane
  account. The existing account gate covers this. It stays inside `--allow-url` for the one
  dashboard/report, and generator filters block delete / share / save-over / admin actions.
- A violation goes through the steps we already use: shrink → reproduce 2/3 → the coordinator writes
  the reader report from the **shrunk** trace in plain steps → replay by hand in a fresh session →
  candidate. Bombadil never writes findings directly.
- A shared `mstr` property library: error overlay or `iServerCode` visible, spinner eventually gone,
  no 5xx on `/api/`, no blank grid after render. Each rule is written once and reused.
- **Credentials (hard rule).** Never pass a token in `--header`/`--cookie` on argv; argv is visible in
  the process list, the same rule as for webhook URLs. Phase 0 must confirm whether traces record
  custom-action arguments. Until it does, login goes through a 0600 JSON imported by the spec and
  deleted after the run, and the trace is checked for the password before it is kept as evidence.

## Owner decisions (D1–D4 accepted 2026-11-23: mise, tec-l-1183620 copied report, BCIN-152, stateful only)

- **D1 Tooling.** Install a JDK (`brew install openjdk`, or mise, which statechart uses) and pstack's
  `statechart` skill (`npx skills add backnotprop/pstack`, statechart only). *Recommend: yes, mise,
  so it matches statechart's own install.*
- **D2 Live target for the Bombadil spike.** Which environment, which Library dashboard to copy, and
  which lane account. Is random exploration allowed there? *Recommend: the plan env of a closed
  feature, on a copied dashboard.*
- **D3 Backtest feature.** BCIN-152 → BCFR-6858 is the obvious backtest (a known escape in a state
  combination). Add one or two more from the benchmark if you have them.
- **D4 Trigger.** Model only stateful features (recommended), or every feature.

## Decisions after Phase 0

- **D5 Behavior models.** *(Accepted 2026-11-24, see below.)* T0.1 met its kill criterion. *Recommend: accept ADR 0056 (not adopted). Any later attempt
  starts with a shared base model of the report working instance and a blind backtest on a different escape.*
- **D6 Property lane.** *(Accepted 2026-11-24, see below.)* T0.2 passed its written criteria, but with no reproducible finding, and Phase 2's design
  depended on the model invariants that D5 stops. *Recommend: accept ADR 0057 (pending); run the Phase 0 spec
  unattended on two or three more surfaces or builds before building T2.x.* The unreproduced drag-drop lead can
  be shared with developers as a lead, not a defect, if you want.

### Owner decisions, 2026-11-24

- **D5 accepted, amended.** ADR 0056 is Accepted: no step in `qa-test-plan` that models from feature sources alone.
  Its "Revisit when" is now planned work: Phase 1B builds the shared base model and runs the blind backtest.
  Adoption is decided at B5, by a new ADR that would supersede 0056.
- **D6 accepted, with measurement.** ADR 0057 is Accepted. Run the Phase 0 spec on two or three more Library
  *report* surfaces (M1–M3), so the runs exercise the same working instance the base model describes.
- **Drag-drop lead stays a lead.** It is not sent to developers. It is recorded in the results only.
- **Owner goal:** set up the base model and then use it efficiently. Feature models extend it and add only
  their own actions; the coverage check lists only the base × feature arrows.

## Tasks (thin slices; each ends verified)

### Phase 0: prove it on real history, with kill criteria (no skill changes)

- [x] **T0.1 TLA+ backtest on BCIN-152.** *Result: kill criterion met; the model has no template-edit action (see results).* From the BCIN-152 plan's own sources only, write the model
  (instance: saved / edited / executed; derived-element create). Run statechart.
  *Accept:* the chart contains the *edited → executed → create DE* arrow, and the original BCIN-152
  case list covers none of its arrows. *Verify:* the statechart report and the arrow → case table are
  attached to this plan. *Kill:* if a model built from the sources alone cannot reach that state, stop
  Phase 1 and record why.
- [x] **T0.2 Bombadil on Library (D2).** *Result: mechanics pass, one user-visible lead failed the replay gate (see results).* Use the spec from the spike plus the `mstr` rules; 10 min
  headless-shell on a copied dashboard. *Accept:* the run stays within the boundary and does nothing
  destructive (inventory diff before/after). Each violation is triaged as real, noise, or tool. The
  credentials question is answered (is the password in the trace or not). *Kill:* more than half the
  violations are noise after one round of filters, or the run escapes the boundary.
- [x] **T0.3 ADR draft** *(ADR 0056, 0057, both Proposed)* (0056 behavior model, 0057 property lane), written from T0.1–T0.2 results, with
  Lean recorded as rejected along with its revisit trigger.

### Phase 1: qa-test-plan gets an optional behavior model: STOPPED by T0.1; rebuilt on the base model only if B5 passes

- [ ] **T1.1 `check-model-coverage.mjs <feature-dir>`** (TDD). Pure: parse `chart.mmd` arrows plus
  `coverage.md` tables, then return problems: an arrow with no case, an unknown TC, an `INV_n` with no
  case, a TC id that a freeze retired. The I/O stays in the entry script.
  *Verify:* `npx vitest run skills/qa-test-plan/scripts/test/model`, plus a subprocess smoke test on a fixture folder.
- [ ] **T1.2 `references/behavior-model.md`**: the trigger, sourcing, small constants, how each TLC
  result maps to questions and alignment rows, the able-to-fail step, the drift check on resume, and
  the scope statement ("models the requirements, not the product"). Refers to `statechart` by name.
- [ ] **T1.3 SKILL.md and templates**: one skeleton step (after step 4, before the draft); one line in
  the Coverage row; the briefing embeds the chart. Skeleton readiness requires the check to pass when
  `model/` exists. The line budget stays as it is, because the tables live in `model/coverage.md`.
  *Verify:* `check-briefing` and the shared reader accept a fixture plan that has a model; the
  `skillBudget` test is green.
- [ ] **T1.4 Freeze** records model file hashes in `draft.frozen.json`, so an eval can compare the AI
  model with the owner-edited model (TDD on `freezeDraft`).
- [ ] **T1.5 Detailed stage**: model-derived cases take their `Pre:` and steps from statechart's
  shortest paths. Doc-only change; checked by running it on the T0.1 feature.

### Phase 1B: shared base model of the report working instance (D5, active)

Work folder: `docs/plans/2026-11-24-formal-coverage-base-model/`. The model moves to
`skills/qa-test-plan/references/models/` only if B5 adopts it. Sealed and raw material goes to the main checkout's
gitignored `output/qa-formal-spike/`.

- [x] **B0 Seal the held-out escapes.** *Done 2026-11-24: 3 candidates sealed, SHA-256
  `abf220e03b871daa3131774d40ab1b5a73cb4f4a7321c886a8feeaa89e63557f` (file not opened by the coordinator). The selector
  reports that only candidate 1 is high confidence: candidates 2 and 3 meet criterion 2 only narrowly, and candidate 3's
  pre-escape sources are thin. It also recorded a stronger alternate from candidate 1's feature. Rule fixed before any
  result: the pass threshold stays at 2 of 3; the alternate is checked against candidate 1's feature module as a bonus
  and does not count toward the threshold.* A subagent finds two or three past escaped defects whose path runs through
  working-instance state (template edit, execute, pause/resume, undo/redo, save, re-prompt, close, mode switch).
  Each must have a feature ticket with sources that predate the escape. BCIN-152 and BCFR-6858 are excluded. It writes
  them to `output/qa-formal-spike/sealed/escapes.json` and reports only the count and a SHA-256.
  *Accept:* the file exists, its hash is recorded here, and no key from it appears in this repo or in the
  coordinator's context. *Why:* the base author must not know the test, or the backtest is not fair.
- [x] **B1 Base sources.** *Done: [sources.md](2026-11-24-formal-coverage-base-model/sources.md) (76 rows, no defect-derived sources) and 15 live probes ([probes.md](2026-11-24-formal-coverage-base-model/probes.md)). Two behaviors stay open as CONSTANTS.* `sources.md`: each working-instance behavior with a citation (product docs,
  `strategy-test` topics, or a live observation on `tec-l-1183620` recorded with its build). Behavior nobody wrote
  down is probed live on the spike copy. An uncited behavior is an *Inference* and goes to Open questions.
  *Accept:* every action and invariant in B2 traces to a row here.
- [x] **B2 `ReportWorkingInstance.tla`.** *Done: [model/](2026-11-24-formal-coverage-base-model/model/). 13,218 states (non-prompted) and 20,899 (prompted), no deadlock. INV_LIVE and INV_CONSUME hold. INV_ASK breaks (Resume alone asks to save, P6) and INV_NOLOSS breaks (browser Back or reload drops edits silently, P20); both are observed product behavior and go to Open questions. The chart (VIEW config) has 8 states and 28 arrows. The able-to-fail variant is caught (INV_LIVE). Feature contract: [model/README.md](2026-11-24-formal-coverage-base-model/model/README.md).* Variables: mode, unsaved template change, data stale since last
  execute, saved revision, bounded undo depth, open/closed. Actions: edit template, execute, pause/resume,
  undo/redo, save/save as, re-prompt, switch mode, close. Small constants.
  *Accept:* TLC passes with no deadlock; the statechart view has about 20 arrows or fewer; a broken variant (one
  guard removed) is caught and recorded in `report.md`.
- [x] **B3 Sanity check (not proof).** *Done: [b3-bcin-152/](2026-11-24-formal-coverage-base-model/b3-bcin-152/). The exact path (Edit → template change, executed → create DE → OK) is reachable in 5 steps, and its arrow has no r1 case. The feature module is 40 lines and adds no template, save, undo or close logic.* Re-model BCIN-152 as a feature module that `EXTENDS` the base.
  *Accept:* the *unsaved template edit → execute → create DE* path is reachable and appears in the base × feature
  arrow list with no r1 case.
- [x] **B4 Blind backtest.** *Done: **PASS 2 of 3** (plus the bonus alternate); contamination audit clean. Reachability, not detection: no blind rule broke on its own escape path. Candidate 1 failed on a base gap (no template objects or source binding). See [b4-results.md](2026-11-24-formal-coverage-base-model/b4-results.md).* First, a fresh subagent with the sealed file audits B1–B2 for contamination (any
  citation of a sealed key, its feature ticket, or its fix). Then, per sealed escape, a blind subagent gets the base
  model plus only that feature's pre-escape sources and writes the feature module.
  *Pass:* the composed model reaches the escape path for at least two escapes (a majority when three are sealed).
- [x] **B5 Decide.** *Done: [ADR 0058](../adr/0058-report-working-instance-base-model.md) written; owner accepted it (D7, 2026-11-24). ADR 0056 is superseded.* Pass: a new ADR supersedes 0056, and Phase 1 (T1.1–T1.5) is rebuilt around the base
  (feature module template, base × feature coverage check, drift check per release). Fail: record why and stop.

### Phase 1R: rebuilt Phase 1 on the base (D7 accepted 2026-11-24; active)

Each slice is TDD where code is involved and ends verified. T1.x below is superseded by this list.

- [x] **R1 Base contract fixes** *Done 2026-11-24: [r1-results.md](2026-11-24-formal-coverage-base-model/r1-results.md). Base behavior unchanged (pre-R1 projection reaches exactly 13,218 / 20,899 states), able-to-fail caught, B3 unchanged; c1–c3 ported with no contract deviations; BCFR-6266 reached in 5 steps. A fresh-context review found four base contract defects; all fixed and rerun.* (from B4): a feature veto on base actions (`ext.deny`); template objects, a create-from-template open and a `source` binding separate from `obj`; hooks for prompt answers and Save / Save As options; a build stamp in the module header. *Verify:* B3, c1, c2 and c3 rerun on the new base with no contract deviations, and c1's escape becomes reachable. Base rules unchanged, able-to-fail still caught.
- [x] **R2 Move the base** *Done 2026-11-24: [skills/qa-test-plan/references/models/](../../skills/qa-test-plan/references/models/README.md) with `probes.md` (rerun list) and a stub at the old `model/` path. `RUN_TLC=1 bash tests/qa_test_plan_run_feature.sh` 16/16 (B3 from the new path); base rerun unchanged.* to `skills/qa-test-plan/references/models/` with `run-feature.sh`, the README contract and the probe list. *Verify:* `run-feature.sh` runs B3 from the new path.
- [x] **R3 `check-model-coverage.mjs <feature-dir>`** *Done 2026-11-24: `scripts/check-model-coverage.mjs` + `lib/model/` (pure) + `references/models/dump-graph.sh`. Reads the full TLC graph (cfg copy without rules), projects states as statechart does (0 differences on all 44,002 B3 states), lists arrows (`--list`) and diffs `model/coverage.md`. B3: 51 arrows, fixture `b3-bcin-152/coverage.md` passes; c1 port (about 1.1M states): 199 arrows in about 1 minute, 4.5 GB peak. Tests: `npx vitest run skills/qa-test-plan/scripts/test/model skills/qa-test-plan/scripts/test/check-model-coverage.test.mjs` (30), `bash tests/qa_test_plan_dump_graph.sh` (26 with RUN_TLC=1). A fresh-context review found 4 issues; fixed test-first.* (TDD, was T1.1): read the TLC state graph (`-dump dot`) through the feature view, list the base × feature arrows, and diff them with `model/coverage.md` (arrow → TC or disposition). Pure parse and diff, I/O at the edge. *Verify:* `npx vitest run skills/qa-test-plan/scripts/test/model` and a subprocess smoke test on the B3 folder.
- [x] **R4 `references/behavior-model.md`** *Done 2026-11-24: [behavior-model.md](../../skills/qa-test-plan/references/behavior-model.md) (90 lines; SKILL.md and the models README point to it). Also: `run-feature.sh` and `dump-graph.sh` write to the primary checkout's `output/qa-test-plan/models/<module>/<UTC stamp>-<cfg>/` when no out dir is given (owner request), and `run-feature.sh` runs the base alone.* (was T1.2): the trigger, writing a feature module on the base, how TLC results map to questions and alignment rows, able-to-fail, the drift check (rerun base probes when the build changes), and the scope statement.
- [x] **R5 SKILL.md, templates and freeze** *Done 2026-11-24: skeleton step 6 (behavior model, optional), one Coverage row linking `model/coverage.md` in the plan template, a "State combinations (behavior model)" briefing section that embeds the arrow table, and `check-briefing.mjs` checks it against `model/coverage.md` (`lib/briefing/modelTable.mjs`, pure). `freeze-draft.mjs` records `model` (sha256 of the `model/` files and of the base files) in `draft.frozen.json`. Fixture: `scripts/test/contract/fixtures/with-model/`. The skillBudget test was red on `main` after PR #1259 (7 support links); SKILL.md now links 6 and the test pins them. `npx vitest run skills/qa-test-plan lib/qa-plans` 653/653. A fresh-context review found no blocker; its findings (guide freeze order, a leftover model Coverage row, no `model` key in older freezes, repeated briefing arrows) are fixed test-first.* (was T1.3–T1.4): one skeleton step, one Coverage row, the briefing embeds the base × feature arrow table, and freeze records model hashes. *Verify:* `check-briefing` accepts a fixture plan with a model; the skillBudget test is green.
- [ ] **R6 First live use** on the next stateful report feature, with owner review minutes and tokens recorded (feeds Phase 3).

### Phase 2: qa-test-run gets an optional property lane: ON HOLD (D6 measured; lane parked)

D6 measurement (ADR 0057), using the Phase 0 spec and `cdp-login.mjs` unchanged except for the target:

- [x] **M1–M3** *Done: [measure/results.md](2026-11-24-formal-coverage-base-model/measure/results.md). M1 (prompted) was not explorable after one fix round. M2 and M3 produced one recurring lead (Drill Map Editor Browse, react-dnd invariant). Replay gate 0/3.* One 10-minute unattended run per surface, on two or three Tutorial reports other than
  `RPT_ProductSalesReport`, each copied into `QA_LANE_1`'s My Reports. *Accept per run:* the boundary held, the
  inventory diff is clean, a password scan finds 0 hits, and every violation is triaged as real, noise, or tool.
  Any user-visible violation goes through the 2-of-3 human-paced replay gate.
- [x] **M4 Decide.** *No finding passed the gate: the lane stays parked under ADR 0057.* At least one finding passes the gate: plan T2.1–T2.5, seeding properties from the base model's
  invariants. Otherwise ADR 0057 keeps the lane parked, with the measurement recorded.


- [ ] **T2.1 `scripts/lib/explore/`** (TDD). Pure argv builder (refuses token-bearing args), pure
  `bombadil trace --json` → violation-summary parser, and a thin runner at the edge.
  *Verify:* unit tests plus a subprocess smoke test against the counter fixture, skipped when the binary is absent.
- [ ] **T2.2 `property-lib/mstr.ts`**: the shared Library extractors and rules, each shown failing on a
  crafted fixture page (able to fail).
- [ ] **T2.3 `references/property-lane.md`** and SKILL.md step: when to run it, the safety rules,
  credentials, violation → shrink → replay gate → finding, and evidence paths.
- [ ] **T2.4 Results and validation**: an Exploration block in `results-template.md`;
  `lib/qa-plans` `parseRun`/`validate-run` accept it (tests in `lib/qa-plans/tests`). Coverage blocks
  are shown as informational, with no target (ADR 0041).
- [ ] **T2.5 INV parity check**: every `INV_n` in `model/coverage.md` is either exported by `spec.ts`
  or marked `not observable in UI: …`.

### Phase 3: measure, then decide

- [ ] **T3.1** Run both on the D3 features. Record: escapes caught (model gap vs property lane), new
  open questions or alignment rows, owner review minutes, tokens and wall time per stage (run-trace).
  Write the baseline only; no targets.
- [ ] **T3.2** Accept or revise ADRs 0056/0057: keep it optional, make it the default for stateful
  features, or remove it.

### Phase 4: optional lenses (separate approval)

- Adversarial gap review of the skeleton (interrogate-style): a fresh-context reviewer proposes
  missing behaviors, and the plan keeps only the ones grounded in a source.
- Blast radius from linked PR diffs → regression rows (`skills/github`).
- fast-check round-trip tests for the `lib/qa-plans` parsers.

## Out of scope

Lean; product-code verification; automatically running TLA+ traces against the UI (conformance testing);
Bombadil for native Workstation and mobile; any change to `qa-wdio-*`.

## Risks

| Risk | Mitigation |
|---|---|
| The model is invented, not sourced (looks rigorous, but is fiction) | Every action and rule is cited; uncited → Open question; owner reviews the chart in the briefing |
| The skill grows back into qpo | Optional, triggered, one script per skill, no new agents; Phase 3 can remove it |
| Bombadil does destructive or flaky things on a shared environment | Copied fixture, gated account, `--allow-url`, filtered generators, inventory diff, time limit |
| Credentials leak into argv or traces | argv builder refuses tokens; T0.2 checks traces; 0600 JSON deleted after the run |
| The model and the Bombadil rules drift apart | Shared `INV_n` names plus the T2.5 check |
| Java/TLC setup friction for the owner | statechart installs through mise; documented once in the reference |
