# Golden-oracle calibration pinned to a frozen plan-snapshot + separate replay judge over all labeled rows incl. negative control

The golden-oracle trust gate (`skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/goldenOracle.mjs`
`scoreGoldenOracle`) stops deriving `untrusted` from the main-recall verdicts and instead runs a
**separate, small [[Calibration replay]] judge invocation** against a **frozen plan-snapshot** — the exact
plan the human labels were made against, committed as a `goldens/<KEY>.plan-snapshot.md` fixture (for
BCIN-8337, the pre-fix 76-scenario baseline, byte-identical to
`output/qa-plan-orchestrator/BCIN-8337-prefix-baseline-20260712/qa_plan_final.md`, 60667 B). The replay
judges ALL labeled rows — including the fictional [[Injected negative control]] the recall manifest never
showed the judge — over the pinned snapshot(s), and `untrusted` is computed from agreement
(`judgeAgreement`, `AGREEMENT_THRESHOLD = 0.9`) over the union of returned verdicts vs the union of labels.
This closes P1a of the
`2026-07-12-golden-oracle-recall-credit-and-refine-ux-gate-design.md` design (§3, §10 "Calibration
pinning" / "Calibration replay" / "Rule-3 certification" / "Path rule").

## Why pin the calibration to a frozen snapshot (not the current plan)

The v2 gate replayed the calibration labels against whatever plan the run had just generated: `scoreGoldenOracle`
computed `calibration = judgeAgreement(parsed.perLeaf, calibrationSet.labels)` from the SAME main-recall
verdicts, looked up by leaf. But the labels are hand-checked against a *specific* plan (every `basis` field
cites its line numbers). When the plan is regenerated, the plan drifts out from under the labels, so a
verdict that disagrees with a label may mean *the judge is wrong* OR *the plan changed* — the gate conflated
judge quality with plan drift. Live consequence: the acceptance run scored 68.4% agreement and flagged
`untrusted` partly because the replay judged the regenerated 56-scenario plan while the labels cited the
76-scenario baseline. Freezing the snapshot removes plan drift as a variable entirely: regenerating a plan
can no longer rot the calibration set, and the gate measures only the thing it exists to measure — whether
the judge, applying this rubric, agrees with a human on a fixed plan.

## Why a separate replay invocation (not a reuse of the main-recall verdicts)

Two of the three calibration defects were harness-construction gaps, not judge disobedience, and both are
only fixable by giving the replay its own manifest:

- **The negative control was never sent to the judge.** The recall manifest embeds only the 96 real golden
  leaves × the current plan, so the fictional `Marketing Analytics` control registered as
  disagreement-by-absence. Injecting it into the recall manifest is wrong — that manifest must target the
  current plan with real leaves only. The control's job (catch a judge that hallucinates coverage of a
  non-existent leaf) only makes sense against the pinned snapshot, so it is injected there.
- **The rule-3 declaration-credit rule cannot be exercised by the BCIN-8337 baseline**, which predates the
  declaration grammar (zero `Applies to:`/`Iterates:` lines). A second, feature-agnostic
  [[Rule-3 certification fixture]] mini-snapshot certifies that rule, loaded as a rubric-level constant (NOT
  by `featureId`, per the GENERIC constraint).

So the replay is one manifest with a `requests[]` array — one request per pinned snapshot, each pairing a
snapshot with its own leaf subset and its own `output_file` — and agreement is computed over the union of the
results. This is a small symmetric extension of the existing `buildRecallManifest` `requests[]` shape, not a
new dispatch pattern. The main recall manifest is unchanged: it still targets the CURRENT plan with the 96
real leaves only.

## Why re-label-on-regen was rejected (the real trade-off)

The obvious alternative to pinning is to re-label the calibration set against each regenerated plan so the
labels always track the current plan. It was rejected: it destroys the "calibrate the judge once, not every
golden" economics that the whole raw-xmind/no-per-fixture-annotation design rests on, and it re-introduces
the drift conflation (labels chasing a moving plan can never isolate judge quality). Pinning keeps labels as
durable human ground truth. The single exception is operator-approved and documented: the
`Sort Rows > objects type > attribute > multi-form` row flips `covered → missed` with a reconciliation
clause, because rubric rule 2 (binding-constraint by name-based, depth-agnostic sibling repetition) would
otherwise double-count single-axis coverage of exactly the new-axis capability under test.

## Consequences

- **Calibration labels no longer describe the current plan — and that is intended.** A future reader will see
  labels judged against a *stale* 76-scenario snapshot while the run scores a different plan, and a
  deliberately fictional `Marketing Analytics` leaf with no counterpart in the golden xmind. Both are correct:
  the snapshot is frozen on purpose and the control is a hallucination trap. This is the surprise this ADR
  exists to explain.
- **A new schema field crosses the fixture boundary.** `goldens/<KEY>.calibration.json` gains
  `"plan_snapshot": "<KEY>.plan-snapshot.md"` and the stale `note` pointer (which named the now-regenerated
  `output/qa-plan-orchestrator/BCIN-8337/qa_plan_final.md` — today a 56-scenario / 49498 B plan, not the
  76-scenario baseline its "76-scenario" descriptor claims) is repointed to the committed snapshot.
- **Union leaf keys must be globally unique** across the BCIN-8337 set and the rule-3 set so the
  `judgeAgreement` `Map` keyed by leaf never collides — guaranteed by fixture authorship, asserted by a test.
- **Unscored calibration rows still count as disagreement** (`Map.get(leaf) !== label`): a judge that skips a
  labeled row is untrustworthy. Rubric v3 rule 1 (mandatory verdict) plus control injection are what make a
  compliant judge score every row.
- **Score history is not comparable across the v2→v3 boundary.** The rubric version bump and the label
  amendment shift the discriminative skew from 5-covered/14-missed to 4-covered/15-missed (an always-`missed`
  judge now scores 15/19 ≈ 0.789, still below 0.9), so v2 and v3 agreement numbers are not directly
  comparable — every score record already carries `rubric_version` to enforce this.
- **No BCIN-8337 hard-coding in code.** The replay is keyed to calibration sets that declare a `plan_snapshot`
  and to the rubric's rule-3 certification fixture — never to the string `BCIN-8337`, which stays a
  calibration/acceptance fixture only.

Full design: `docs/superpowers/specs/2026-07-12-golden-oracle-recall-credit-and-refine-ux-gate-design.md` §3, §7, §8, §10;
item spec: `docs/2026-07-12-oracle-recall-refine-gate/items/002-spec.md`;
glossary: `CONTEXT.md` — "Judge calibration set", "Rubric v3", "Plan-snapshot pinning", "Calibration replay", "Injected negative control", "Rule-3 certification fixture", "path_variant".
