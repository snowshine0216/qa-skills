# Quiz — item 001: qa-plan-orchestrator structural coverage, dedup, and refine

Non-blocking comprehension gate. Answers at the bottom.

**Q1.** A run is invoked with no `--figma-url` at all. Does phase 0.5 run, and can the plan end up PROVISIONAL?
**Q1（中文）** 运行时完全没有传 `--figma-url`，phase 0.5 会执行吗？计划有可能变成 PROVISIONAL 吗？

**Q2.** The feature-type router's T3 keyword tier fires confidently on "…enhancements…" in the ticket description of a headless run. What does the pipeline do — and what does it explicitly NEVER do? What converts this situation into a T1 auto-decide next time?
**Q2（中文）** 无人值守运行中，T3 关键词层对描述里的 "enhancements" 命中了。管道会怎么做？明确永远不会做什么？什么机制让下次同样的 feature 变成 T1 自动判定？

**Q3.** Key decision + rejected alternative: the refine parse-lint gate flags a hand-edited scenario indented 6 spaces even though the validators' own parser reads it fine. Why was "stricter than the validator parser" chosen over "congruent with the validator parser"?
**Q3（中文）** 关键决策与被否掉的方案：refine 的 parse-lint 门为什么故意比 validator 自己的解析器更严格（6 空格缩进会被拦），而不是与之保持一致？

**Q4.** How would you BREAK the duplicate-audit chain: a qa-refactor round deletes a scenario titled "Sort by metric <P1>" with no sidecar entry — which validator catches it, via what file, and what two dispositions would have made the deletion legal?
**Q4（中文）** 怎么"搞坏"去重审计链：某 refactor 轮直接删掉了 "Sort by metric <P1>" 且没写 sidecar 条目——哪个校验器会抓住它？通过哪个文件？哪两种 disposition 能让这次删除合法？

**Q5.** How do you VERIFY the golden-oracle scoring can be trusted on any future run, before believing its recall number?
**Q5（中文）** 未来任何一次评分运行，在相信 recall 数字之前，怎么验证这个 judge 是可信的？

---

## Answer key

**A1.** No `--figma-url` → no preflight, no halt, no provisional state. `--allow-provisional-ux` is the ONLY writer of the `figma-pending` marker, and it is only reachable when a figma URL was supplied (spec §1; `runPhase0_5.mjs` short-circuits `PHASE_0_5_SKIPPED` when `task.seed_figma_url` is empty).

**A2.** T3 NEVER auto-decides. Headless: `feature_type` is emitted with `type_unconfirmed: true`, a visible `PHASE_2_5_TYPE_UNCONFIRMED` console nag prints (resolvable via `--feature-type` or `--refine`), and there is no silent `net-new` default (`classifyFeatureType` returns `feature_type: null` with zero signals). A confirmed resolution (T0 declaration or an answered prompt) is persisted into `references/parity-map.json` at phase 7 — next run hits T1 and auto-decides. Rejected alternative: upfront hand-labeling the 0_Feature corpus (would fake the §8.1 back-test; accretion keeps it honest).

**A3.** The refined plan's downstream consumer is qa-browser-test's `parseQaPlan.mjs`, whose `indentLevel()` ROUNDS `spaces/4` — a 6-space hand-edit silently mis-levels at execution (ADR 0012 pins that parser strict). The validators' `parseDraftScenarioEntries` is deliberately permissive (relative indents), so "congruent with the validators" would pass content that corrupts execution. The spec's own words ("strict indent grammar", operator "fixes indentation") describe a formatting gate. Rejected: relaxing the gate to the permissive parser (silent downstream mis-leveling) or auto-reformatting hand-edits (spec forbids: never reformat).

**A4.** `validateDraftCoveragePreservation` (and the journey-table monotonicity validator) fail the round as a silent coverage regression unless the round's phase-qualified sidecar `coverage_preservation_audit_phase<5a|5b|6>_r<N>.json` names the removed title. The two legalizing dispositions: `merged-into: <survivor>` or `superseded-by: <replacement>` (both require non-empty reason; `out-of-scope` is the third disposition but for scope removal, with `target_title: null`).

**A5.** The calibration trust gate: every scoring run first replays the judge against the 19-row hand-labeled `BCIN-8337.calibration.json` (path-qualified leaves, 5 covered / 14 missed incl. one fictional negative control). Agreement < 90% → the run's scores carry a visible `untrusted` flag. A trivial always-"missed" judge scores only ~74% (14/19), so class skew can't sneak past the gate; evidence-free "covered" verdicts throw `GOLDEN_ORACLE_MISSING_EVIDENCE` outright.
