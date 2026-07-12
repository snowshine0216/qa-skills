Verdict: PASS-WITH-NITS

Source: /code-review re-review on PR #322 (after fix)
PR comment URL: https://github.com/xuyin_mstr/qa-skills/pull/322#issuecomment-4950971643
Blocker (evidence-bypass): resolved + evidence

  - Fix commit 00bee3ea routes `scoreCalibrationReplay`'s `unionVerdicts` through
    `assertLeafHasEvidence` before `judgeAgreement` (goldenOracle.mjs:271-280),
    the same invariant the main-recall path enforces via `parseJudgeVerdicts`
    (goldenOracle.mjs:138-146). An evidence-less `covered` replay verdict now
    throws `GOLDEN_ORACLE_MISSING_EVIDENCE` instead of silently scoring
    `trusted:true`.
  - Test commit 1bb3bdcd adds a negative regression test in
    goldenOracle.wiring.test.mjs ("lets GOLDEN_ORACLE_MISSING_EVIDENCE surface
    from an evidence-less covered REPLAY verdict") that seeds a raw
    (unbackfilled) replay result via a new `seedReplayResultsRaw` helper and
    asserts the throw surfaces from the replay path alone (no main-recall
    result seeded). It also backfills non-empty evidence in `seedReplayResults`
    (`withEvidence`) so the pre-existing legitimate-path replay tests
    ("taints untrusted...", "trusts the bundle...", "calibration is
    unchanged...") pass because enforcement lets valid evidence through, not
    because enforcement is absent.
  - Independent verification performed here:
    - Read the current `scoreCalibrationReplay` end-to-end: the pending-check
      (`results.some((r) => !r)`) runs first, then
      `unionVerdicts.forEach(assertLeafHasEvidence)`, then `judgeAgreement`.
      `assertLeafHasEvidence` only throws when `verdict === 'covered'` and
      evidence is empty — `missed` verdicts are exempt, exactly matching the
      main-recall path's semantics. No over-throw risk.
    - Ran `npx vitest run skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/`
      from repo root (Node 22 via nvm): 38 test files, 230 tests, all green.
    - Reproduced the old-vs-new discrimination directly: swapped the working
      tree's goldenOracle.mjs for the pre-fix version at commit 96740f7d^ (the
      PR-head commit the prior FAIL review audited), re-ran the wiring suite —
      exactly 1 of 19 tests failed (the new negative test), resolving to
      `{calibration: {agreement:0, trusted:false}, untrusted:true, recall:null,
      ...}` instead of rejecting; all 18 other tests in that file stayed green.
      Restored the fixed file afterward (`git diff` on the file came back
      clean, confirming exact restoration).
    - Independently recomputed the BCIN-8337.calibration.json label skew from
      the live fixture: 19 total, 4 covered, 15 missed — matches the corrected
      comment exactly.

Remaining nits (non-blocking, deferred):

  - Stale-comment nits corrected in commit 03455fb2, re-verified here:
    - `judgeAgreement` docstring (goldenOracle.mjs:148-152) now describes the
      24-label union (19 BCIN-8337 + 5 rule-3) instead of "~15-20 leaves".
    - goldenOracle.wiring.test.mjs:85-89 now says "pins that same fixture to
      v3" instead of "v2, bumped from v1".
    - goldenOracle.calibration.test.mjs:103-105 now says "4-covered/15-missed"
      instead of "5-covered/14-missed" — confirmed against the live fixture.
  - Module length: goldenOracle.mjs is now 382 lines, still over root
    CLAUDE.md's "< 200 lines ideal"; calibration-replay helpers remain a
    natural extraction into a sibling calibrationReplay.mjs. Style guidance,
    non-blocking.
  - Duplicated `<P\d+>` scenario-tag regex (goldenOracle.mjs's inline
    `scorePlanSize` regex vs `priorityBudget.mjs`'s `countScenarioTags`) —
    pre-existing debt from #317, not touched by this fix round.
  - PR-body clarity: distinguish "restores a certifiable trust gate" from the
    still-open structural recall-methodology gap. Non-blocking.

New findings: none

Relationship to prior review: the prior pass (this same file, Verdict: FAIL,
2026-07-12) found the evidence-bypass as a verified, empirically-reproduced
logic regression — a genuine blocker. This targeted re-review confirms fix
commits 00bee3ea / 1bb3bdcd / 03455fb2 close it with a discriminating test and
correct the 3 stale-comment nits flagged alongside it. The 2 remaining nits
(module length, duplicated regex) and the PR-body clarity callout were
explicitly non-blocking in the prior review and remain deferred, unchanged.
