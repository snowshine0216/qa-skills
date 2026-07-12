Verdict: PASS-WITH-NITS

Source: /ship steps 8+9 / Reviewer: sonnet
Spec-compliance: all 14 ACs met.

- AC1 (v3 bump, both places): confirmed — heading `# Golden-oracle judge rubric — v3`, Output-block
  `"rubric_version": "v3"`; `extractRubricVersion` reads the literal; `goldenOracle.rubricV3.test.mjs`
  + `goldenOracle.wiring.test.mjs` pin it end-to-end via `scoreGoldenOracle().rubric_version`.
- AC2/3/4 (rules 1/2/3 verbatim): confirmed against origin §3 text. Rule 2's illustrative clause was
  deliberately generalized from origin's "the BCIN-8337 golden repeats at misaligned depths" to "the
  golden may repeat at misaligned depths" — a correct, intentional deviation (the rubric is
  feature-agnostic and reused for every future feature; baking BCIN-8337 into it would be worse than
  the origin doc's illustrative wording). All required substrings (`by name, at any depth`,
  `"path_variant": true`, `only *matching* is loosened`, both declaration grammars, `steps instruct
  executing the`, `steps never iterate is NOT`) are present verbatim.
- AC5 (snapshot fixture): `goldens/BCIN-8337.plan-snapshot.md` verified byte-identical (60667 B, `cmp`
  clean) to `output/qa-plan-orchestrator/BCIN-8337-prefix-baseline-20260712/qa_plan_final.md`; lines
  306-310 resolve `RPT_AttrColSort_Multi` on line 307, matching the corrected AC5 spot-check.
- AC6/7/8 (pinning + amendment + skew): `plan_snapshot` field added, `rubric_version: "v3"`, stale note
  repointed. Recounted all 19 labels directly from the committed JSON: 4 covered / 15 missed, confirmed
  the `multi-form` row is the only row whose `label` differs from the pre-diff v2 file (diff context
  shows all other 18 rows unchanged). 15/19 ≈ 0.7895, matches the note's discriminative-power claim and
  the test's `toBeCloseTo(15/19, 10)`.
- AC9 (rule-3 mini-fixture): `rubric-rule3.plan-snapshot.md` carries both `- Applies to:` and
  `- Iterates:` lines plus an iterating step; `rubric-rule3.calibration.json` has 5 labels (2
  covered/3 missed) covering all four required categories (declared+iterated→covered ×2, declared
  without iteration→missed, undeclared value→missed, negative-control analog→missed); leaf keys
  verified globally distinct from the BCIN-8337 set (24-way union, no collisions).
- AC10/11/12/13 (replay mechanism): read `goldenOracle.mjs` in full. `buildCalibrationReplayManifest`
  builds one request per pinned snapshot from `set.plan_snapshot` + `set.labels`, independent of
  `planMarkdown`/the 96 real leaves; `buildRecallManifest` is untouched and still targets the current
  plan × real leaves only. `scoreCalibrationReplay` computes `calibration` from the replay's own result
  files before `resultJson` (main recall) is even read, and returns `null` whenever any replay result
  file is absent (pending semantics preserved). `judgeAgreement`'s `Map.get(leaf) !== label` still scores
  an omitted leaf as disagreement. Ran the full suite: `npx vitest run` inside
  `benchmarks/qa-plan-v2` → 38 files / 229 tests, all green.
- AC14: cannot independently execute a live judge run from this review; ADR 0017 and the item's
  drift/notes docs record the projected 19/19+5/5 acceptance arithmetic. Out of my ability to verify by
  execution; not blocking since AC14 is explicitly the operator-triggered live certification, and the
  mechanical arithmetic it depends on (AC7/8/9 counts) is independently verified correct above.

Adversarial (step 9) — no blockers found.

- Mechanism-level BCIN-8337 hard-coding: none found. `RULE3_CALIBRATION_PATH` is a fixed rubric-level
  path (`goldens/rubric-rule3.calibration.json`), not keyed to any featureId; `loadCalibrationReplaySets`
  loads the feature set generically via `featureId` and composes the rubric-level rule-3 set
  unconditionally. Grepped `goldenOracle.mjs` and `goldenOracle.md` for `BCIN` — the only hit is a
  pre-existing, untouched comment (`~15-20 hand-labeled BCIN-8337.calibration.json leaves`) outside this
  diff's hunks.
- Replay vs recall cross-contamination: none found. Recall writes/reads
  `golden_oracle_recall_manifest.json` / `golden_oracle_recall_result.json`; replay writes/reads
  `golden_oracle_calibration_replay_manifest.json` and per-key
  `golden_oracle_calibration_replay_{feature,rule3}_result.json` — disjoint filenames, and
  `buildCalibrationReplayManifest` never receives `planMarkdown` or the 96-leaf set at all. The negative
  control leaf is present in the feature replay request (verified via the manifest task text containing
  `Marketing Analytics > Dashboard Widgets > unrelated marketing dashboard`) and absent from the recall
  manifest task text (verified by the wiring test and by inspection of `buildRecallManifest`'s inputs).
- Calibration arithmetic: verified directly against the committed JSON (see AC6/7/8 above) — 4/15/19
  main set, 2/3/5 rule-3 set, 24-way union with no leaf-key collisions.
- No new weak test found beyond the 2 the drift pass already fixed (`toBe(0)` and the exact-object
  `toEqual({agreement:1, trusted:true})` assertions are both present and, per the drift doc's own
  cross-check against the pre-rewire commit, genuinely discriminate old vs new).

Findings:
- docs/2026-07-12-oracle-recall-refine-gate/items/002 (skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.wiring.test.mjs:85-89) — nit — stale comment says "goldenOracle.calibration.test.mjs pins that same fixture to v2, bumped from v1" even though the fixture is now pinned to v3; comment-only, no behavioral effect (the assertion on line 92 correctly cross-checks against the live fixture value).
- skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.calibration.test.mjs:104 — nit — comment still says "the set is skewed 5-covered/14-missed" describing the pre-amendment v2 skew; the actual fixture (and the assertions two lines below) are now 4-covered/15-missed. Comment-only staleness, not a logic bug.
