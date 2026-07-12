# Item 002 — Rubric v3 + calibration pinning

- **Run:** `oracle-recall-refine-gate` (`docs/2026-07-12-oracle-recall-refine-gate/`)
- **Source:** MASTER-SPEC.md §"002 — Rubric v3 + calibration pinning"; origin design
  `docs/superpowers/specs/2026-07-12-golden-oracle-recall-credit-and-refine-ux-gate-design.md`
  §1 P1a, §3, §7, §8, §10 (decisions "Calibration pinning", "Calibration replay",
  "Rule-3 certification", "Path rule").
- **Settled upstream (do NOT reopen):** origin §10 decisions are operator-approved intent —
  including the accepted consequence that the `multi-form` calibration row flips
  covered→missed. This spec pins item-level "done" against the real code; it does not
  relitigate the design.

## Goal

Restore a **certifiable** golden-oracle recall number by fixing the two harness-level
defects that made the trust gate conflate judge quality with plan drift and an unshown
control. (a) Bump the judge rubric to **v3** with three rule changes so its crediting
rules match the human labeling basis: a mandatory per-leaf verdict, a name-based
binding-constraint ancestor-path rule, and a declaration-credit rule that embeds both
declaration grammars verbatim. (b) **Pin** calibration replay to the exact plan the human
labels were made against (the pre-fix 76-scenario baseline, copied into `goldens/`),
**inject** the fictional negative control (which today's recall manifest never shows the
judge), and add a self-contained **rule-3 certification mini-fixture**, so the replay
becomes a separate small judge invocation over ALL labeled rows against the pinned
snapshot(s) — measuring judge quality, never plan drift. Main recall judging is unchanged:
it still targets the current plan with the real golden leaves only.

## Background — the exact code today (why these ACs)

- `benchmarks/qa-plan-v2/lib/goldenOracle.mjs` — `scoreGoldenOracle` builds ONE recall
  manifest (`buildRecallManifest`) over the 96 real golden leaves × the current plan,
  reads the judge result, then computes
  `calibration = judgeAgreement(parsed.perLeaf, calibrationSet.labels)`. There is **no**
  separate replay: calibration re-uses the SAME main-recall verdicts, looked up by leaf.
  The negative control (`Marketing Analytics > …`) is not among the 96 leaves, so it is
  never sent to the judge and registers as disagreement-by-absence. `untrusted` derives
  from `calibration.trusted`; `AGREEMENT_THRESHOLD = 0.9`.
- `extractRubricVersion(template)` reads the `"rubric_version": "vX"` **JSON literal** in
  the rubric md (regex `/"rubric_version":\s*"([^"]+)"/`) — NOT the heading. So a real v3
  bump must update that literal; the heading is a separate cosmetic string.
- `perPhase/graderPrompts/goldenOracle.md` — heading `— v2`, Output block
  `"rubric_version": "v2"`; treats the FULL ancestor path as identity AND as matching
  constraint (the defect rule 2 fixes); no declaration-credit rule.
- `goldens/BCIN-8337.calibration.json` — `rubric_version: "v2"`, 19 labels
  (5 covered incl `multi-form` / 14 missed), keys `leaf`/`label`/`basis`; ~~row 18 is the
  fictional negative control~~ — corrected by grill: the negative control is the **19th/last**
  label (0-indexed row 18) — `Marketing Analytics > Dashboard Widgets > unrelated marketing
  dashboard`. No `plan_snapshot`. Verified: the `basis` line numbers cite
  the **60667 B / 76-scenario baseline** at
  `output/qa-plan-orchestrator/BCIN-8337-prefix-baseline-20260712/qa_plan_final.md`
  (line 306-310 = the `multi-form` RPT_AttrColSort_Multi scenario; line 584-589 = the
  Platform section), NOT the regenerated plan.
