Verdict: PASS

Subagent: opus
Questions resolved: 10
Spec refined: docs/2026-07-12-oracle-recall-refine-gate/items/002-spec.md (2 inline strikethroughs + appended `## Resolved decisions`)

Docs touched (commit 0f1b300d — `grill(002): refine spec + sync docs`, not pushed):
- CONTEXT.md (blob fc318aed) — updated "Judge calibration set"; added subheading "### Golden-oracle
  calibration (rubric v3)" with Rubric v3, Mandatory-verdict rule, Binding-constraint ancestor-path
  rule, path_variant, Declaration-credit rule, Plan-snapshot pinning, Calibration replay, Injected
  negative control, Rule-3 certification fixture.
- docs/adr/0017-golden-oracle-calibration-pinned-to-frozen-plan-snapshot-separate-replay-judge.md
  (blob 33e37281) — NEW; three-of-three cleared.
- docs/2026-07-12-oracle-recall-refine-gate/items/002-spec.md (blob 00db97dc) — refined in place.

§10 contradiction surfaced: none. Origin §10 decisions (multi-form covered→missed amendment;
calibrate-once-against-a-pinned-snapshot; separate replay judge; injected negative control) were
treated as settled and not reopened. Every finding below is a precision fix or a code-verified
confirmation.

## Resolved decisions

### Q1 — AC 5 spot-check line number
- **A:** `RPT_AttrColSort_Multi` is on baseline **line 307**, not line 306 (line 306 is the scenario
  title). Strike the "line 306 contains" example; assert the cited **306-310 block**.
- **Rationale:** grepped the committed baseline — the id first appears on line 41 (fixture table) and
  line 307 (step). A literal "line 306 contains" test fails off-by-one; the `basis` block citation is
  sound.
- **Doc impact:** strikethrough on 002-spec.md AC 5.

### Q2 — Negative-control row index
- **A:** The injected negative control is the **19th/last** label (0-indexed row 18):
  `Marketing Analytics > Dashboard Widgets > unrelated marketing dashboard`.
- **Rationale:** the fixture is 18 real leaves + 1 control = 19 rows; "row 18" read 1-indexed points at
  the Workstation leaf.
- **Doc impact:** strikethrough on 002-spec.md Background.

### Q3 — Why the calibration `note` pointer is stale
- **A:** The `note` names `output/qa-plan-orchestrator/BCIN-8337/qa_plan_final.md` and calls it "the
  trimmed 76-scenario plan," but that path today holds the **regenerated 56-scenario / 49498 B** plan;
  the labels' true 76-scenario / 60667 B basis is `BCIN-8337-prefix-baseline-20260712/`. AC 6's repoint
  to `BCIN-8337.plan-snapshot.md` is substantive, not cosmetic.
- **Rationale:** `wc -c` + `<P#>` count on both paths confirmed the drift.
- **Doc impact:** none beyond AC 6; recorded in ADR 0017 consequences.

### Q4 — Which v2-pinning tests must move to v3
- **A:** Exactly two — `goldenOracle.wiring.test.mjs` (derives version from the real rubric via
  `scoreGoldenOracle`; cross-checks the real fixture) and `goldenOracle.calibration.test.mjs` (reads the
  real fixture). `goldenOracle.recall.test.mjs` and `goldenOracle.test.mjs` self-seed `'v2'` and stay
  green at v3.
- **Rationale:** read the test bodies — recall/test `'v2'` occurrences pass `rubricVersion: 'v2'`
  explicitly to `buildRecallManifest` or assert carry-through of a fabricated judge result; they never
  touch the rubric file.
- **Doc impact:** confirms Background lines 51-54; no change.

### Q5 — Calibration tests need more than a version+count bump
- **A:** Because `untrusted` now sources from the separate Calibration replay (not `parsed.perLeaf`), the
  existing negative-control/wiring tests must exercise the new replay path — which AC 11 already mandates
  ("perfect main-recall result + failing replay ⇒ untrusted: true"). AC 11 is authoritative over the
  Open-questions "v2→v3 / 14→15" summary.
- **Rationale:** the Open-questions line reads like a literal-bump task; AC 11 is the real contract.
- **Doc impact:** clarified in 002-spec.md Resolved decisions #5.

### Q6 — Discriminative-power arithmetic
- **A:** Fixture is 5 covered / 14 missed of 19; the `multi-form` flip yields **4 covered / 15 missed**;
  always-`missed` scores **15/19 ≈ 0.789 < 0.9**; the test count moves 14→15.
- **Rationale:** counted labels in the committed fixture; matches AC 7 and AC 8.
- **Doc impact:** none.

### Q7 — Is `multi-form` the only label change?
- **A:** Yes — settled by origin §10 "Path rule," operator-approved. `leaf` string unchanged; other 18
  human labels stand; reconciliation clause appended to its `basis`.
- **Rationale:** name-based depth-agnostic binding-constraint credit would double-count single-axis
  coverage of the new-axis capability under test. Not reopened.
- **Doc impact:** none.

### Q8 — Where do rule-3 labels live, and is it generic?
- **A:** A separate feature-agnostic `goldens/rubric-rule3.plan-snapshot.md` + `.calibration.json`,
  loaded as a **rubric-level constant** (not by `featureId`). Replay agreement is the **union** over both
  snapshots; union leaf keys globally unique by fixture authorship, asserted by a test.
- **Rationale:** the pinned baseline predates the declaration grammar (zero `Applies to:`/`Iterates:`);
  embedding under BCIN-8337 would violate the no-hard-coding constraint.
- **Doc impact:** CONTEXT.md "Rule-3 certification fixture" added.

### Q9 — Does this warrant an ADR?
- **A:** Yes — three-of-three clears. Hard-to-reverse (committed snapshot fixtures + `plan_snapshot`
  schema field + union-agreement in score history/tests), surprising (calibration judged against a plan
  that is *not* the one scored, plus a deliberately fictional leaf), real trade-off (calibrate-once vs
  re-label-on-regen; separate replay vs reusing main-recall verdicts).
- **Rationale:** applied the bar honestly against the ADR format's three tests.
- **Doc impact:** ADR 0017 created.

### Q10 — Is AC 14 the full acceptance re-run?
- **A:** No. AC 14 is the P1a live-but-cheap certification (`trusted: true` over rubric v3 × the two
  pinned snapshots, no regen). The operator-triggered full regen (origin §8 tail) is an explicit non-goal
  of this item.
- **Rationale:** cross-read origin §7/§8 and the spec non-goals; no conflict.
- **Doc impact:** none.
