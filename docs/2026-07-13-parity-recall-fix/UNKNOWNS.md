# UNKNOWNS — 会话记录（不提交）

## 2026-07-13 — item 004 grill (grill-with-docs, 无人在环, 自动采纳推荐答案)

- RD-Q1（byte-pin 判定）: 没有测试对 goldenOracle.md 整文件做字节钉死，追加 `## Inputs` 行安全；Rules 1/2/3 的字节一致只能靠 criterion-9 的 git-diff 复核保证，不是测试机制保证。
- RD-Q2: 规则模板永久带上 `{{repeated_branches}}`，两个 manifest（recall 与 replay）都必须替换它，`fillRubric` 的新参数默认 `[]`。
- RD-Q3（replay/趋势判定）: 没有任何测试钉死 83.3%，bundle_version/split-recall 不破坏 replay；replay prompt 新增的 `REPEATED_BRANCHES: []` 是语义空操作，pre-004 的 83.3% 只作 pre-004 趋势点看待。
- RD-Q4: `recall` 变成对象后，wiring.test.mjs 里 4 处 `out.recall` 标量断言必须迁移到 `recall.combined`/`recall.judge`/`recall.deterministic`，且保持原数值，否则 `npm test` 红。
- RD-Q5: pending bundle 的 `recall` 是部分填充的对象（含 deterministic 计数），不再是 `null`。
- RD-Q6: 要区分两个集合——judge 的残集裁决 `judgeVerdicts` 与并集 `perLeaf`；`leafCountMismatch` 以 `residual_count` 为基准。
- RD-Q7: `credited ∩ residual = ∅`，`combined` 用并集复用 `recallOverGoldenLeaves`，`judge` 只数残集，零信用时 `judge === combined ===` 旧标量 recall。
- RD-Q8: `computeRepeatedBranches` 遍历所有段（含叶值），`multi-form` 因双重身份被判 binding，真实 golden 上集合恰为 `{metric data type, multi-form}`；误判 binding 只会让叶子落到 judge，绝不会误发信用。
- RD-Q9: 轴后缀 `-rows`/`-columns` 剥离范围受控（Item 001 的 `axes:` 只出这两个），错后缀会在 clause 2 失配并落到 judge，无模糊匹配。
- RD-Q10: D6 的 URL host 解析必须纯且不抛异常，缺行/非 URL/host 不符一律落 judge；确定性信用记录始终带非空 evidence。
- ADR 判定: 三取三成立 → 写了 ADR 0022（确定性信用天然可信 + bundle_version 作为可比性键）。

## 2026-07-13 — item 005 grill (grill-with-docs, 无人在环, 自动采纳推荐答案)

- RD-1（G6 触发与杠杆错配）: G6 gate 原本对 recall/dup/size 任一未达标都跑一轮调整,但三个杠杆只动 exact-match recall,dup 归 4c、size 归 budget 诊断(均为 Non-goal),所以 dup/size 单独未达标无可用杠杆——只对 recall 未达标跑调整轮,dup/size 未达标直接如实上报+归档残留。
- RD-2（drafting_mode 新目录前置条件）: run.sh 用 task.drafting_mode 戳决定跑不跑 phase 4c,戳缺失时静默降级 legacy 并跳过 4c(run.sh:225-226);新 worktree 空 output/ 可避坑,criterion 1 补上"必须 drafting_mode==exhaustive 且有 phase4c 产物"的正向校验,不能只凭 env 变量推断。
- RD-3（`;` sanitize 残留已闭环）: 2026-07-12 REFINE_SPINE_STALE 的 `;` 跟进项已在 Item 001 落地(spineResolverInputs.mjs:28 + resolver-agent 合同),MEMORY 里"仍未修"是过期信息;acceptance doc 要记为 CLOSED、不得重新归档。
- RD-4（输入等价而非评分等价,确认无改）: Goal 的"same input-equivalence protocol"仅指输入等价;评分刻意用 rubric v3 / bundle_version 2 / 残集判定,judge 派发机制与 07-12 一致(manifest 模式/opus-4-8/resume 回填),只有 payload 与 rubric 版本按设计不同。
- RD-5（路由 halt 不触发,确认）: parity-map.json 已填 BCIN-8337(parity-port+legacy_reference+capability_matrix)→ T1 命中,HALT_ROUTING_UNCONFIRMED(exit5)不触发,只会遇到 HALT_UX_PREFLIGHT(exit3,--allow-provisional-ux 放行)。
- RD-6（遥测字段与代码一致,确认）: task.json.priority_budget_diagnostic + run 镜像由 runPhase.mjs:1610-1611 写,字段集合符合 ADR 0021 §3。
- ADR 判定: 三取三未成立(run-protocol 项;RD-1/RD-2 只是收紧已有决策)→ 不写 ADR;CONTEXT.md 无新术语。