- Tests that pin v2 / counts and will move with this item: `goldenOracle.wiring.test.mjs`
  (seeded `rubric_version: 'v2'`, `out.rubric_version` `=== realCalibrationSet().rubric_version`),
  `goldenOracle.calibration.test.mjs` (`rubric_version` `'v2'`, `missedCount === 14`,
  `length === 19`, always-missed `14/19`).

## Acceptance criteria (each independently verifiable)

### Rubric v3 (`perPhase/graderPrompts/goldenOracle.md`)

1. **Version bump is real, both places.** The rubric heading reads `rubric_version v3`
   (e.g. `— v3`), AND the Output-block literal is `"rubric_version": "v3"`, such that
   `extractRubricVersion(readFile(RUBRIC_PATH))` returns `"v3"`. (A test asserts the
   returned string is `"v3"`, exercised through `scoreGoldenOracle().rubric_version`.)
2. **Rule 1 — mandatory verdict, verbatim.** The rubric states that exactly one verdict is
   emitted for EVERY `GOLDEN_LEAVES` entry; an entry that looks unrelated to the feature, or
   for which no evidence is found, is `missed` — never skip, never drop, never merge
   entries. (Grep the rule text; a reviewer confirms it matches origin §3 rule 1.)
3. **Rule 2 — binding-constraint ancestor-path rule, verbatim.** The rubric states ancestor
   segments are organizational filing by default; an ancestor is a **binding constraint**
   only when the golden repeats the same sub-branch **by name, at any depth**, under two or
   more sibling ancestors (name-based, depth-agnostic); otherwise credit equivalent behavior
   wherever the plan exercises it, including a sibling axis/path, quoting the evidence and
   setting `"path_variant": true` on that verdict; path-qualified identity is retained for
   *distinctness* (leaves never collide) while only *matching* loosens. The Output JSON
   schema documents the optional `"path_variant": true` field on a `per_leaf` verdict.
4. **Rule 3 — declaration-credit rule, verbatim, both grammars embedded.** The rubric embeds
   **both** declaration grammars verbatim — `- Applies to: <token>/<mode>; …` and
   `- Iterates: <dimension-id> = <value>; <value>; …` — and states: a golden leaf is
   `covered` when its terminal value (and any binding ancestors) is a declared member of a
   scenario's declaration line **and** that scenario's steps instruct executing the declared
   members; a declaration line on a scenario whose steps never iterate is NOT evidence — say
   so and mark `missed`. (Grep both grammar shapes; a reviewer confirms the crediting +
   refusal conditions.)

### Calibration pinning — main set (`goldens/BCIN-8337.calibration.json` + snapshot)

5. **Snapshot fixture exists and is the baseline.** `goldens/BCIN-8337.plan-snapshot.md`
   exists and is byte-identical to
   `output/qa-plan-orchestrator/BCIN-8337-prefix-baseline-20260712/qa_plan_final.md`
   (60667 B, 76 `<P#>` scenarios). (A test asserts the file exists and that a spot-check
   basis line still resolves, e.g. ~~line 306 contains `RPT_AttrColSort_Multi`~~ — corrected
   by grill: verified against the baseline, the `RPT_AttrColSort_Multi` id is on **line 307**
   (line 306 is the scenario title `Sort a multi-level column-axis attribute and by display
   form`); the cited **306-310** block resolves. A spot-check should assert the 306-310 block,
   not line 306 literally, or it fails off-by-one.)
6. **Calibration set is pinned + versioned.** `BCIN-8337.calibration.json` gains
   `"plan_snapshot": "BCIN-8337.plan-snapshot.md"` and `rubric_version` is `"v3"`. The
   stale `note` reference to `output/qa-plan-orchestrator/BCIN-8337/qa_plan_final.md` is
   updated to name the committed snapshot as the labels' pinned basis.
