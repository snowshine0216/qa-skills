Verdict: PASS

Subagent: sonnet
Plan checklist items: 35
Verified present in diff: 35
Drift findings:
  1. plan-step ref: Task 5, Step 1 (1d), test `calibration is unchanged when the
     current plan changes but the pinned snapshot does not` (plan-drift-invariance
     test) — type: weak/trivial test (does not prove intent) — Evidence:
     skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.wiring.test.mjs:161-172
     — Action: route to triage-fix to strengthen (assert a concrete expected
     `calibration` value derived from the seeded replay files, and/or seed a
     PRESENT main-recall result with verdicts that differ from the replay so an
     old-architecture regression would visibly diverge instead of both sides
     collapsing to `null === null`).
  2. plan-step ref: Task 5, Step 1 (1c), test `taints untrusted from the replay
     even with a valid main-recall result present` — type: weak/trivial test
     (threshold assertion, does not prove intent) — Evidence:
     skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.wiring.test.mjs:139-156
     (assertion at line ~152, `expect(out.calibration.agreement).toBeLessThan(0.9)`)
     — Action: route to triage-fix to strengthen (assert the exact expected
     agreement value, e.g. `toBe(0)`, which discriminates the new replay-sourced
     0/24 from the old main-recall-sourced ≈0.737/19 — both currently satisfy
     `< 0.9` so the test passes unchanged against the pre-Task-5 code).
  3. plan-step ref: Task 5, Step 2 (RED-step expectation text) — type: plan
     documentation divergence (small divergence, plan's RED prediction was
     over-broad/inaccurate) — Evidence:
     docs/2026-07-12-oracle-recall-refine-gate/items/002-plan.md:887 (original text,
     before this audit's inline amendment) — Action: amended inline in
     items/002-plan.md (correction block appended directly after the original
     Expected: line), documenting the actual observed RED outcome; resolved in
     this commit.

## Method

Read `items/002-plan.md` (6 tasks, 35 `- [ ]` checklist steps), `items/002-spec.md`
(14 ACs + resolved-decisions log), and `items/002-notes.md` ("No deviations.").
Read the full branch diff via `git diff
autodev/oracle-recall-refine-gate-feature...claude/oracle-recall-refine-gate-002`
(12 files changed, 1096 insertions / 58 deletions) hunk-by-hunk and matched every
hunk to a plan step. Ran the affected test suites directly rather than trusting
summaries, including reproducing Task 5's RED step by pinning
`lib/goldenOracle.mjs` to commit `cf9a77a8` (end of Task 4, pre-rewire) and
running the final `goldenOracle.wiring.test.mjs` / `goldenOracle.calibration.test.mjs`
against it.

## Per-task verification (diff lines read, not filenames inferred)

- **Task 1** (rubric v3, 3 crediting rules + version bump) —
  `perPhase/graderPrompts/goldenOracle.md` diff matches Step 3's markdown verbatim
  (heading `— v3`, Output-block `"rubric_version": "v3"`, all three numbered rules,
  `path_variant` schema field). `BCIN-8337.calibration.json` line 2
  `"rubric_version": "v2"` → `"v3"` matches Step 4. `goldenOracle.wiring.test.mjs`
  and `goldenOracle.calibration.test.mjs` `v2`→`v3` literal bumps match Step 5.
  New `goldenOracle.rubricV3.test.mjs` byte-matches Step 1's test verbatim. OK.
- **Task 2** (pin BCIN-8337 calibration to frozen snapshot) —
  `goldens/BCIN-8337.plan-snapshot.md` created, confirmed byte-identical via
  `cmp` against `output/qa-plan-orchestrator/BCIN-8337-prefix-baseline-20260712/qa_plan_final.md`
  (both 60667 B; `cmp` reported no differences). Line 307 of both files contains
  `RPT_AttrColSort_Multi` (line 306 is the scenario title), confirming the AC 5
  306-310 spot-check resolves. `calibration.json` diff: `plan_snapshot` key added,
  `multi-form` row flipped `covered`→`missed` with the exact reconciliation clause
  from Step 5 Edit B appended verbatim, `note` repointed per Steps 6 Edit C/D
  (verified arithmetic: 4 covered / 15 missed of 19, always-missed judge
  15/19 ≈ 0.7895 — recomputed directly from the committed JSON, matches AC 7/8
  exactly). `goldenOracle.calibration.test.mjs` pin/spot-check/amendment tests
  match Step 1 verbatim. OK.
- **Task 3** (rule-3 certification fixture) — `goldens/rubric-rule3.plan-snapshot.md`
  and `goldens/rubric-rule3.calibration.json` are new files matching Steps 3/4
  verbatim (5 labels, 2 covered / 3 missed, both declaration grammars, an
  iterating and a non-iterating scenario, a negative-control analog). New
  `goldenOracle.rule3Fixture.test.mjs` matches Step 1 verbatim. Leaf strings
  independently confirmed disjoint from the BCIN-8337 set. OK.
- **Task 4** (replay-manifest builder + loaders, no wiring yet) —
  `lib/goldenOracle.mjs` diff adds `RULE3_CALIBRATION_PATH`, `goldenSnapshotPath`,
  `loadPlanSnapshot`, `loadRule3CalibrationSet`, `loadCalibrationReplaySets`,
  `buildCalibrationReplayManifest` exactly as specified in Step 3 — `scoreGoldenOracle`
  is untouched in this hunk (confirmed: the diff for this task's portion contains
  only additions, no modification to the existing `scoreGoldenOracle` body). New
  `goldenOracle.replay.test.mjs` matches Step 1 verbatim. OK.
- **Task 5** (rewire `scoreGoldenOracle` onto the replay) — `lib/goldenOracle.mjs`
  diff adds `scoreCalibrationReplay` (matches Step 3a verbatim), replaces
  `pendingScoreBundle` to thread `replayManifestPath`/`calibration`/`untrusted`
  through instead of hardcoding them null (matches Step 3b verbatim), and replaces
  `scoreGoldenOracle`'s body to: build the recall manifest unchanged, separately
  build the calibration-replay manifest via `loadCalibrationReplaySets` +
  `buildCalibrationReplayManifest`, compute `calibration`/`untrusted` from
  `scoreCalibrationReplay` BEFORE reading the main-recall result, and thread that
  same `calibration`/`untrusted` into both the pending-bundle and full-bundle
  return paths (matches Step 3c verbatim, including the `resultJson` read moving
  after the replay-derived `calibration`). `goldenOracle.wiring.test.mjs` and
  `goldenOracle.calibration.test.mjs` diffs match Steps 1(1a-1e) verbatim. OK,
  with two test-quality findings recorded above (findings 1-2).
- **Task 6** (full-suite verification) — no file changes expected; reproduced by
  running `npx vitest run skills/qa-plan-orchestrator/` from repo root: **194
  test files / 1556 tests, all passed**, confirming the plan's Step 1 claim.

## Special scrutiny — separate-replay behavior investigation

Reproduced the plan's Task-5 RED step directly: pinned `lib/goldenOracle.mjs` to
commit `cf9a77a8` (end of Task 4, before the rewire) in the working tree, kept the
final (post-rewire) `goldenOracle.wiring.test.mjs` and `goldenOracle.calibration.test.mjs`,
and ran both files.

Result: **1 of 4** predicted-RED tests actually failed against the old code —
confirming the impl author's honest flag. Full breakdown in the "Method" /
per-task sections above and in the inline plan amendment
(`items/002-plan.md`, Task 5 Step 2). In short:
- `trusts the bundle when the replay reproduces every union label (feature + rule-3)`
  — genuinely FAILED against old code (`TypeError: Cannot read properties of null
  (reading 'agreement')`) and PASSES against the new code. Real RED→GREEN.
- The other 3 (`taints untrusted from the replay …`, `the recall manifest never
  carries the negative control …`, `calibration is unchanged when the current
  plan changes …`) all PASSED unchanged against the pre-rewire code — recorded as
  drift findings 1-2 above (AC 12's test was never expected to discriminate,
  since `buildRecallManifest` is explicitly unchanged by this item — that one is
  a plan-prediction inaccuracy, not a test-quality defect).

### Separate-replay behavior proven by:

`skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.wiring.test.mjs`,
test `trusts the bundle when the replay reproduces every union label (feature + rule-3)`
(inside `describe('scoreGoldenOracle — manifest mode with a pre-seeded judge result', …)`).
The test seeds ONLY `golden_oracle_calibration_replay_feature_result.json` and
`golden_oracle_calibration_replay_rule3_result.json` (via `seedReplayResults`) —
it never writes `golden_oracle_recall_result.json` — then asserts:
```
expect(out.calibration.agreement).toBe(1)
expect(out.calibration.trusted).toBe(true)
expect(out.untrusted).toBe(false)
```
Reverting the replay restructure (i.e. running this exact test against
`lib/goldenOracle.mjs` as of commit `cf9a77a8`, pre-Task-5) makes it throw
`TypeError: Cannot read properties of null (reading 'agreement')` — verified by
direct execution in this audit — because the old code path only ever sources
`calibration` from `judgeAgreement(parsed.perLeaf, calibrationSet.labels)` after a
successful read of the (here, absent) main-recall result, and its old
`pendingScoreBundle` hardcoded `calibration: null` when that result is missing.
Since no main-recall result exists in this test at all, calibration can only be
non-null (and only `agreement: 1`) if it is sourced from the separate replay
result files — which is exactly what the new `scoreCalibrationReplay` +
rewired `scoreGoldenOracle` do (`lib/goldenOracle.mjs`, `scoreGoldenOracle`
computes `calibration`/`untrusted` from the replay BEFORE the main-recall
`resultJson` is even read). This constitutes genuine, non-trivial proof that
`untrusted`/`calibration` are sourced from the separate replay over the pinned
snapshot(s) (the seeded `feature` result includes the negative-control leaf,
reproduced with `verdict` = its hand label, contributing to the perfect 24/24
union agreement), not from reused main-recall verdicts.

The corroborating unit test `scores an omitted labeled leaf as disagreement`
(`goldenOracle.calibration.test.mjs`, AC 13) independently confirms the
`judgeAgreement` mechanism that makes an incomplete replay result register as
disagreement, which is the mechanism the negative-control injection depends on.

## Scope-creep check

Diff `--stat` shows exactly 12 files changed, matching the plan's declared
File Structure section (5 modified, 2 new goldens + 2 new fixture files, 3 new
test files, minus the `items/002-notes.md` addition which is the item's own
implementation-notes bookkeeping, not scope creep). No diff hunk was found
outside a plan-mapped step.

## Resolution taken

- Findings 1-2 (weak/trivial tests): recorded above; a background triage task
  was flagged to strengthen both assertions. Not blocking — the production code
  is independently verified correct (line-by-line diff read matching the plan,
  full 1556-test suite green, and genuine RED→GREEN proof exists via a different
  test in the same file), so this is a test-rigor gap, not missing functionality.
- Finding 3 (plan RED-prediction inaccuracy): amended inline in
  `items/002-plan.md` directly under Task 5 Step 2's `Expected:` line — resolved
  in this commit.
