# Item 002 Quiz — Rubric v3 + calibration pinning (ADR-0017)

Non-blocking comprehension check. Source: `items/002-spec.md`, `items/002-review.md`,
`docs/adr/0017-golden-oracle-calibration-pinned-to-frozen-plan-snapshot-separate-replay-judge.md`.

---

## Q1 — What changed, and what exact defect did it close?

**EN:** The golden-oracle trust gate used to derive `calibration`/`untrusted` from the SAME
main-recall verdicts used to score the current plan (`judgeAgreement(parsed.perLeaf,
calibrationSet.labels)`). Name the two harness-level defects this conflated, and the two
top-level fixes (rubric bump + pinning mechanism) that separate them.

**中文:** golden-oracle 的信任门过去是从给当前 plan 打分用的同一份 main-recall 判定结果
中推导 `calibration`/`untrusted`（`judgeAgreement(parsed.perLeaf, calibrationSet.labels)`）。
请说出这样做混淆在一起的两个 harness 层面缺陷，以及分离它们的两项顶层修复（rubric 升级 +
pinning 机制）。

---

## Q2 — Key decision vs. rejected alternative

**EN:** The ADR pins calibration replay to a frozen `plan-snapshot.md` fixture rather than the
current (re-generatable) plan. What was the obvious rejected alternative ("re-label on
regen"), and what two concrete costs made it worse than pinning?

**中文:** 该 ADR 把 calibration replay 锚定在一份冻结的 `plan-snapshot.md` 固件上，而不是
当前（可重新生成的）plan 上。被否决的显而易见的替代方案（"每次重新生成就重新打标"）是什么？
它有哪两项具体代价使其比 pinning 更差？

---

## Q3 — How would you break it?

**EN:** Name the actual latent bug caught in `/code-review` (pr-review round 0) that would
have let a judge silently bypass the intended crediting discipline in the calibration replay
path — even though rubric v3 and the pinned snapshot were both already correctly wired.

**中文:** 请说出 `/code-review`（pr-review 第 0 轮）中抓到的那个实际存在的潜在 bug——
即使 rubric v3 和被锚定的 snapshot 都已经正确接好线，它仍然会让 judge 在 calibration
replay 路径中静默绕过预期的评分纪律。

---

## Q4 — How would you verify it?

**EN:** Describe the test shape that proves replay taints `untrusted` independently of main
recall (AC-11), and what `judgeAgreement`'s `Map.get(leaf) !== label` semantics guarantee
about a judge that skips a labeled row (AC-13).

**中文:** 请描述能证明 replay 独立于 main recall 影响 `untrusted`（AC-11）的测试形态，
并说明 `judgeAgreement` 的 `Map.get(leaf) !== label` 语义对一个跳过某个已标注行的 judge
意味着什么保证（AC-13）。

---

## Q5 — The multi-form amendment and the live 83.3% number

**EN:** One calibration label — `Sort Rows > objects type > attribute > multi-form` — was
deliberately flipped `covered → missed` (the sole operator-approved amendment). Explain the
rubric-rule rationale for the flip, and separately, what the live replay's measured 83.3%
agreement (< 90% threshold) means for this item's "done" status.

**中文:** 有一条 calibration 标签——`Sort Rows > objects type > attribute > multi-form`——
被有意从 `covered` 翻转为 `missed`（唯一一处经 operator 批准的修改）。请解释支持这次翻转的
rubric 规则理由；另外说明实测 replay 得到的 83.3% 一致率（低于 90% 阈值）对这个 item 的
"完成" 状态意味着什么。

---

## Answer Key

1. **Defect 1:** the negative control (`Marketing Analytics > … unrelated marketing
   dashboard`) is not among the 96 real golden leaves, so it was never sent to the judge and
   registered as disagreement-by-absence rather than being actually judged. **Defect 2:** the
   calibration labels were hand-checked against a *specific* historical plan (every `basis`
   field cites line numbers), but replay judged whatever plan the current run had just
   regenerated — so a disagreement could mean "the judge is wrong" OR "the plan drifted," and
   the gate could not tell which. **Fixes:** (a) rubric v3 adds three rule changes (mandatory
   verdict, name-based binding-constraint ancestor-path with `path_variant`, declaration-credit
   embedding both grammars) so crediting matches the human labeling basis; (b) calibration is
   pinned to a frozen `plan_snapshot` fixture and judged via a **separate** replay manifest
   that includes ALL labeled rows (incl. the injected negative control), decoupling "judge
   quality" from "did the plan change."

2. **Rejected alternative:** re-label the calibration set against each regenerated plan so
   labels always track the current plan. **Costs:** (i) it destroys the "calibrate the judge
   once, not every golden" economics the whole raw-xmind/no-per-fixture-annotation design rests
   on (relabeling on every regen is expensive and ongoing); (ii) it re-introduces the exact
   drift conflation pinning was meant to remove — labels chasing a moving plan can never
   isolate judge quality from plan drift, since both would always change together.

3. The evidence-bypass bug: `scoreCalibrationReplay` fed the replay's `per_leaf` verdicts
   straight into `judgeAgreement` without first calling `assertLeafHasEvidence` — i.e. the
   guard that would normally require a verdict to be backed by quoted evidence text was skipped
   specifically on the calibration-replay path, letting an unevidenced verdict count as
   agreement. It was reproduced live by the reviewer and fixed in round 1 (with a new negative
   test asserting the guard fires on replay verdicts too).

4. **AC-11 test shape:** construct a bundle with a *perfect* main-recall result (verdicts that
   would score 100% if calibration were still sourced from `parsed.perLeaf`) paired with a
   *failing* replay result — the assertion is that `untrusted` comes out `true`, proving
   `scoreGoldenOracle` taints from the dedicated replay result, never from the main-recall
   verdicts. **AC-13 guarantee:** `judgeAgreement` looks up each labeled leaf via
   `Map.get(leaf) !== label`; if the replay verdict set omits a labeled leaf entirely, that
   lookup returns `undefined !== label` → true → scored as disagreement. So a judge that
   silently skips a row is never accidentally rewarded — rubric rule 1 (mandatory verdict) plus
   negative-control injection are what force a compliant judge to score every row.

5. **Rule rationale:** rubric rule 2 (name-based, depth-agnostic binding-constraint credit)
   would otherwise double-count single-axis coverage as if it also proved the new-axis
   capability under test — crediting `multi-form` as covered via a sibling-repeated dimension
   name would over-credit; flipping it to `missed` (with a reconciliation clause in its
   `basis`) keeps the discriminative skew honest (4 covered / 15 missed of 19). **83.3%
   meaning:** this is a live single-trial measurement (< the 90% `AGREEMENT_THRESHOLD`), meaning
   operator-boundary certification (AC-14's "real judge run scores ≥ 90%, `trusted: true`") has
   *not yet* been achieved live — but this does NOT block the item's "done" status: the
   mechanism (separate replay, pinned snapshot, negative control, mandatory verdict) is fully
   built and unit/pr-reviewed correct; the live ≥90% certification is explicitly the
   operator-triggered full acceptance re-run, which is out of scope for this CI-shaped run (see
   `SKIPPED.md`) and is tracked as a follow-up (rubric-rule-2 tuning + re-run).