7. **The one operator-approved amendment.** The row
   `Sort Rows > objects type > attribute > multi-form` flips `label` `covered` → `missed`,
   with a reconciliation clause appended to its `basis` stating rubric rule 2's rationale
   (cross-axis credit for a sibling-repeated dimension would double-count single-axis
   coverage of exactly the new-axis capability under test). The `leaf` string is unchanged;
   no other label changes. Resulting main-set skew is **4 covered / 15 missed of 19**.
8. **Labels otherwise untouched; gate still discriminative.** All other 18 rows keep their
   human `label`. A trivial always-`missed` judge scores `15/19 ≈ 0.789 < 0.9` on the main
   set (still fails trust). (Test updated from `14` to `15` missed accordingly.)

### Calibration pinning — rule-3 certification mini-fixture

9. **Self-contained rule-3 snapshot + labels exist.** A second, feature-agnostic mini
   plan-snapshot fixture (e.g. `goldens/rubric-rule3.plan-snapshot.md`) carries **both**
   declaration line shapes (`- Applies to: …` and `- Iterates: …`) plus iterating steps,
   paired with a rule-3 calibration set (e.g. `goldens/rubric-rule3.calibration.json`,
   `rubric_version: "v3"`, `plan_snapshot` pointing at that mini-snapshot) of ~5 one-time
   labels covering: (i) credit via declared member + iteration step → `covered`;
   (ii) declaration line without iteration steps → `missed`; (iii) undeclared value →
   `missed`; (iv) a negative-control analog → `missed`. Its leaf strings are globally
   distinct from the BCIN-8337 leaf strings (no key collision across the union).

### Replay mechanism (`benchmarks/qa-plan-v2/lib/goldenOracle.mjs`)

10. **Replay is a SEPARATE small judge invocation over ALL labeled rows.** `scoreGoldenOracle`
    builds a calibration-replay manifest distinct from the recall manifest. It carries one
    request per pinned snapshot: (a) the BCIN-8337 baseline snapshot × **all 19** labeled
    leaves **including the injected negative control**; (b) the rule-3 mini-snapshot × its
    ~5 labeled leaves. Neither request includes the current plan or the 96 real leaves. Each
    request writes its own result file. (Test: the replay manifest's leaf sets target the
    pinned snapshots and include the negative-control leaf; the recall manifest does not.)
11. **Replay runs before / independently of main recall judging, and taints exactly as
    today.** `untrusted` is derived from replay agreement over the **union** of returned
    verdicts vs the union of labels (`judgeAgreement`, `AGREEMENT_THRESHOLD = 0.9`), computed
    independently of the main-recall verdicts. (Test: a bundle with a perfect main-recall
    result but a failing replay result yields `untrusted: true`; `scoreGoldenOracle` taints
    from the replay, not from `parsed.perLeaf`.) In stub/pending mode (no replay result)
    `calibration` stays `null` and `untrusted` stays `null`, unchanged.
12. **Recall manifest unchanged in target.** `buildRecallManifest` still targets the CURRENT
    plan with the real golden leaves only (the 96-leaf set from `loadGoldenLeaves`); the
    negative control is NOT added to the recall manifest. (Existing recall/wiring tests
    stay green modulo the v2→v3 version literal.)
13. **Unscored calibration rows still count as disagreement.** A replay verdict set that
    omits any labeled leaf scores that leaf as disagreement (a skipping judge is untrusted).
    This is preserved by `judgeAgreement`'s `Map.get(leaf) !== label` semantics; rubric
    rule 1 plus control injection are what make a compliant judge score every row. (Test:
    dropping the negative-control verdict from the replay result lowers agreement below 0.9.)

### Live-but-cheap certification (origin §7 / §8)

14. **Replay agreement ≥ 90% ⇒ `trusted: true`.** A real judge run of rubric v3 × the pinned
    baseline snapshot + the rule-3 mini-snapshot yields agreement ≥ 0.9 over the union of
    labeled rows (projected 19/19 amended main + rule-3 rows exact), with every row scored,
    the negative control judged `missed`, and each rule-3 row credited/refused exactly per
    its label ⇒ the bundle reports `trusted: true` / `untrusted: false`. (This is the
    origin §8 `trusted:true` acceptance for P1a, certified without a full regen.)

## Non-goals (carried from origin §2 non-goals)

- **No editing of the golden xminds** — `goldens/BCIN-8337.xmind` and the 96-leaf universe
  are untouched; the raw-fixture property stands.
- **Labels stay human ground truth** except the single operator-approved `multi-form`
  covered→missed amendment (AC 7). No relabeling on regeneration.
- **No extension of spine evidence sources.** Golden leaves whose dimension the spine never
  surfaced (e.g. the metric-data-type matrix) remain a spine-evidence gap owned by the
  parent design's §8.1 feedback loop; this item does not gather more spine evidence.
- **No `Iterates:` parser / drafter / validator here.** Those are item 003. Rule 3 embeds
  the `Iterates:` grammar verbatim and the rule-3 mini-snapshot uses hand-written
  `Iterates:` lines as self-contained judge-facing fixtures (the judge reads plan text, not
  parser output), so 002 does not depend on 003 landing first.
- **No change to the recall acceptance bar or the operator-triggered full acceptance re-run**
  (origin §8 tail) — that is OUT-scope for this run (see SKIPPED.md).

## Constraints (GENERIC — keyed to schemas/snapshots, not to BCIN-8337)

- **No BCIN-8337 hard-coding in code.** The replay mechanism is keyed to *calibration
  sets that declare a `plan_snapshot`* and to the *rubric's rule-3 certification fixture* —
  not to the string `BCIN-8337`. `scoreGoldenOracle` already receives `featureId`; the
  feature calibration set is loaded by that id, the rule-3 certification fixture is loaded
  as a rubric-level constant (it certifies a rubric rule, independent of any feature).
  BCIN-8337 is the calibration/acceptance **fixture** only.
- **`scoreGoldenOracle` taints from the replay exactly as today.** The visible `untrusted`
  flag and the `AGREEMENT_THRESHOLD = 0.9` semantics are unchanged; only the *source* of the
  verdicts feeding `judgeAgreement` moves from the main-recall result to the dedicated
  replay result(s).
- **The trust gate must measure judge quality, not plan drift.** Replay verdicts come only
  from judging the pinned snapshot(s); regenerating the current plan can no longer change
  the calibration outcome. A test that changes the current plan but not the snapshot leaves
  `calibration`/`untrusted` unchanged.
- **Version single-source-of-truth stays the rubric heading/literal**, extracted by
  `extractRubricVersion`; the calibration fixtures' `rubric_version` must match it (v3) so
  the existing cross-check (`out.rubric_version === realCalibrationSet().rubric_version`)
  holds.
- **Union leaf keys must be globally unique** across the BCIN-8337 set + the rule-3 set so
  the `judgeAgreement` `Map` keyed by leaf never collides (guaranteed by fixture authorship;
  asserted by a test).
- **Pending/stub semantics preserved.** Absence of a replay result is "pending", not an
  error, exactly like the current recall-result absence.

## Open questions resolved during brainstorming (with rationale)

- **Where do the rule-3 labels + snapshot live?** → A **separate, feature-agnostic fixture
  pair** (`goldens/rubric-rule3.plan-snapshot.md` + `goldens/rubric-rule3.calibration.json`),
  not embedded in `BCIN-8337.calibration.json`. Rationale: the rule-3 fixture certifies the
  rubric's declaration-credit rule independent of any feature/xmind; embedding it under
  BCIN-8337 would violate the GENERIC constraint. Each calibration set is self-describing
  (`{plan_snapshot, rubric_version, labels[]}`), and the loader composes the feature set +
  the rule-3 certification set into the replay.
- **One replay manifest or one per snapshot?** → **One replay manifest with a `requests[]`
  array, one request per pinned snapshot**, each request pairing a snapshot with its own
  leaf subset and its own `output_file`. Rationale: a judge invocation judges one plan
  against one leaf set, so two snapshots need two requests; the existing
  `buildRecallManifest` already emits a `requests[]` array, so this is a small symmetric
  extension, not a new dispatch pattern. Agreement is computed over the **union** of the two
  results.
- **How does `scoreGoldenOracle` decouple calibration from main recall?** → Build + read the
  replay result(s) and set `calibration = judgeAgreement(unionReplayVerdicts, unionLabels)`;
  `recallOverGoldenLeaves(parsed.perLeaf, goldenLeaves.length)` is left untouched. Rationale:
  this is the minimal change that moves the verdict source off the drifting current-plan
  verdicts while keeping `untrusted = calibration ? !calibration.trusted : null` identical.
- **Does the negative control also go into the recall manifest?** → **No.** It is injected
  ONLY into the replay against the pinned snapshot. Rationale: origin is explicit — the
  recall manifest targets the current plan with real leaves only; the control's job is to
  catch a judge that hallucinates coverage of a fictional leaf, which only makes sense
  against the pinned calibration snapshot.
- **Are the baseline `basis` line numbers valid after copying?** → **Yes** — verified line
  306-310 (`RPT_AttrColSort_Multi`, the multi-form scenario) and line 584-589 (Platform
  section) resolve in the 60667 B baseline, so copying baseline → `plan-snapshot.md`
  preserves every `basis` reference; the stale `note` path pointer is corrected to the
  snapshot.
- **What do the v2-pinning tests become?** → Implementation detail folded into this item:
  `goldenOracle.wiring.test.mjs` and `goldenOracle.calibration.test.mjs` move `v2`→`v3`,
  and the always-missed discriminative-power assertion moves `14`→`15` missed (agreement
  `15/19`). Rationale: these are the harness's own pins on the fixture; the amendment flips
  one covered→missed, so the counts shift deterministically and remain discriminative.

## No unresolved open questions

Every design decision this item touches is settled by MASTER-SPEC + origin §10 + the real
code; the exact rule-3 leaf strings and mini-snapshot prose are authoring details whose
*shapes* are fully specified by AC 9. Nothing was left unresolved.

## Resolved decisions

Grill pass 2026-07-12 (opus), against origin §10 (settled — not reopened), the real code, the
committed fixtures, and the on-disk baseline. No §10 contradiction surfaced; every item below is
a precision fix or a code-verified confirmation. Verdict: PASS.

1. **AC 5 spot-check was off-by-one (corrected inline).** `RPT_AttrColSort_Multi` lives on
   **line 307** of the baseline, not line 306 (line 306 is the scenario title). The `basis`
   fields correctly cite the **306-310 block**, so the pin is sound; only AC 5's narrowed
   "line 306 contains" example was wrong and would have produced a failing spot-check test.
   *Doc impact:* strikethrough on AC 5; assert the 306-310 block, not line 306 literally.

2. **Negative-control row index clarified (corrected inline).** The [[Injected negative control]]
   is the **19th/last** label (0-indexed row 18), `Marketing Analytics > Dashboard Widgets >
   unrelated marketing dashboard`. Background's bare "row 18" read as 1-indexed points at the
   Workstation leaf. *Doc impact:* strikethrough on Background.

3. **Stale `note` pointer — the precise reason.** Verified: the calibration `note` names
   `output/qa-plan-orchestrator/BCIN-8337/qa_plan_final.md` and calls it "the trimmed
   76-scenario plan," but that path today holds the **regenerated 56-scenario / 49498 B** plan;
   the 76-scenario / 60667 B plan the labels actually cite is at
   `BCIN-8337-prefix-baseline-20260712/`. AC 6's repoint to `BCIN-8337.plan-snapshot.md` is
   therefore not cosmetic — the note's path had rotted out from under its own "76-scenario"
   descriptor. *Doc impact:* none beyond AC 6 (already mandates the fix); recorded in ADR 0017
   consequences.

4. **Test-move scope is exactly two files — confirmed, not undercounted.** `goldenOracle.recall
   .test.mjs` and `goldenOracle.test.mjs` also contain `'v2'`, but every occurrence is
   **self-seeded** (e.g. `buildRecallManifest({… rubricVersion: 'v2' …})` and a carry-through
   assertion on a fabricated judge result) — they do not derive from the rubric file or the real
   fixture and stay green at v3. Only `goldenOracle.wiring.test.mjs` (derives `out.rubric_version`
   from the real rubric via `scoreGoldenOracle`, cross-checks `realCalibrationSet().rubric_version`)
   and `goldenOracle.calibration.test.mjs` (reads the real fixture) pin v2 to real artifacts and
   must move. *Doc impact:* confirms Background lines 51-54; no change.

5. **The calibration tests need more than a `v2→v3` + `14→15` bump.** The Open-questions framing
   ("move `v2`→`v3` … `14`→`15` missed") understates it: because `untrusted` now sources from the
   separate [[Calibration replay]] rather than `parsed.perLeaf`, the existing negative-control and
   calibration wiring tests must exercise the new replay path — which AC 11 already mandates ("a
   bundle with a perfect main-recall result but a failing replay result yields `untrusted: true`").
   The spec is internally complete via AC 11; the Open-questions line is just a partial summary.
   *Doc impact:* none; flagged so the implementer reads AC 11 as authoritative over the summary.

6. **Discriminative-power arithmetic — verified.** Pre-amendment fixture is 5 covered / 14 missed
   of 19; flipping `multi-form` covered→missed (AC 7) yields **4 covered / 15 missed**, so an
   always-`missed` judge scores **15/19 ≈ 0.789 < 0.9** (AC 8) and the calibration test's count
   moves 14→15. Confirmed against the committed fixture.

7. **`multi-form` amendment is the sole label change — settled, not reopened.** Per origin §10
   "Path rule," operator-approved: name-based, depth-agnostic binding-constraint credit would
   double-count single-axis coverage of the new-axis capability under test, so the one row it
   contradicts flips covered→missed with a reconciliation clause; the `leaf` string is unchanged;
   all other 18 human labels stand. *Rationale:* this is the accepted consequence of rubric rule 2,
   not a relabel-on-regen. *Doc impact:* none.

8. **Rule-3 fixture loads as a rubric-level constant, not by `featureId` — confirmed generic.**
   The BCIN-8337 baseline predates the declaration grammar and cannot exercise rule 3, so a
   separate feature-agnostic [[Rule-3 certification fixture]] certifies it; embedding under
   `BCIN-8337.calibration.json` would violate the no-hard-coding constraint. Replay agreement is
   the **union** over both snapshots' rows; union leaf keys are globally unique by fixture
   authorship (asserted by a test). *Doc impact:* CONTEXT.md term added.

9. **ADR warranted (three-of-three).** Pinning calibration to a frozen snapshot + separate replay
   is hard-to-reverse (committed snapshot fixtures + `plan_snapshot` schema field + union-agreement
   baked into score history/tests), surprising (calibration judged against a plan that is *not*
   the one scored, plus a deliberately fictional leaf), and a real trade-off (calibrate-once-against
   -a-pinned-snapshot vs re-label-on-every-regen; separate replay vs reusing main-recall verdicts).
   *Doc impact:* **ADR 0017** created.

10. **AC 14 is the P1a live-but-cheap certification, NOT the full acceptance re-run.** The
    operator-triggered full regen (origin §8 tail) is an explicit non-goal of this item; AC 14
    certifies `trusted: true` over rubric v3 × the two pinned snapshots without a regen (projected
    19/19 on the amended main set + rule-3 rows exact). No conflict with §10. *Doc impact:* none.
